import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { Database } from './db/index.js';
import { createRequireAuth } from './middleware/requireAuth.js';
import { createAuthRouter } from './routes/auth.js';
import { createItemsRouter } from './routes/items.js';
import { createListsRouter } from './routes/lists.js';
import { createSharesRouter } from './routes/shares.js';

export interface CreateAppOptions {
  db: Database;
  sessionSecret: string;
  sessionTtlDays: number;
  isProduction: boolean;
  clientOrigin: string;
  appUrl?: string | null;
  resendApiKey?: string | null;
  emailFrom?: string;
  disableRateLimit?: boolean;
  serveStatic?: boolean;
}

export function createApp(options: CreateAppOptions): express.Express {
  const {
    db,
    sessionSecret,
    sessionTtlDays,
    isProduction,
    clientOrigin,
    appUrl = null,
    resendApiKey = null,
    emailFrom = 'TaskFlow <onboarding@resend.dev>',
    disableRateLimit = false,
    serveStatic = true,
  } = options;

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: isProduction ? true : clientOrigin,
      credentials: true,
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, dialect: db.dialect });
  });

  app.use(
    '/api/auth',
    createAuthRouter({
      db,
      sessionSecret,
      sessionTtlDays,
      isProduction,
      appUrl,
      clientOrigin,
      resendApiKey,
      emailFrom,
      disableRateLimit,
    })
  );

  const requireAuth = createRequireAuth(db, sessionSecret);
  app.use('/api/lists', requireAuth, createListsRouter(db));
  app.use('/api', requireAuth, createItemsRouter(db));

  // Explicit 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (serveStatic) {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const clientDistDir = path.resolve(currentDir, '../../client/dist');
    const indexHtmlPath = path.join(clientDistDir, 'index.html');

    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(clientDistDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (!isProduction) {
      console.error('[server error]', err);
    } else {
      console.error('[server error]', err instanceof Error ? err.message : 'Unknown error');
    }

    if (res.headersSent) {
      return;
    }

    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;

    res.status(status).json({
      error: status === 400 ? 'Invalid request payload.' : 'An unexpected server error occurred.',
    });
  });

  return app;
}
