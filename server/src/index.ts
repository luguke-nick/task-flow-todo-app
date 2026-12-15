import { createApp } from './app.js';
import { config } from './config.js';
import { createDatabase } from './db/index.js';
import { initializeSchema } from './db/schema.js';
import { ensureDemoUserSeeded } from './db/seed.js';

async function main(): Promise<void> {
  const db = createDatabase({
    databaseUrl: config.databaseUrl,
    sqlitePath: config.sqlitePath,
  });

  await initializeSchema(db);

  if (config.seedDemoUser) {
    await ensureDemoUserSeeded(db);
  }

  const app = createApp({
    db,
    sessionSecret: config.sessionSecret,
    sessionTtlDays: config.sessionTtlDays,
    isProduction: config.isProduction,
    clientOrigin: config.clientOrigin,
    appUrl: config.appUrl,
    resendApiKey: config.resendApiKey,
    emailFrom: config.emailFrom,
  });

  const server = app.listen(config.port, () => {
    console.log(
      `TaskFlow server listening on http://localhost:${config.port} (dialect=${db.dialect}, env=${config.nodeEnv})`
    );
  });

  const shutdown = async () => {
    console.log('Shutting down gracefully...');
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
