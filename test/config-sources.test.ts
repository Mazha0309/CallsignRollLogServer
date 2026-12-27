import assert from 'node:assert/strict';
import test from 'node:test';
import { configSourceMap } from '../src/admin/config-sources';

test('sources distinguish overrides, environment and defaults', () => {
  const base = {
    port: 3000,
    webClientUrl: '',
    llmModel: 'env-model',
    officialSiteUrl: '',
  };
  const defaults = {
    port: 3000,
    webClientUrl: '',
    llmModel: '',
    officialSiteUrl: '',
  };
  const overrides = { webClientUrl: 'https://client.example/' };

  assert.deepEqual(configSourceMap(base, defaults, overrides), {
    port: 'default',
    webClientUrl: 'override',
    llmModel: 'environment',
    officialSiteUrl: 'default',
  });
});

test('array values compare structurally', () => {
  const base = { corsOrigins: ['https://radio.example'] };
  const defaults = { corsOrigins: [] };
  assert.equal(configSourceMap(base, defaults, {}).corsOrigins, 'environment');
  assert.equal(configSourceMap(defaults, defaults, {}).corsOrigins, 'default');
});
