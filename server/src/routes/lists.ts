import crypto from 'node:crypto';
import { Router } from 'express';
import type { Database } from '../db/index.js';
import { formatZodError, listNameSchema } from '../lib/validation.js';

interface ListQueryRow {
  id: string;
  name: string;
  position: number | string;
  open_count: number | string;
  total_count: number | string;
  created_at: string;
  updated_at: string;
  [key: string]: unknown;
}

export interface ListDto {
  id: string;
  name: string;
  position: number;
  openCount: number;
  totalCount: number;
  createdAt: string;
  updatedAt: string;
}

function mapListRow(row: ListQueryRow): ListDto {
  return {
    id: row.id,
    name: row.name,
    position: Number(row.position),
    openCount: Number(row.open_count),
    totalCount: Number(row.total_count),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createListsRouter(db: Database): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const rows = await db.query<ListQueryRow>(
        `SELECT
           l.id,
           l.name,
           l.position,
           l.created_at,
           l.updated_at,
           COALESCE(SUM(CASE WHEN i.is_done = 0 THEN 1 ELSE 0 END), 0) AS open_count,
           COUNT(i.id) AS total_count
         FROM lists l
         LEFT JOIN items i ON i.list_id = l.id
         WHERE l.user_id = $1
         GROUP BY l.id, l.name, l.position, l.created_at, l.updated_at
         ORDER BY l.position ASC, l.created_at ASC`,
        [userId]
      );
      res.json({ lists: rows.map(mapListRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = listNameSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const userId = req.user!.id;
      const maxPosRow = await db.queryOne<{ max_pos: number | string | null }>(
        'SELECT MAX(position) AS max_pos FROM lists WHERE user_id = $1',
        [userId]
      );
      const nextPosition = maxPosRow?.max_pos !== null && maxPosRow?.max_pos !== undefined
        ? Number(maxPosRow.max_pos) + 1
        : 0;

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await db.execute(
        `INSERT INTO lists (id, user_id, name, position, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, userId, parsed.data.name, nextPosition, nowIso, nowIso]
      );

      res.status(201).json({
        list: {
          id,
          name: parsed.data.name,
          position: nextPosition,
          openCount: 0,
          totalCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = listNameSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const userId = req.user!.id;
      const listId = String(req.params.id);
      const nowIso = new Date().toISOString();

      const result = await db.execute(
        `UPDATE lists
         SET name = $1, updated_at = $2
         WHERE id = $3 AND user_id = $4`,
        [parsed.data.name, nowIso, listId, userId]
      );

      if (result.rowCount === 0) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }

      const updated = await db.queryOne<ListQueryRow>(
        `SELECT
           l.id,
           l.name,
           l.position,
           l.created_at,
           l.updated_at,
           COALESCE(SUM(CASE WHEN i.is_done = 0 THEN 1 ELSE 0 END), 0) AS open_count,
           COUNT(i.id) AS total_count
         FROM lists l
         LEFT JOIN items i ON i.list_id = l.id
         WHERE l.id = $1 AND l.user_id = $2
         GROUP BY l.id, l.name, l.position, l.created_at, l.updated_at`,
        [listId, userId]
      );

      if (!updated) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }

      res.json({ list: mapListRow(updated) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.id);

      const result = await db.execute(
        'DELETE FROM lists WHERE id = $1 AND user_id = $2',
        [listId, userId]
      );

      if (result.rowCount === 0) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
