import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import {
  acceptShareRequest,
  cancelShareRequest,
  createShareRequest,
  revokeShareGrant,
  updateShareGrant,
} from '../src/account-share/service';
import {
  listSharedCallsignHistory,
  readSharedDictionary,
} from '../src/account-share/dictionary';
import { openDatabase } from '../src/db/database';
import { AppError } from '../src/errors/app-error';
import { validatePersonalDictionarySnapshot } from '../src/personal-dictionary-snapshot/model';
import { validatePersonalSnapshot } from '../src/personal-snapshot/model';

const now = '2026-10-16T00:00:00.000Z';

function fails(code: string) {
  return (error: unknown) => error instanceof AppError && error.code === code;
}

function user(db: ReturnType<typeof openDatabase>, id: string) {
  db.prepare(`INSERT INTO users (id, username, password_hash, role, created_at, updated_at)
    VALUES (?, ?, 'unused', 'user', ?, ?)`).run(id, id, now, now);
}

function session(db: ReturnType<typeof openDatabase>, id: string, owner = 'owner') {
  db.prepare(`INSERT INTO sessions (id, title, status, owner_user_id, created_at, updated_at)
    VALUES (?, ?, 'active', ?, ?, ?)`).run(id, id, owner, now, now);
  db.prepare(`INSERT INTO session_members (id, session_id, user_id, role, created_at, updated_at)
    VALUES (?, ?, ?, 'owner', ?, ?)`).run(randomUUID(), id, owner, now, now);
}

function logRow(syncId: string, sessionId: string, callsign: string, time: string, extra: Record<string, unknown> = {}) {
  return {
    sync_id: syncId,
    session_id: sessionId,
    time,
    controller: 'BG5CRL',
    callsign,
    rst_sent: '59',
    rst_rcvd: '59',
    qth: null,
    device: null,
    power: null,
    antenna: null,
    height: null,
    remarks: 'secret note',
    created_at: now,
    updated_at: now,
    deleted_at: null,
    source_device_id: null,
    ...extra,
  };
}

function storePersonal(db: ReturnType<typeof openDatabase>, logs: ReturnType<typeof logRow>[]) {
  const valid = validatePersonalSnapshot({
    version: 1,
    exportedAt: now,
    sessions: ['p1', 'p2'].map((id) => ({
      session_id: id,
      title: id,
      status: 'active',
      created_at: now,
      updated_at: now,
      closed_at: null,
      deleted_at: null,
    })),
    logs,
  });
  db.prepare(`INSERT INTO personal_cloud_snapshots (
      user_id, revision, format_version, snapshot_json, session_count, log_count,
      byte_size, checksum, created_at, updated_at
    ) VALUES ('owner', 1, 1, ?, ?, ?, ?, ?, ?, ?)`).run(
    valid.serialized,
    valid.sessionCount,
    valid.logCount,
    valid.byteSize,
    valid.checksum,
    now,
    now,
  );
}

