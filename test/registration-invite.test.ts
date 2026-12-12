import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import type { AppConfig } from '../src/config';
import { openDatabase } from '../src/db/database';

interface HttpResult {
  status: number;
  body: Record<string, any>;
  text: string;
  headers: Headers;
}

const config: AppConfig = {
  port: 0,
  dbPath: ':memory:',
  jwtSecret: 'registration-invite-test-jwt-secret-8f2d1c4e-6a9b-4f7d',
  jwtIssuer: 'registration-invite-test',
  bootstrapSecret: '',
  inviteHmacKey: 'registration-invite-test-hmac-key-3c7d9b1f-2e4a',
  publicShareHmacKey: 'registration-invite-test-public-key-5b8e2c',
  accessTokenTtlSeconds: 300,
  refreshTokenTtlSeconds: 3_600,
  corsOrigins: [],
  trustProxy: false,
  jsonBodyLimit: '1mb',
  rateLimitEnabled: false,
  environment: 'test',
};

let directory: string;
let db: ReturnType<typeof openDatabase>;
let server: Server;
let baseUrl: string;

function accessToken(userId = 'admin'): string {
  return jwt.sign(
    { type: 'access', role: 'admin' },
    config.jwtSecret,
    {
      algorithm: 'HS256',
      subject: userId,
      jwtid: randomUUID(),
      issuer: config.jwtIssuer,
      audience: 'openlogtool-v1',
      expiresIn: 300,
    },
  );
}

function elevationToken(userId = 'admin'): string {
  return jwt.sign(
    { type: 'admin-elevation', authVersion: 1 },
    config.jwtSecret,
    {
      algorithm: 'HS256',
      subject: userId,
      jwtid: randomUUID(),
      issuer: config.jwtIssuer,
      audience: 'openlogtool-admin-elevation-v1',
      expiresIn: 300,
    },
  );
}

async function request(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    elevated?: boolean;
    idempotencyKey?: string;
  } = {},
): Promise<HttpResult> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      accept: 'application/json',
      'x-request-id': randomUUID(),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body === undefined
        ? {}
        : { 'content-type': 'application/json' }),
      ...(options.elevated
        ? {
            'x-admin-elevation': elevationToken(),
            'idempotency-key': options.idempotencyKey ?? randomUUID(),
          }
        : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(5_000),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Record<string, any>) : {},
    text,
    headers: response.headers,
  };
}

function assertError(result: HttpResult, status: number, code: string): void {
  assert.equal(result.status, status, result.text);
  assert.equal(result.body.error?.code, code, result.text);
}

async function updateRegistration(
  body: Record<string, unknown>,
): Promise<HttpResult> {
  return request('/api/v1/admin/settings', {
    method: 'PATCH',
    token: accessToken(),
    elevated: true,
    body,
  });
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'openlogtool-registration-invite-'));
  const databasePath = join(directory, 'server.db');
  db = openDatabase(databasePath);
  config.dbPath = databasePath;
  db.prepare(`
    INSERT INTO users (id, username, password_hash, role, created_at, updated_at)
    VALUES ('admin', 'admin', 'unused-hash', 'admin', ?, ?)
  `).run(new Date().toISOString(), new Date().toISOString());
  server = createServer(createApp({ db, config }));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
  db?.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('filing footer HTML is parsed, exposed and cleared', async () => {
  const html =
    '<a href="https://beian.miit.gov.cn/">浙ICP备12345678号</a>';
  const saved = await request('/api/v1/admin/filing-footer', {
    method: 'PUT',
    token: accessToken(),
    elevated: true,
    body: { html, reason: 'Add the filing footer' },
  });
  assert.equal(saved.status, 200, saved.text);
  assert.deepEqual(saved.body.filingFooter, [
    { text: '浙ICP备12345678号', href: 'https://beian.miit.gov.cn/' },
  ]);

  const info = await request('/api/v1/server-info');
  assert.deepEqual(info.body.filingFooter, [
    { text: '浙ICP备12345678号', href: 'https://beian.miit.gov.cn/' },
  ]);

  const cleared = await request('/api/v1/admin/filing-footer', {
    method: 'DELETE',
    token: accessToken(),
    elevated: true,
    body: { reason: 'Remove the filing footer' },
  });
  assert.equal(cleared.status, 200, cleared.text);
  assert.deepEqual(cleared.body.filingFooter, []);
  const after = await request('/api/v1/server-info');
  assert.deepEqual(after.body.filingFooter, []);
});

