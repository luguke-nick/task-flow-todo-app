import type { Database } from './index.js';

export async function storePasswordResetToken(
  db: Database,
  userId: string,
  tokenHash: string,
  expiresAt: string
): Promise<void> {
  await db.execute(
    `UPDATE users
     SET reset_token_hash = $1, reset_token_expires_at = $2
     WHERE id = $3`,
    [tokenHash, expiresAt, userId]
  );
}

export async function findUserByValidPasswordResetToken(
  db: Database,
  tokenHash: string,
  now: string
): Promise<{ id: string } | null> {
  return db.queryOne<{ id: string }>(
    `SELECT id FROM users
     WHERE reset_token_hash = $1 AND reset_token_expires_at > $2`,
    [tokenHash, now]
  );
}

export async function updatePasswordWithResetToken(
  db: Database,
  tokenHash: string,
  passwordHash: string,
  now: string
): Promise<boolean> {
  return db.withTransaction(async (tx) => {
    const user = await tx.queryOne<{ id: string }>(
      `SELECT id FROM users
       WHERE reset_token_hash = $1 AND reset_token_expires_at > $2`,
      [tokenHash, now]
    );
    if (!user) {
      return false;
    }

    const updated = await tx.execute(
      `UPDATE users
       SET password_hash = $1, reset_token_hash = NULL, reset_token_expires_at = NULL
       WHERE reset_token_hash = $2 AND reset_token_expires_at > $3`,
      [passwordHash, tokenHash, now]
    );

    if (updated.rowCount === 0) {
      return false;
    }

    await tx.execute('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    return true;
  });
}
