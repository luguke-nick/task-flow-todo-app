import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { createDatabase, type Database } from '../db/index.js';
import { initializeSchema } from '../db/schema.js';
import { verifyPassword } from '../lib/auth.js';

describe('TaskFlow API Integration & Security Tests', () => {
  let db: Database;

  function buildApp(database: Database) {
    return createApp({
      db: database,
      sessionSecret: 'test-session-secret-12345',
      sessionTtlDays: 7,
      isProduction: false,
      clientOrigin: 'http://localhost:5173',
      appUrl: 'http://localhost:5173',
      disableRateLimit: true,
      serveStatic: false,
    });
  }

  async function requestReset(
    app: ReturnType<typeof createApp>,
    email: string
  ): Promise<{ token: string; body: { message: string; [key: string]: unknown } }> {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'development');
    try {
      const response = await request(app).post('/api/auth/forgot-password').send({ email }).expect(200);
      const logLine = log.mock.calls
        .map(([message]) => String(message))
        .find((message) => message.includes('[mailer] Password reset link'));
      expect(logLine).toBeDefined();
      const link = logLine?.match(/https?:\/\/\S+/)?.[0];
      expect(link).toBeDefined();
      const resetUrl = new URL(link!);
      expect(resetUrl.pathname).toBe('/reset-password');
      return { token: resetUrl.searchParams.get('token')!, body: response.body };
    } finally {
      log.mockRestore();
      vi.unstubAllEnvs();
    }
  }

  beforeEach(async () => {
    if (db) {
      await db.close();
    }
    db = createDatabase({ sqlitePath: ':memory:' });
    await initializeSchema(db);
  });

  afterAll(async () => {
    if (db) {
      await db.close();
    }
  });

  describe('Authentication & Sessions', () => {
    it('rejects unauthenticated requests to protected endpoints', async () => {
      const app = buildApp(db);
      const listsRes = await request(app).get('/api/lists');
      expect(listsRes.status).toBe(401);

      const createRes = await request(app).post('/api/lists').send({ name: 'Hidden' });
      expect(createRes.status).toBe(401);
    });

    describe('Password reset', () => {
      it('returns the same generic response for existing and non-existent email addresses', async () => {
        const app = buildApp(db);
        await request(app)
          .post('/api/auth/signup')
          .send({ email: 'reset@example.com', password: 'Password123!' })
          .expect(201);

        const validResponse = await requestReset(app, 'reset@example.com');
        expect(validResponse.token).toHaveLength(43);
        const missingResponse = await request(app)
          .post('/api/auth/forgot-password')
          .send({ email: 'missing@example.com' })
          .expect(200);

        expect(validResponse.body).toEqual(missingResponse.body);
        expect(validResponse.body.message).toMatch(/if an account with that email exists/i);
        expect(validResponse.body.previewUrl).toBeUndefined();
      });

      it('rejects invalid and expired reset tokens', async () => {
        const app = buildApp(db);
        await request(app)
          .post('/api/auth/signup')
          .send({ email: 'expired@example.com', password: 'Password123!' })
          .expect(201);
        const { token } = await requestReset(app, 'expired@example.com');

        await request(app)
          .post('/api/auth/reset-password')
          .send({ token: 'not-a-token', newPassword: 'NewPassword123!' })
          .expect(400);

        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        await db.execute(
          'UPDATE users SET reset_token_expires_at = $1 WHERE reset_token_hash = $2',
          [new Date(Date.now() - 60_000).toISOString(), tokenHash]
        );

        await request(app)
          .post('/api/auth/reset-password')
          .send({ token, newPassword: 'NewPassword123!' })
          .expect(400);
      });

      it('updates the password, clears the reset token, and prevents token reuse', async () => {
        const app = buildApp(db);
        await request(app)
          .post('/api/auth/signup')
          .send({ email: 'change@example.com', password: 'OldPassword123!' })
          .expect(201);
        const { token } = await requestReset(app, 'change@example.com');

        await request(app)
          .post('/api/auth/reset-password')
          .send({ token, newPassword: 'NewPassword123!' })
          .expect(200);

        const user = await db.queryOne<{
          password_hash: string;
          reset_token_hash: string | null;
          reset_token_expires_at: string | null;
        }>(
          'SELECT password_hash, reset_token_hash, reset_token_expires_at FROM users WHERE email = $1',
          ['change@example.com']
        );
        expect(user).not.toBeNull();
        expect(user!.reset_token_hash).toBeNull();
        expect(user!.reset_token_expires_at).toBeNull();
        expect(await verifyPassword('NewPassword123!', user!.password_hash)).toBe(true);

        await request(app)
          .post('/api/auth/reset-password')
          .send({ token, newPassword: 'AnotherPassword123!' })
          .expect(400);
        await request(app)
          .post('/api/auth/login')
          .send({ email: 'change@example.com', password: 'OldPassword123!' })
          .expect(401);
        await request(app)
          .post('/api/auth/login')
          .send({ email: 'change@example.com', password: 'NewPassword123!' })
          .expect(200);
      });
    });

    it('validates empty fields, invalid email, and duplicate accounts on signup', async () => {
      const app = buildApp(db);

      const emptyRes = await request(app)
        .post('/api/auth/signup')
        .send({ email: '', password: '' });
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.fieldErrors.email).toBeTruthy();

      const shortPwRes = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'alice@example.com', password: '123' });
      expect(shortPwRes.status).toBe(400);
      expect(shortPwRes.body.fieldErrors.password).toMatch(/8 characters/i);

      const okRes = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'Alice@Example.com', password: 'Password123!' });
      expect(okRes.status).toBe(201);
      expect(okRes.body.user.email).toBe('alice@example.com');

      const dupRes = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'alice@example.com', password: 'Password123!' });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error).toMatch(/already exists/i);
    });

    it('persists session across requests and invalidates on logout', async () => {
      const app = buildApp(db);
      const agent = request.agent(app);

      await agent
        .post('/api/auth/signup')
        .send({ email: 'bob@example.com', password: 'Password123!', displayName: 'Bob' })
        .expect(201);

      const meRes = await agent.get('/api/auth/me').expect(200);
      expect(meRes.body.user.email).toBe('bob@example.com');
      expect(meRes.body.user.displayName).toBe('Bob');

      await agent.post('/api/auth/logout').expect(200);

      await agent.get('/api/auth/me').expect(401);
      await agent.get('/api/lists').expect(401);

      // Wrong password rejected
      const badLogin = await agent
        .post('/api/auth/login')
        .send({ email: 'bob@example.com', password: 'WrongPassword!' });
      expect(badLogin.status).toBe(401);
      expect(badLogin.body.error).toMatch(/invalid email or password/i);

      // Valid login restores session
      await agent
        .post('/api/auth/login')
        .send({ email: 'bob@example.com', password: 'Password123!' })
        .expect(200);

      await agent.get('/api/auth/me').expect(200);
    });

    it('never stores plain text passwords in the database', async () => {
      const app = buildApp(db);
      await request(app)
        .post('/api/auth/signup')
        .send({ email: 'sec@example.com', password: 'SuperSecretPassword!' })
        .expect(201);

      const row = await db.queryOne<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE email = $1',
        ['sec@example.com']
      );
      expect(row).not.toBeNull();
      expect(row!.password_hash).not.toContain('SuperSecretPassword!');
      expect(row!.password_hash.startsWith('scrypt$')).toBe(true);
    });
  });

  describe('Lists & Items CRUD + Open Counts', () => {
    it('supports full list and item lifecycle and tracks open item counts', async () => {
      const app = buildApp(db);
      const agent = request.agent(app);

      await agent
        .post('/api/auth/signup')
        .send({ email: 'carol@example.com', password: 'Password123!' })
        .expect(201);

      // Create list
      const createList = await agent
        .post('/api/lists')
        .send({ name: 'Work Tasks' })
        .expect(201);
      const listId = createList.body.list.id;
      expect(createList.body.list.openCount).toBe(0);

      // Rename list
      const renameList = await agent
        .patch(`/api/lists/${listId}`)
        .send({ name: 'Work Priorities' })
        .expect(200);
      expect(renameList.body.list.name).toBe('Work Priorities');

      // Add 2 items
      const item1Res = await agent
        .post(`/api/lists/${listId}/items`)
        .send({ text: 'Write tests', dueDate: '2026-12-20' })
        .expect(201);
      const item2Res = await agent
        .post(`/api/lists/${listId}/items`)
        .send({ text: 'Deploy app' })
        .expect(201);

      const item1Id = item1Res.body.item.id;
      const item2Id = item2Res.body.item.id;

      // Check open count = 2
      let listsRes = await agent.get('/api/lists').expect(200);
      expect(listsRes.body.lists[0].openCount).toBe(2);
      expect(listsRes.body.lists[0].totalCount).toBe(2);

      // Mark item1 done -> open count = 1
      await agent
        .patch(`/api/items/${item1Id}`)
        .send({ isDone: true })
        .expect(200);

      listsRes = await agent.get('/api/lists').expect(200);
      expect(listsRes.body.lists[0].openCount).toBe(1);

      // Edit item2 text and toggle done -> not done
      const editRes = await agent
        .patch(`/api/items/${item2Id}`)
        .send({ text: 'Deploy app to HTTPS', isDone: true })
        .expect(200);
      expect(editRes.body.item.text).toBe('Deploy app to HTTPS');
      expect(editRes.body.item.isDone).toBe(true);

      await agent
        .patch(`/api/items/${item2Id}`)
        .send({ isDone: false })
        .expect(200);

      // Reorder items
      const reorderRes = await agent
        .post(`/api/lists/${listId}/items/reorder`)
        .send({ itemIds: [item2Id, item1Id] })
        .expect(200);
      expect(reorderRes.body.items[0].id).toBe(item2Id);

      // Clear completed removes item1, leaves item2
      const clearRes = await agent
        .post(`/api/lists/${listId}/items/clear-completed`)
        .expect(200);
      expect(clearRes.body.deletedCount).toBe(1);

      const itemsAfterClear = await agent.get(`/api/lists/${listId}/items`).expect(200);
      expect(itemsAfterClear.body.items).toHaveLength(1);
      expect(itemsAfterClear.body.items[0].id).toBe(item2Id);

      // Delete item2
      await agent.delete(`/api/items/${item2Id}`).expect(200);
      const itemsAfterDelete = await agent.get(`/api/lists/${listId}/items`).expect(200);
      expect(itemsAfterDelete.body.items).toHaveLength(0);

      // Delete list
      await agent.delete(`/api/lists/${listId}`).expect(200);
      const listsAfterDelete = await agent.get('/api/lists').expect(200);
      expect(listsAfterDelete.body.lists).toHaveLength(0);
    });
  });

  describe('Cross-User Authorization / IDOR Prevention', () => {
    it('prevents user B from reading, modifying, or deleting user A lists and items', async () => {
      const app = buildApp(db);
      const agentA = request.agent(app);
      const agentB = request.agent(app);

      await agentA
        .post('/api/auth/signup')
        .send({ email: 'usera@example.com', password: 'Password123!' })
        .expect(201);

      await agentB
        .post('/api/auth/signup')
        .send({ email: 'userb@example.com', password: 'Password123!' })
        .expect(201);

      const listARes = await agentA
        .post('/api/lists')
        .send({ name: 'Private List A' })
        .expect(201);
      const listAId = listARes.body.list.id;

      const itemARes = await agentA
        .post(`/api/lists/${listAId}/items`)
        .send({ text: 'Secret Task A' })
        .expect(201);
      const itemAId = itemARes.body.item.id;

      // User B sees empty lists
      const listsB = await agentB.get('/api/lists').expect(200);
      expect(listsB.body.lists).toHaveLength(0);

      // User B cannot access or tamper with User A's list or item
      await agentB.get(`/api/lists/${listAId}/items`).expect(404);
      await agentB.patch(`/api/lists/${listAId}`).send({ name: 'Hacked' }).expect(404);
      await agentB.delete(`/api/lists/${listAId}`).expect(404);
      await agentB.post(`/api/lists/${listAId}/items`).send({ text: 'Injected' }).expect(404);
      await agentB.patch(`/api/items/${itemAId}`).send({ text: 'Hacked Item', isDone: true }).expect(404);
      await agentB.delete(`/api/items/${itemAId}`).expect(404);
      await agentB.post(`/api/lists/${listAId}/items/clear-completed`).expect(404);

      // Verify User A's data is completely intact
      const verifyItemsA = await agentA.get(`/api/lists/${listAId}/items`).expect(200);
      expect(verifyItemsA.body.items).toHaveLength(1);
      expect(verifyItemsA.body.items[0].text).toBe('Secret Task A');
      expect(verifyItemsA.body.items[0].isDone).toBe(false);
    });
  });
});
