import crypto from 'node:crypto';
import { Router } from 'express';
import type { Database } from '../db/index.js';
import { getListAccess } from '../lib/listAccess.js';
import {
  formatZodError,
  shareListSchema,
  updateShareSchema,
} from '../lib/validation.js';

interface ShareRow {
  id: string;
  list_id: string;
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
  [key: string]: unknown;
}

export interface ShareDto {
  id: string;
  listId: string;
  userId: string;
  email: string;
  displayName: string;
  role: 'editor' | 'viewer';
  createdAt: string;
}

function mapShareRow(row: ShareRow): ShareDto {
  return {
    id: row.id,
    listId: row.list_id,
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role === 'viewer' ? 'viewer' : 'editor',
    createdAt: row.created_at,
  };
}

export function createSharesRouter(db: Database): Router {
  const router = Router();

  router.get('/lists/:listId/shares', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);
      const access = await getListAccess(db, listId, userId);

      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (access.role !== 'owner') {
        res.status(403).json({ error: 'Only the list owner can view sharing settings.' });
        return;
      }

      const rows = await db.query<ShareRow>(
        `SELECT ls.id, ls.list_id, u.id AS user_id, u.email, u.display_name, ls.role, ls.created_at
         FROM list_shares ls
         INNER JOIN users u ON u.id = ls.shared_with_user_id
         WHERE ls.list_id = $1
         ORDER BY ls.created_at ASC`,
        [listId]
      );

      res.json({ shares: rows.map(mapShareRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lists/:listId/shares', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);
      const access = await getListAccess(db, listId, userId);

      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (access.role !== 'owner') {
        res.status(403).json({ error: 'Only the list owner can share this list.' });
        return;
      }

      const parsed = shareListSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const targetUser = await db.queryOne<{
        id: string;
        email: string;
        display_name: string;
      }>('SELECT id, email, display_name FROM users WHERE email = $1', [parsed.data.email]);

      if (!targetUser) {
        res.status(404).json({
          error: 'No account found with that email address.',
          fieldErrors: { email: 'No account found with that email address.' },
        });
        return;
      }

      if (targetUser.id === userId) {
        res.status(400).json({
          error: 'You already own this list.',
          fieldErrors: { email: 'You already own this list.' },
        });
        return;
      }

      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM list_shares WHERE list_id = $1 AND shared_with_user_id = $2',
        [listId, targetUser.id]
      );

      if (existing) {
        res.status(409).json({
          error: 'This list is already shared with that user.',
          fieldErrors: { email: 'This list is already shared with that user.' },
        });
        return;
      }

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await db.execute(
        `INSERT INTO list_shares (id, list_id, shared_with_user_id, role, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, listId, targetUser.id, parsed.data.role, nowIso]
      );

      res.status(201).json({
        share: {
          id,
          listId,
          userId: targetUser.id,
          email: targetUser.email,
          displayName: targetUser.display_name,
          role: parsed.data.role,
          createdAt: nowIso,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/lists/:listId/shares/:shareId', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);
      const shareId = String(req.params.shareId);
      const access = await getListAccess(db, listId, userId);

      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (access.role !== 'owner') {
        res.status(403).json({ error: 'Only the list owner can update permissions.' });
        return;
      }

      const parsed = updateShareSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const result = await db.execute(
        'UPDATE list_shares SET role = $1 WHERE id = $2 AND list_id = $3',
        [parsed.data.role, shareId, listId]
      );

      if (result.rowCount === 0) {
        res.status(404).json({ error: 'Share entry not found.' });
        return;
      }

      const updated = await db.queryOne<ShareRow>(
        `SELECT ls.id, ls.list_id, u.id AS user_id, u.email, u.display_name, ls.role, ls.created_at
         FROM list_shares ls
         INNER JOIN users u ON u.id = ls.shared_with_user_id
         WHERE ls.id = $1`,
        [shareId]
      );

      if (!updated) {
        res.status(404).json({ error: 'Share entry not found.' });
        return;
      }

      res.json({ share: mapShareRow(updated) });
    } catch (err) {
      next(err);
    }
  });

  // Allow collaborator to leave a shared list
  router.delete('/lists/:listId/shares/me', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);

      const result = await db.execute(
        'DELETE FROM list_shares WHERE list_id = $1 AND shared_with_user_id = $2',
        [listId, userId]
      );

      if (result.rowCount === 0) {
        res.status(404).json({ error: 'Shared list membership not found.' });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/lists/:listId/shares/:shareId', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.listId);
      const shareId = String(req.params.shareId);
      const access = await getListAccess(db, listId, userId);

      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }

      const share = await db.queryOne<{ id: string; shared_with_user_id: string }>(
        'SELECT id, shared_with_user_id FROM list_shares WHERE id = $1 AND list_id = $2',
        [shareId, listId]
      );

      if (!share) {
        res.status(404).json({ error: 'Share entry not found.' });
        return;
      }

      if (access.role !== 'owner' && share.shared_with_user_id !== userId) {
        res.status(403).json({ error: 'Only the list owner can remove collaborators.' });
        return;
      }

      await db.execute('DELETE FROM list_shares WHERE id = $1', [shareId]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