function storeDictionary(db: ReturnType<typeof openDatabase>) {
  const valid = validatePersonalDictionarySnapshot({
    version: 1,
    exportedAt: now,
    items: [
      { dictType: 'callsign', raw: 'BG5AAA', origin: 'user', state: 'active', pinyin: null, abbreviation: 'bg' },
      { dictType: 'antenna', raw: 'Yagi', origin: 'builtin', state: 'deleted', pinyin: null, abbreviation: null },
      { dictType: 'device', raw: 'IC-705', origin: 'user', state: 'active', pinyin: 'ic 705', abbreviation: null },
    ],
  });
  db.prepare(`INSERT INTO personal_dictionary_snapshots (
      user_id, revision, format_version, snapshot_json, item_count, active_count,
      deleted_count, byte_size, checksum, created_at, updated_at
    ) VALUES ('owner', 4, 1, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    valid.serialized,
    valid.itemCount,
    valid.activeCount,
    valid.deletedCount,
    valid.byteSize,
    valid.checksum,
    now,
    now,
  );
}

function database() {
  const db = openDatabase(':memory:');
  for (const id of ['owner', 'reader', 'other']) user(db, id);
  session(db, 'c1');
  session(db, 'c2');
  session(db, 'foreign', 'other');
  return db;
}

function share(db: ReturnType<typeof openDatabase>, shareDictionary?: boolean) {
  const created = createShareRequest(db, {
    grantorUserId: 'owner',
    granteeUsername: 'reader',
    includePersonal: true,
    includeOwned: true,
    includeEditor: false,
    canJoinAs: 'none',
    scopeMode: 'selected',
    selectedSessions: [
      { source: 'personal', sessionId: 'p1' },
      { source: 'collaboration', sessionId: 'c1' },
    ],
    ...(shareDictionary === undefined ? {} : { shareDictionary }),
    requestId: randomUUID(),
    mutationId: randomUUID(),
  });
  return acceptShareRequest(db, {
    grantId: created.id,
    actorUserId: 'reader',
    requestId: randomUUID(),
    mutationId: randomUUID(),
  });
}

test('omitted shareDictionary stays off and an explicit true is stored', () => {
  const db = database();
  const off = createShareRequest(db, {
    grantorUserId: 'owner',
    granteeUsername: 'reader',
    includePersonal: true,
    includeOwned: true,
    includeEditor: false,
    canJoinAs: 'none',
    requestId: 'off',
    mutationId: 'off',
  });
  assert.equal(off.shareDictionary, false);
  cancelShareRequest(db, { grantId: off.id, actorUserId: 'owner', requestId: 'cancel', mutationId: 'cancel' });
  const on = createShareRequest(db, {
    grantorUserId: 'owner',
    granteeUsername: 'reader',
    includePersonal: true,
    includeOwned: true,
    includeEditor: false,
    canJoinAs: 'none',
    shareDictionary: true,
    requestId: 'on',
    mutationId: 'on',
  });
  assert.equal(on.shareDictionary, true);
  const updated = updateShareGrant(db, {
    grantId: on.id,
    actorUserId: 'owner',
    shareDictionary: false,
    requestId: 'patch',
    mutationId: 'patch',
  });
  assert.equal(updated.shareDictionary, false);
  db.close();
});

test('accepted grantee reads only active user dictionary items', () => {
  const db = database();
  storePersonal(db, []);
  storeDictionary(db);
  const grant = share(db, true);
  const before = db.prepare('SELECT byte_size FROM personal_dictionary_snapshots WHERE user_id = ?').get('owner');
  const result = readSharedDictionary(db, { grantId: grant.id, actorUserId: 'reader' });
  assert.equal(result.exists, true);
  assert.equal(result.revision, 4);
  assert.equal(result.grantorUsername, 'owner');
  assert.deepEqual(result.items.map((item) => item.raw).sort(), ['BG5AAA', 'IC-705']);
  assert.equal(result.items.find((item) => item.raw === 'BG5AAA')?.abbreviation, 'bg');
  assert.deepEqual(
    db.prepare('SELECT byte_size FROM personal_dictionary_snapshots WHERE user_id = ?').get('owner'),
    before,
  );
  db.close();
});

test('missing dictionary snapshot is an empty read', () => {
  const db = database();
  storePersonal(db, []);
  const grant = share(db, true);
  const result = readSharedDictionary(db, { grantId: grant.id, actorUserId: 'reader' });
  assert.deepEqual(result, {
    grantId: grant.id,
    grantorUsername: 'owner',
    exists: false,
    revision: 0,
    items: [],
  });
  db.close();
});

test('dictionary and history reads use one 404 when the grant cannot be used', () => {
  const db = database();
  storePersonal(db, [logRow('local-1', 'p1', 'BG5AAA', '2026-10-16T01:00:00.000Z', { device: 'IC-705' })]);
  storeDictionary(db);
  const pending = createShareRequest(db, {
    grantorUserId: 'owner',
    granteeUsername: 'reader',
    includePersonal: true,
    includeOwned: true,
    includeEditor: false,
    canJoinAs: 'none',
    shareDictionary: true,
    requestId: 'pending',
    mutationId: 'pending',
  });
  for (const actor of ['reader', 'owner', 'other']) {
    assert.throws(() => readSharedDictionary(db, { grantId: pending.id, actorUserId: actor }), fails('NOT_FOUND'));
  }
  const accepted = acceptShareRequest(db, {
    grantId: pending.id,
    actorUserId: 'reader',
    requestId: 'accept',
    mutationId: 'accept',
  });
  updateShareGrant(db, {
    grantId: accepted.id,
    actorUserId: 'owner',
    shareDictionary: false,
    requestId: 'off',
    mutationId: 'off',
  });
  assert.throws(() => readSharedDictionary(db, { grantId: accepted.id, actorUserId: 'reader' }), fails('NOT_FOUND'));
  updateShareGrant(db, {
    grantId: accepted.id,
    actorUserId: 'owner',
    shareDictionary: true,
    requestId: 'on',
    mutationId: 'on',
  });
  revokeShareGrant(db, { grantId: accepted.id, actorUserId: 'owner', requestId: 'gone', mutationId: 'gone' });
  assert.throws(
    () => listSharedCallsignHistory(db, { grantId: accepted.id, actorUserId: 'reader', callsign: 'BG5AAA' }),
    fails('NOT_FOUND'),
  );
  assert.throws(
    () => readSharedDictionary(db, { grantId: 'missing', actorUserId: 'reader' }),
    fails('NOT_FOUND'),
  );
  db.close();
});

test('callsign history stays inside the grant and returns only fill fields', () => {
  const db = database();
  const logs = [
    logRow('p1-new', 'p1', 'bg5aaa', '2026-10-16T03:00:00.000Z', { device: 'new', qth: 'Shanghai', power: '10W', antenna: 'GP', height: '15m' }),
    logRow('p1-old', 'p1', 'BG5AAA', '2026-10-16T01:00:00.000Z', { device: 'old' }),
    logRow('p1-deleted', 'p1', 'BG5AAA', '2026-10-16T04:00:00.000Z', { device: 'gone', deleted_at: now }),
    logRow('p2-hidden', 'p2', 'BG5AAA', '2026-10-16T05:00:00.000Z', { device: 'hidden' }),
    ...Array.from({ length: 9 }, (_, index) => logRow(
      `extra-${index}`,
      'p1',
      'BG5AAA',
      `2026-10-15T0${index}:00:00.000Z`,
      { device: `extra-${index}` },
    )),
  ];
  storePersonal(db, logs);
  db.prepare(`INSERT INTO logs (
      sync_id, session_id, controller, callsign, time, device, qth, power, antenna, height,
      remarks, rst_sent, created_at, updated_at
    ) VALUES ('c1-1', 'c1', 'BG5CRL', 'BG5AAA', '2026-10-16T02:00:00.000Z', 'collab', 'Hangzhou', '5W', 'Yagi', '8m', 'hidden', '59', ?, ?)`).run(now, now);
  db.prepare(`INSERT INTO logs (
      sync_id, session_id, controller, callsign, time, device, created_at, updated_at
    ) VALUES ('c2-1', 'c2', 'BG5CRL', 'BG5AAA', '2026-10-16T06:00:00.000Z', 'outside', ?, ?)`).run(now, now);
  const before = db.prepare('SELECT byte_size FROM personal_cloud_snapshots WHERE user_id = ?').get('owner');
  const grant = share(db, true);
  const result = listSharedCallsignHistory(db, {
    grantId: grant.id,
    actorUserId: 'reader',
    callsign: '  bg5aaa  ',
  });
  assert.equal(result.callsign, 'BG5AAA');
  assert.equal(result.items.length, 10);
  assert.deepEqual(result.items[0], {
    candidateId: 'p1-new',
    callsign: 'BG5AAA',
    device: 'new',
    antenna: 'GP',
    qth: 'Shanghai',
    power: '10W',
    height: '15m',
  });
  assert.equal(result.items[1].candidateId, 'c1-1');
  assert.ok(result.items.every((item) => !('remarks' in item) && !('time' in item) && !('rst_sent' in item)));
  assert.ok(result.items.every((item) => item.device !== 'hidden' && item.device !== 'outside' && item.device !== 'gone'));
  assert.deepEqual(
    db.prepare('SELECT byte_size FROM personal_cloud_snapshots WHERE user_id = ?').get('owner'),
    before,
  );
  assert.throws(
    () => listSharedCallsignHistory(db, { grantId: grant.id, actorUserId: 'reader', callsign: 'A' }),
    fails('VALIDATION_FAILED'),
  );
  db.close();
});

test('a promoted personal session contributes its collaboration copy once', () => {
  const db = database();
  storePersonal(db, [logRow('same', 'p1', 'BG5AAA', '2026-10-16T01:00:00.000Z', { device: 'snapshot' })]);
  session(db, 'p1');
  db.prepare(`INSERT INTO personal_session_promotions (owner_user_id, session_id, original_snapshot_json, promoted_at)
    VALUES ('owner', 'p1', '{}', ?)`).run(now);
  db.prepare(`INSERT INTO logs (
      sync_id, session_id, controller, callsign, time, device, created_at, updated_at
    ) VALUES ('same', 'p1', 'BG5CRL', 'BG5AAA', '2026-10-16T01:00:00.000Z', 'live', ?, ?)`).run(now, now);
  const grant = share(db, true);
  const result = listSharedCallsignHistory(db, { grantId: grant.id, actorUserId: 'reader', callsign: 'BG5AAA' });
  assert.deepEqual(result.items.map((item) => item.device), ['live']);
  db.close();
});

const JWT_SECRET = 'account-share-dictionary-test-secret-32';
const JWT_ISSUER = 'account-share-dictionary-test';

test('server info advertises dictionary sharing and unknown callers get 404', async () => {
  const db = openDatabase(':memory:');
  user(db, 'owner');
  user(db, 'reader');
  const server: Server = createServer(createApp({
    db,
    config: {
      jwtSecret: JWT_SECRET,
      jwtIssuer: JWT_ISSUER,
      rateLimitEnabled: false,
      environment: 'test',
    },
  }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const info = await fetch(`${base}/api/v1/server-info`);
    const body = await info.json() as { features: string[] };
    assert.ok(!body.features.includes('accountShareDictionary'));
    const token = jwt.sign(
      { type: 'access', role: 'user', jti: randomUUID(), av: 1 },
      JWT_SECRET,
      { algorithm: 'HS256', issuer: JWT_ISSUER, audience: 'openlogtool-v1', subject: 'reader', expiresIn: 300 },
    );
    const missing = await fetch(`${base}/api/v1/account/session-shares/missing/dictionary`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(missing.status, 404);
    const missingBody = await missing.json() as { error: { code: string } };
    assert.equal(missingBody.error.code, 'NOT_FOUND');
    assert.equal(missing.headers.get('cache-control'), 'no-store');
    const created = await fetch(`${base}/api/v1/account/session-shares`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${jwt.sign(
          { type: 'access', role: 'user', jti: randomUUID(), av: 1 },
          JWT_SECRET,
          { algorithm: 'HS256', issuer: JWT_ISSUER, audience: 'openlogtool-v1', subject: 'owner', expiresIn: 300 },
        )}`,
        'content-type': 'application/json',
        'idempotency-key': 'dict-http',
      },
      body: JSON.stringify({ granteeUsername: 'reader', shareDictionary: 'yes' }),
    });
    assert.equal(created.status, 422);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    db.close();
  }
});
