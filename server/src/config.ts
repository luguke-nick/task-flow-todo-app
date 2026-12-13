import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  sessionSecret: string;
  databaseUrl: string | null;
  sqlitePath: string;
  clientOrigin: string;
  appUrl: string | null;
  resendApiKey: string | null;
  emailFrom: string;
  sessionTtlDays: number;
  seedDemoUser: boolean;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  if (isProduction) {
    // Generate an ephemeral secret if omitted in emergencies, but log a loud warning
    // so operators know sessions will reset across restarts unless SESSION_SECRET is set.
    console.warn(
      '[config] WARNING: SESSION_SECRET is not set in production. Generating ephemeral secret; set SESSION_SECRET in your environment.'
    );
    sessionSecret = crypto.randomBytes(32).toString('hex');
  } else {
    sessionSecret = 'dev-only-insecure-session-secret-change-me';
  }
}

export const config: AppConfig = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv,
  isProduction,
  sessionSecret,
  databaseUrl: process.env.DATABASE_URL?.trim() || null,
  sqlitePath: process.env.SQLITE_PATH?.trim() || path.resolve(process.cwd(), 'data', 'taskflow.db'),
  clientOrigin: process.env.CLIENT_ORIGIN?.trim() || 'http://localhost:5173',
  appUrl: process.env.APP_URL?.trim() || null,
  resendApiKey: process.env.RESEND_API_KEY?.trim() || null,
  emailFrom: process.env.EMAIL_FROM?.trim() || 'TaskFlow <onboarding@resend.dev>',
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS) || 7,
  seedDemoUser: process.env.SEED_DEMO_USER !== 'false',
};
