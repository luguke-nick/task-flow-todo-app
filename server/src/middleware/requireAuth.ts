import type { NextFunction, Request, Response } from 'express';
import type { Database } from '../db/index.js';
import { hashSessionToken, SESSION_COOKIE_NAME } from '../lib/auth.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionId?: string;
    }
  }
}

interface SessionLookupRow {
  session_id: string;
  expires_at: string;
  user_id: string;
  email: string;
  display_name: string;
  [key: string]: unknown;
}

export async function resolveSessionUser(
  req: Request,
  db: Database,
  sessionSecret: string
): Promise<{ user: AuthenticatedUser; sessionId: string } | null> {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawToken !== 'string' || rawToken.length === 0) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken, sessionSecret);
  const row = await db.queryOne<SessionLookupRow>(
    `SELECT s.id AS session_id, s.expires_at, u.id AS user_id, u.email, u.display_name
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1`,
    [tokenHash]
  );

  if (!row) {
    return null;
  }

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.execute('DELETE FROM sessions WHERE id = $1', [row.session_id]);
    return null;
  }

  return {
    sessionId: row.session_id,
    user: {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name,
    },
  };
}

export function createRequireAuth(db: Database, sessionSecret: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const resolved = await resolveSessionUser(req, db, sessionSecret);
      if (!resolved) {
        res.status(401).json({ error: 'Authentication required. Please log in.' });
        return;
      }
      req.user = resolved.user;
      req.sessionId = resolved.sessionId;
      next();
    } catch (err) {
      next(err);
    }
  };
}
