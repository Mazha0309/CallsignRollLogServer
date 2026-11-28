import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { EDITABLE_CONFIG_KEYS, RESTART_CONFIG_KEYS } from '../src/api/admin-governance-v1';
import { loadConfig } from '../src/config';
import { CONFIG_FIELDS, surfaceEnabled } from '../src/config-registry';
import { openDatabase } from '../src/db/database';
import { runMigrations } from '../src/db/migrations';

const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

test('the registry covers every runtime configuration key exactly once', () => {
  const expected = Object.keys(loadConfig({})).sort();
  const actual = CONFIG_FIELDS.map((field) => field.key).sort();
  assert.deepEqual(actual, expected);
  assert.equal(new Set(actual).size, actual.length, 'duplicate registry keys');
});

test('environment variable names are not claimed twice', () => {
  const names = CONFIG_FIELDS.flatMap((field) => field.env);
  assert.equal(new Set(names).size, names.length, 'duplicate environment variable');
});

test('every documented environment variable reaches all its surfaces', () => {
  for (const field of CONFIG_FIELDS) {
    if (!field.docEnv) continue;
    const name = field.docEnv;
    if (surfaceEnabled(field, 'example')) {
      assert.match(example, new RegExp(`^${name}=`, 'm'), `${name} missing from .env.example`);
    }
    if (surfaceEnabled(field, 'readme')) {
      assert.ok(readme.includes(`\`${name}\``), `${name} missing from the README table`);
    }
    if (surfaceEnabled(field, 'compose')) {
      assert.match(compose, new RegExp(`^\\s*${name}:`, 'm'), `${name} missing from docker-compose.yml`);
    }
  }
});

test('the admin allowlists match the registry', () => {
  assert.deepEqual(
    [...EDITABLE_CONFIG_KEYS].sort(),
    CONFIG_FIELDS.filter((field) => field.editable).map((field) => field.key).sort(),
  );
  assert.deepEqual(
    [...RESTART_CONFIG_KEYS].sort(),
    CONFIG_FIELDS.filter((field) => field.editable && field.restartRequired)
      .map((field) => field.key)
      .sort(),
  );
});

test('the migrated override table accepts every editable key', () => {
  const db = openDatabase(':memory:');
  try {
    runMigrations(db);
    db.exec(`INSERT INTO users(id,username,password_hash,role,created_at,updated_at)
      VALUES ('admin','Admin','hash','admin','now','now')`);
    const insert = db.prepare(`
      INSERT INTO server_config_overrides (key, value_json, updated_by, updated_at)
      VALUES (?, 'null', 'admin', 'now')
    `);
    for (const key of EDITABLE_CONFIG_KEYS) {
      db.prepare('DELETE FROM server_config_overrides').run();
      assert.doesNotThrow(() => insert.run(key), `${key} is rejected by the override CHECK`);
    }
  } finally {
    db.close();
  }
});
