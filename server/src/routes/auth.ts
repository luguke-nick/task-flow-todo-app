import crypto from 'node:crypto';
import { Router, type CookieOptions, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { Database } from '../db/index.js';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from '../lib/auth.js';
import {
  forgotPasswordSchema,
  formatZodError,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from '../lib/validation.js';
import { sendPasswordResetEmail } from '../lib/mailer.js';
import { resolveSessionUser } from '../middleware/requireAuth.js';

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  [key: string]: unknown;
}

function getSessionCookieOptions(isHttps: boolean, ttlDays: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: ttlDays * 24 * 60 * 60 * 1000,
  };
}

async function createAndAttachSession(
  res: Response,
  db: Database,
  userId: string,
  sessionSecret: string,
  ttlDays: number,
  isHttps: boolean
): Promise<void> {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken, sessionSecret);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);

  await db.execute(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [crypto.randomUUID(), userId, tokenHash, expiresAt.toISOString(), now.toISOString()]
  );

  res.cookie(SESSION_COOKIE_NAME, rawToken, getSessionCookieOptions(isHttps, ttlDays));
}

// Precomputed dummy scrypt hash for constant-time rejection when email does not exist.
const DUMMY_PASSWORD_HASH =
  'scrypt$00000000000000000000000000000000$' + '0'.repeat(128);

export function createAuthRouter(options: {
  db: Database;
  sessionSecret: string;
  sessionTtlDays: number;
  isProduction: boolean;
  appUrl?: string | null;
  clientOrigin?: string;
  resendApiKey?: string | null;
  emailFrom?: string;
  disableRateLimit?: boolean;
}): Router {
  const {
    db,
    sessionSecret,
    sessionTtlDays,
    isProduction,
    appUrl = null,
    clientOrigin = 'http://localhost:5173',
    resendApiKey = null,
    emailFrom = 'TaskFlow <onboarding@resend.dev>',
    disableRateLimit,
  } = options;
  const router = Router();

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => Boolean(disableRateLimit),
    message: { error: 'Too many authentication attempts. Please wait a few minutes and try again.' },
  });

  router.post('/signup', authLimiter, async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const { email, password } = parsed.data;
      const displayName = parsed.data.displayName ?? email.split('@')[0];

      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [email]
      );
      if (existing) {
        res.status(409).json({
          error: 'An account with this email already exists.',
          fieldErrors: { email: 'An account with this email already exists.' },
        });
        return;
      }

      const userId = crypto.randomUUID();
      const passwordHash = await hashPassword(password);
      const nowIso = new Date().toISOString();

      await db.execute(
        `INSERT INTO users (id, email, display_name, password_hash, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, email, displayName, passwordHash, nowIso]
      );

      await createAndAttachSession(
        res,
        db,
        userId,
        sessionSecret,
        sessionTtlDays,
        isProduction && req.protocol === 'https'
      );

      res.status(201).json({
        user: {
          id: userId,
          email,
          displayName,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const { email, password } = parsed.data;
      const user = await db.queryOne<UserRow>(
        'SELECT id, email, display_name, password_hash FROM users WHERE email = $1',
        [email]
      );

      if (!user) {
        await verifyPassword(password, DUMMY_PASSWORD_HASH);
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const valid = await verifyPassword(password, user.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      await createAndAttachSession(
        res,
        db,
        user.id,
        sessionSecret,
        sessionTtlDays,
        isProduction && req.protocol === 'https'
      );

      res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          displayName: user.display_name,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (typeof rawToken === 'string' && rawToken.length > 0) {
        const tokenHash = hashSessionToken(rawToken, sessionSecret);
        await db.execute('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
      }

      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProduction && req.protocol === 'https',
        path: '/',
      });

      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', async (req, res, next) => {
    try {
      const resolved = await resolveSessionUser(req, db, sessionSecret);
      if (!resolved) {
        res.status(401).json({ error: 'Not authenticated.' });
        return;
      }
      res.status(200).json({ user: resolved.user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', authLimiter, async (req, res, next) => {
    try {
      const parsed = forgotPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const { email } = parsed.data;
      const user = await db.queryOne<{ id: string; email: string; display_name: string }>(
        'SELECT id, email, display_name FROM users WHERE email = $1',
        [email]
      );

      let previewUrl: string | undefined;

      if (user) {
        const rawToken = generateSessionToken();
        const tokenHash = hashSessionToken(rawToken, sessionSecret);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);

        await db.withTransaction(async (tx) => {
          await tx.execute(
            'DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL',
            [user.id]
          );
          await tx.execute(
            `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
             VALUES ($1, $2, $3, $4, $5)`,
            [crypto.randomUUID(), user.id, tokenHash, expiresAt.toISOString(), now.toISOString()]
          );
        });

        const baseUrl =
          appUrl ||
          req.get('origin') ||
          (isProduction && req.get('host') ? `${req.protocol}://${req.get('host')}` : clientOrigin);
        const resetUrl = `${baseUrl.replace(/\/$/, '')}/?resetToken=${encodeURIComponent(rawToken)}`;

        const delivery = await sendPasswordResetEmail(
          {
            toEmail: user.email,
            displayName: user.display_name,
            resetUrl,
          },
          { resendApiKey, emailFrom }
        );

        if (!delivery.deliveredViaEmail && delivery.previewUrl) {
          previewUrl = delivery.previewUrl;
        }
      }

      res.status(200).json({
        message: 'If an account with that email exists, password reset instructions have been sent.',
        ...(previewUrl ? { previewUrl } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', authLimiter, async (req, res, next) => {
    try {
      const parsed = resetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        const formatted = formatZodError(parsed.error);
        res.status(400).json({ error: formatted.message, fieldErrors: formatted.fieldErrors });
        return;
      }

      const { token, password } = parsed.data;
      const tokenHash = hashSessionToken(token, sessionSecret);

      const resetRow = await db.queryOne<{
        id: string;
        user_id: string;
        expires_at: string;
        used_at: string | null;
      }>(
        `SELECT id, user_id, expires_at, used_at
         FROM password_reset_tokens
         WHERE token_hash = $1`,
        [tokenHash]
      );

      if (
        !resetRow ||
        resetRow.used_at !== null ||
        new Date(resetRow.expires_at).getTime() <= Date.now()
      ) {
        res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
        return;
      }

      const newPasswordHash = await hashPassword(password);
      const nowIso = new Date().toISOString();

      await db.withTransaction(async (tx) => {
        await tx.execute('UPDATE users SET password_hash = $1 WHERE id = $2', [
          newPasswordHash,
          resetRow.user_id,
        ]);
        await tx.execute('UPDATE password_reset_tokens SET used_at = $1 WHERE id = $2', [
          nowIso,
          resetRow.id,
        ]);
        // Revoke existing sessions so old stolen sessions cannot remain signed in.
        await tx.execute('DELETE FROM sessions WHERE user_id = $1', [resetRow.user_id]);
      });

      res.status(200).json({
        message: 'Your password has been updated. You can now log in with your new password.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
