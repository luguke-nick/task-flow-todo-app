import crypto from 'node:crypto';
import { Router } from 'express';
import type { Database } from '../db/index.js';
import { getListAccess, type ListRole } from '../lib/listAccess.js';
import { formatZodError, listNameSchema } from '../lib/validation.js';

interface ListQueryRow {
  id: string;
  user_id: string;
  name: string;
  position: number | string;
  open_count: number | string;
  total_count: number | string;
  share_count: number | string;
  my_role: string | null;
  owner_email: string;
  owner_display_name: string;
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
  shareCount: number;
  isOwner: boolean;
  role: ListRole;
  ownerEmail: string;
  ownerDisplayName: string;
  createdAt: string;
  updatedAt: string;
}

function mapListRow(row: ListQueryRow, currentUserId: string): ListDto {
  const isOwner = row.user_id === currentUserId;
  const role: ListRole = isOwner
    ? 'owner'
    : row.my_role === 'viewer'
      ? 'viewer'
      : 'editor';

  return {
    id: row.id,
    name: row.name,
    position: Number(row.position),
    openCount: Number(row.open_count),
    totalCount: Number(row.total_count),
    shareCount: Number(row.share_count),
    isOwner,
    role,
    ownerEmail: row.owner_email,
    ownerDisplayName: row.owner_display_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const LIST_SELECT_SQL = `
  SELECT
    l.id,
    l.user_id,
    l.name,
    l.position,
    l.created_at,
    l.updated_at,
    owner.email AS owner_email,
    owner.display_name AS owner_display_name,
    my_share.role AS my_role,
    (SELECT COUNT(*) FROM list_shares all_s WHERE all_s.list_id = l.id) AS share_count,
    COALESCE(SUM(CASE WHEN i.is_done = 0 THEN 1 ELSE 0 END), 0) AS open_count,
    COUNT(i.id) AS total_count
  FROM lists l
  INNER JOIN users owner ON owner.id = l.user_id
  LEFT JOIN list_shares my_share
    ON my_share.list_id = l.id AND my_share.shared_with_user_id = $1
  LEFT JOIN items i ON i.list_id = l.id
`;

export function createListsRouter(db: Database): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const rows = await db.query<ListQueryRow>(
        `${LIST_SELECT_SQL}
         WHERE l.user_id = $1 OR my_share.shared_with_user_id = $1
         GROUP BY
           l.id, l.user_id, l.name, l.position, l.created_at, l.updated_at,
           owner.email, owner.display_name, my_share.role
         ORDER BY
           CASE WHEN l.user_id = $1 THEN 0 ELSE 1 END ASC,
           l.position ASC,
           l.created_at ASC`,
        [userId]
      );
      res.json({ lists: rows.map((row) => mapListRow(row, userId)) });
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

      const user = req.user!;
      const maxPosRow = await db.queryOne<{ max_pos: number | string | null }>(
        'SELECT MAX(position) AS max_pos FROM lists WHERE user_id = $1',
        [user.id]
      );
      const nextPosition =
        maxPosRow?.max_pos !== null && maxPosRow?.max_pos !== undefined
          ? Number(maxPosRow.max_pos) + 1
          : 0;

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await db.execute(
        `INSERT INTO lists (id, user_id, name, position, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, user.id, parsed.data.name, nextPosition, nowIso, nowIso]
      );

      res.status(201).json({
        list: {
          id,
          name: parsed.data.name,
          position: nextPosition,
          openCount: 0,
          totalCount: 0,
          shareCount: 0,
          isOwner: true,
          role: 'owner' as const,
          ownerEmail: user.email,
          ownerDisplayName: user.displayName,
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
      const access = await getListAccess(db, listId, userId);

      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (access.role !== 'owner') {
        res.status(403).json({ error: 'Only the list owner can rename this list.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await db.execute(
        `UPDATE lists SET name = $1, updated_at = $2 WHERE id = $3 AND user_id = $4`,
        [parsed.data.name, nowIso, listId, userId]
      );

      const updated = await db.queryOne<ListQueryRow>(
        `${LIST_SELECT_SQL}
         WHERE l.id = $2 AND l.user_id = $1
         GROUP BY
           l.id, l.user_id, l.name, l.position, l.created_at, l.updated_at,
           owner.email, owner.display_name, my_share.role`,
        [userId, listId]
      );

      if (!updated) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }

      res.json({ list: mapListRow(updated, userId) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const listId = String(req.params.id);
      const access = await getListAccess(db, listId, userId);

      if (!access) {
        res.status(404).json({ error: 'List not found.' });
        return;
      }
      if (access.role !== 'owner') {
        res.status(403).json({ error: 'Only the list owner can delete this list.' });
        return;
      }

      await db.execute('DELETE FROM lists WHERE id = $1 AND user_id = $2', [listId, userId]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