test('invitation mode gates registration and accepts fixed and one-time codes', async () => {
  const fixedCode = 'FIXEDCODE123';
  const enabled = await updateRegistration({
    registrationEnabled: true,
    registrationInviteRequired: true,
    registrationFixedInviteCode: fixedCode,
    reason: 'Enable invitation registration',
  });
  assert.equal(enabled.status, 200, enabled.text);
  assert.equal(enabled.body.registrationEnabled, true);
  assert.equal(enabled.body.registrationInviteRequired, true);
  assert.equal(enabled.body.registrationFixedInviteConfigured, true);

  const info = await request('/api/v1/server-info');
  assert.equal(info.status, 200, info.text);
  assert.equal(info.body.registrationInviteRequired, true);

  const missing = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username: `missing${randomUUID().slice(0, 8)}`, password: 'Invite-pass-123!' },
  });
  assertError(missing, 403, 'REGISTRATION_INVITE_REQUIRED');

  const wrong = await request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      username: `wrong${randomUUID().slice(0, 8)}`,
      password: 'Invite-pass-123!',
      inviteCode: 'WRONGCODE999',
    },
  });
  assertError(wrong, 403, 'REGISTRATION_INVITE_INVALID');

  const fixedUsername = `fixed${randomUUID().slice(0, 8)}`;
  const fixed = await request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      username: fixedUsername,
      password: 'Invite-pass-123!',
      inviteCode: fixedCode,
    },
  });
  assert.equal(fixed.status, 201, fixed.text);

  // A second registration may reuse the fixed code.
  const fixedAgain = await request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      username: `fixed${randomUUID().slice(0, 8)}`,
      password: 'Invite-pass-123!',
      inviteCode: fixedCode,
    },
  });
  assert.equal(fixedAgain.status, 201, fixedAgain.text);

  const generated = await request('/api/v1/admin/registration-invites', {
    method: 'POST',
    token: accessToken(),
    elevated: true,
    body: { reason: 'Generate a one-time invitation' },
  });
  assert.equal(generated.status, 201, generated.text);
  const code = String(generated.body.code);
  assert.match(code, /^[A-Z0-9]{8}$/);

  const oneTime = await request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      username: `once${randomUUID().slice(0, 8)}`,
      password: 'Invite-pass-123!',
      inviteCode: code,
    },
  });
  assert.equal(oneTime.status, 201, oneTime.text);

  const reused = await request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      username: `once${randomUUID().slice(0, 8)}`,
      password: 'Invite-pass-123!',
      inviteCode: code,
    },
  });
  assertError(reused, 403, 'REGISTRATION_INVITE_INVALID');

  const toRevoke = await request('/api/v1/admin/registration-invites', {
    method: 'POST',
    token: accessToken(),
    elevated: true,
    body: { reason: 'Generate an invitation to revoke' },
  });
  assert.equal(toRevoke.status, 201, toRevoke.text);
  const revoked = await request(
    `/api/v1/admin/registration-invites/${encodeURIComponent(String(toRevoke.body.id))}`,
    {
      method: 'DELETE',
      token: accessToken(),
      elevated: true,
      body: { reason: 'Revoke the unused invitation' },
    },
  );
  assert.equal(revoked.status, 200, revoked.text);

  const revokedAttempt = await request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      username: `revoked${randomUUID().slice(0, 8)}`,
      password: 'Invite-pass-123!',
      inviteCode: String(toRevoke.body.code),
    },
  });
  assertError(revokedAttempt, 403, 'REGISTRATION_INVITE_INVALID');

  const list = await request('/api/v1/admin/registration-invites', {
    token: accessToken(),
  });
  assert.equal(list.status, 200, list.text);
  const statuses = new Map(
    (list.body.items as Array<{ id: string; status: string }>).map((item) => [
      item.id,
      item.status,
    ]),
  );
  assert.equal(statuses.get(String(generated.body.id)), 'used');
  assert.equal(statuses.get(String(toRevoke.body.id)), 'revoked');

  // Web portal registration follows the same invitation policy.
  const webUsername = `web${randomUUID().slice(0, 8)}`;
  const web = await request('/api/v1/web-auth/register', {
    method: 'POST',
    body: {
      username: webUsername,
      password: 'Invite-pass-123!',
      inviteCode: fixedCode,
    },
  });
  assert.equal(web.status, 201, web.text);

  const cleared = await updateRegistration({
    registrationInviteRequired: false,
    registrationFixedInviteCode: null,
    reason: 'Restore the registration baseline',
  });
  assert.equal(cleared.status, 200, cleared.text);
  assert.equal(cleared.body.registrationInviteRequired, false);
  assert.equal(cleared.body.registrationFixedInviteConfigured, false);

  const afterClear = await request('/api/v1/server-info');
  assert.equal(afterClear.body.registrationInviteRequired, false);
});
