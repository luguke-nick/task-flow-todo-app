import type { Database } from '../db/index.js';

export type ListRole = 'owner' | 'editor' | 'viewer';

export interface ListAccess {
  listId: string;
  ownerId: string;
  role: ListRole;
}

export async function getListAccess(
  db: Database,
  listId: string,
  userId: string
): Promise<ListAccess | null> {
  const row = await db.queryOne<{
    id: string;
    user_id: string;
    share_role: string | null;
  }>(
    `SELECT l.id, l.user_id, ls.role AS share_role
     FROM lists l
     LEFT JOIN list_shares ls
       ON ls.list_id = l.id AND ls.shared_with_user_id = $2
     WHERE l.id = $1
       AND (l.user_id = $2 OR ls.shared_with_user_id = $2)`,
    [listId, userId]
  );

  if (!row) {
    return null;
  }

  if (row.user_id === userId) {
    return { listId: row.id, ownerId: row.user_id, role: 'owner' };
  }

  const role: ListRole = row.share_role === 'viewer' ? 'viewer' : 'editor';
  return { listId: row.id, ownerId: row.user_id, role };
}

export function canEditListItems(role: ListRole): boolean {
  return role === 'owner' || role === 'editor';
}
