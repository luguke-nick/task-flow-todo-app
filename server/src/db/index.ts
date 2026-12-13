import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';

export interface DbRow {
  [key: string]: unknown;
}

export interface DbQueryExecutor {
  query<T extends DbRow = DbRow>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T extends DbRow = DbRow>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
}

export interface Database extends DbQueryExecutor {
  dialect: 'postgres' | 'sqlite';
  withTransaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Translates PostgreSQL-style positional placeholders ($1, $2, ...) into SQLite `?`
 * placeholders and expands the parameter array in appearance order.
 */
function toSqliteValue(val: unknown): SQLInputValue {
  if (val === null || val === undefined) {
    return null;
  }
  if (typeof val === 'boolean') {
    return val ? 1 : 0;
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (
    typeof val === 'string' ||
    typeof val === 'number' ||
    typeof val === 'bigint' ||
    val instanceof Uint8Array
  ) {
    return val;
  }
  return String(val);
}

function translatePgToSqlite(
  sql: string,
  params: unknown[] = []
): { sql: string; params: SQLInputValue[] } {
  const expandedParams: SQLInputValue[] = [];
  const translated = sql.replace(/\$(\d+)/g, (_, indexStr: string) => {
    const idx = Number(indexStr) - 1;
    if (idx < 0 || idx >= params.length) {
      throw new Error(`Missing SQL parameter for placeholder $${indexStr}`);
    }
    expandedParams.push(toSqliteValue(params[idx]));
    return '?';
  });
  return { sql: translated, params: expandedParams };
}

class SqliteDatabase implements Database {
  public readonly dialect = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(filePath: string) {
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (filePath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
  }

  async query<T extends DbRow = DbRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const translated = translatePgToSqlite(sql, params);
    const stmt = this.db.prepare(translated.sql);
    return stmt.all(...translated.params) as T[];
  }

  async queryOne<T extends DbRow = DbRow>(sql: string, params: unknown[] = []): Promise<T | null> {
    const translated = translatePgToSqlite(sql, params);
    const stmt = this.db.prepare(translated.sql);
    const row = stmt.get(...translated.params);
    return (row as T | undefined) ?? null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    const translated = translatePgToSqlite(sql, params);
    const stmt = this.db.prepare(translated.sql);
    const result = stmt.run(...translated.params);
    return { rowCount: Number(result.changes) };
  }

  async execRaw(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async withTransaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresClientExecutor implements DbQueryExecutor {
  constructor(private readonly client: Pool | PoolClient) {}

  async query<T extends DbRow = DbRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.client.query<T>(sql, params);
    return res.rows;
  }

  async queryOne<T extends DbRow = DbRow>(sql: string, params: unknown[] = []): Promise<T | null> {
    const res = await this.client.query<T>(sql, params);
    return res.rows[0] ?? null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    const res = await this.client.query(sql, params);
    return { rowCount: res.rowCount ?? 0 };
  }
}

class PostgresDatabase extends PostgresClientExecutor implements Database {
  public readonly dialect = 'postgres' as const;
  private readonly pool: Pool;

  constructor(connectionString: string) {
    const needsSsl =
      connectionString.includes('sslmode=require') ||
      (process.env.NODE_ENV === 'production' && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'));

    const pool = new Pool({
      connectionString,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
    });
    super(pool);
    this.pool = pool;
  }

  async withTransaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(new PostgresClientExecutor(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export function createDatabase(options: { databaseUrl?: string | null; sqlitePath?: string }): Database {
  if (options.databaseUrl) {
    return new PostgresDatabase(options.databaseUrl);
  }
  return new SqliteDatabase(options.sqlitePath || ':memory:');
}
