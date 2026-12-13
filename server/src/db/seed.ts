import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { config } from '../config.js';
import { hashPassword } from '../lib/auth.js';
import { createDatabase, type Database } from './index.js';
import { initializeSchema } from './schema.js';

export const DEMO_USER = {
  email: 'demo@taskflow.app',
  password: 'DemoPass123!',
  displayName: 'Alex Mercer',
};

function offsetDateIso(daysOffset: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysOffset);
  return date.toISOString().slice(0, 10);
}

export async function ensureDemoUserSeeded(db: Database): Promise<void> {
  const existing = await db.queryOne<{ id: string }>(
    'SELECT id FROM users WHERE email = $1',
    [DEMO_USER.email]
  );

  if (existing) {
    return;
  }

  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(DEMO_USER.password);
  const nowIso = new Date().toISOString();

  await db.withTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO users (id, email, display_name, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, DEMO_USER.email, DEMO_USER.displayName, passwordHash, nowIso]
    );

    const listsToSeed = [
      {
        name: 'Product Launch',
        items: [
          { text: 'Finalize production database migrations', isDone: 1, dueDate: offsetDateIso(-3) },
          { text: 'Verify HTTPS session cookies across browsers', isDone: 1, dueDate: offsetDateIso(-1) },
          { text: 'Publish release notes & changelog', isDone: 0, dueDate: offsetDateIso(-1) }, // overdue
          { text: 'Run end-to-end smoke tests on live URL', isDone: 0, dueDate: offsetDateIso(0) }, // due today
          { text: 'Share onboarding guide with early testers', isDone: 0, dueDate: offsetDateIso(3) },
        ],
      },
      {
        name: 'Weekly Errands',
        items: [
          { text: 'Pick up espresso beans and oat milk', isDone: 1, dueDate: null },
          { text: 'Drop off dry cleaning before 6 PM', isDone: 0, dueDate: offsetDateIso(1) },
          { text: 'Book dentist follow-up appointment', isDone: 0, dueDate: offsetDateIso(5) },
        ],
      },
      {
        name: 'Reading & Learning',
        items: [
          { text: 'Read Designing Data-Intensive Applications Ch. 7', isDone: 0, dueDate: null },
          { text: 'Complete TypeScript type-level exercises', isDone: 1, dueDate: null },
        ],
      },
    ];

    for (let listIdx = 0; listIdx < listsToSeed.length; listIdx++) {
      const listDef = listsToSeed[listIdx];
      const listId = crypto.randomUUID();
      await tx.execute(
        `INSERT INTO lists (id, user_id, name, position, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [listId, userId, listDef.name, listIdx, nowIso, nowIso]
      );

      for (let itemIdx = 0; itemIdx < listDef.items.length; itemIdx++) {
        const item = listDef.items[itemIdx];
        await tx.execute(
          `INSERT INTO items (id, list_id, text, is_done, due_date, position, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            crypto.randomUUID(),
            listId,
            item.text,
            item.isDone,
            item.dueDate,
            itemIdx,
            nowIso,
            nowIso,
          ]
        );
      }
    }
  });
}

// Allow running directly via `npm run seed`
const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const db = createDatabase({
    databaseUrl: config.databaseUrl,
    sqlitePath: config.sqlitePath,
  });
  initializeSchema(db)
    .then(() => ensureDemoUserSeeded(db))
    .then(() => {
      console.log(`Demo user ensured: ${DEMO_USER.email}`);
      return db.close();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await db.close();
      process.exit(1);
    });
}
