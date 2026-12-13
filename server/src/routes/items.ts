import crypto from 'node:crypto';
import { Router } from 'express';
import type { Database } from '../db/index.js';
import { canEditListItems, getListAccess } from '../lib/listAccess.js';
import {
  createItemSchema,
  formatZodError,
  reorderItemsSchema,
  updateItemSchema,
} from '../lib/validation.js';

interface ItemRow {
  id: string;
  list_id: string;
  text: string;
  is_done: number | boolean;
  due_date: string | null;
  position: number | string;
  created_at: string;
  updated_at: string;
  [key: string]: unknown;
}

export interface ItemDto {
  id: string;
  listId: string;
  text: string;
  isDone: boolean;
  dueDate: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

function mapItemRow(row: ItemRow): ItemDto {
  return {
    id: row.id,
    listId: row.list_id,
    text: row.text,
    isDone: Boolean(Number(row.is_done)),
    dueDate: row.due_date ?? null,
    position: Number(row.position),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createItemsRouter(db: Database): Router {
  const router = Router();

  router.get('/lists/:listId/items', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);

      const access = await getListAccess(db, listId, userId);
      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }

      const rows = await db.query<ItemRow>(
        `SELECT id, list_id, text, is_done, due_date, position, created_at, updated_at
         FROM items
         WHERE list_id = $1
         ORDER BY is_done ASC, position ASC, created_at ASC`,
        [listId]
      );

      res.json({ items: rows.map(mapItemRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lists/:listId/items', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);

      const access = await getListAccess(db, listId, userId);
      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (!canEditListItems(access.role)) {
        res.status(403).json({ error: 'You have view-only access to this list.' });
        return;
      }

      const parsed = createItemSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const maxPosRow = await db.queryOne<{ max_pos: number | string | null }>(
        'SELECT MAX(position) AS max_pos FROM items WHERE list_id = $1',
        [listId]
      );
      const nextPosition =
        maxPosRow?.max_pos !== null && maxPosRow?.max_pos !== undefined
          ? Number(maxPosRow.max_pos) + 1
          : 0;

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const dueDate = parsed.data.dueDate ?? null;

      await db.execute(
        `INSERT INTO items (id, list_id, text, is_done, due_date, position, created_at, updated_at)
         VALUES ($1, $2, $3, 0, $4, $5, $6, $7)`,
        [id, listId, parsed.data.text, dueDate, nextPosition, nowIso, nowIso]
      );

      await db.execute('UPDATE lists SET updated_at = $1 WHERE id = $2', [nowIso, listId]);

      res.status(201).json({
        item: {
          id,
          listId,
          text: parsed.data.text,
          isDone: false,
          dueDate,
          position: nextPosition,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lists/:listId/items/reorder', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);

      const access = await getListAccess(db, listId, userId);
      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (!canEditListItems(access.role)) {
        res.status(403).json({ error: 'You have view-only access to this list.' });
        return;
      }

      const parsed = reorderItemsSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const nowIso = new Date().toISOString();
      await db.withTransaction(async (tx) => {
        for (let idx = 0; idx < parsed.data.itemIds.length; idx++) {
          const itemId = parsed.data.itemIds[idx];
          await tx.execute(
            `UPDATE items SET position = $1, updated_at = $2
             WHERE id = $3 AND list_id = $4`,
            [idx, nowIso, itemId, listId]
          );
        }
        await tx.execute('UPDATE lists SET updated_at = $1 WHERE id = $2', [nowIso, listId]);
      });

      const rows = await db.query<ItemRow>(
        `SELECT id, list_id, text, is_done, due_date, position, created_at, updated_at
         FROM items
         WHERE list_id = $1
         ORDER BY is_done ASC, position ASC, created_at ASC`,
        [listId]
      );

      res.json({ items: rows.map(mapItemRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lists/:listId/items/clear-completed', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);

      const access = await getListAccess(db, listId, userId);
      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (!canEditListItems(access.role)) {
        res.status(403).json({ error: 'You have view-only access to this list.' });
        return;
      }

      const result = await db.execute(
        'DELETE FROM items WHERE list_id = $1 AND is_done = 1',
        [listId]
      );

      res.json({ deletedCount: result.rowCount });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/items/:id', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const itemId = String(req.params.id);

      const existing = await db.queryOne<ItemRow>(
        `SELECT id, list_id, text, is_done, due_date, position, created_at, updated_at
         FROM items
         WHERE id = $1`,
        [itemId]
      );

      if (!existing) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }

      const access = await getListAccess(db, existing.list_id, userId);
      if (!access) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      if (!canEditListItems(access.role)) {
        res.status(403).json({ error: 'You have view-only access to this list.' });
        return;
      }

      const parsed = updateItemSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const nextText = parsed.data.text ?? existing.text;
      const nextIsDone =
        parsed.data.isDone !== undefined
          ? parsed.data.isDone
            ? 1
            : 0
          : Number(existing.is_done);
      const nextDueDate =
        parsed.data.dueDate !== undefined ? parsed.data.dueDate : existing.due_date;
      const nowIso = new Date().toISOString();

      await db.execute(
        `UPDATE items
         SET text = $1, is_done = $2, due_date = $3, updated_at = $4
         WHERE id = $5`,
        [nextText, nextIsDone, nextDueDate, nowIso, itemId]
      );

      await db.execute('UPDATE lists SET updated_at = $1 WHERE id = $2', [
        nowIso,
        existing.list_id,
      ]);

      const updated = await db.queryOne<ItemRow>(
        `SELECT id, list_id, text, is_done, due_date, position, created_at, updated_at
         FROM items WHERE id = $1`,
        [itemId]
      );

      if (!updated) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }

      res.json({ item: mapItemRow(updated) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/items/:id', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const itemId = String(req.params.id);

      const existing = await db.queryOne<{ id: string; list_id: string }>(
        'SELECT id, list_id FROM items WHERE id = $1',
        [itemId]
      );

      if (!existing) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }

      const access = await getListAccess(db, existing.list_id, userId);
      if (!access) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      if (!canEditListItems(access.role)) {
        res.status(403).json({ error: 'You have view-only access to this list.' });
        return;
      }

      await db.execute('DELETE FROM items WHERE id = $1', [itemId]);
      await db.execute('UPDATE lists SET updated_at = $1 WHERE id = $2', [
        new Date().toISOString(),
        existing.list_id,
      ]);

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
