import type { AppConfig } from './config';

export type ConfigGroup =
  | 'network'
  | 'security'
  | 'session'
  | 'client'
  | 'limits'
  | 'llm'
  | 'runtime';

export interface ConfigField {
  key: keyof AppConfig;
  /** Environment variables loadConfig reads, in priority order. */
  env: string[];
  /** The name documented in .env.example, the README table and docker-compose. */
  docEnv?: string;
  group: ConfigGroup;
  kind: 'string' | 'integer' | 'boolean' | 'url' | 'string-list' | 'enum' | 'secret';
  /** Changeable through /admin/operational-settings. */
  editable: boolean;
  /** Takes effect only after a restart. */
  restartRequired: boolean;
  /** Returned by /api/v1/server-info. */
  exposed: boolean;
  secret: boolean;
  /** Where docEnv must appear. Every surface defaults to true. */
  surfaces?: { example?: boolean; readme?: boolean; compose?: boolean };
}

/**
 * The single list every configuration surface is checked against. This is
 * metadata only: parsing stays in config.ts, validation stays in the API.
 * The registry test fails when a surface drifts.
 */
export const CONFIG_FIELDS: readonly ConfigField[] = [
  {
    key: 'port',
    env: ['PORT'],
    docEnv: 'PORT',
    group: 'network',
    kind: 'integer',
    editable: true,
    restartRequired: true,
    exposed: false,
    secret: false,
  },
  {
    key: 'dbPath',
    env: ['DB_PATH'],
    docEnv: 'DB_PATH',
    group: 'runtime',
    kind: 'string',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: false,
  },
  {
    key: 'jwtSecret',
    env: ['JWT_SECRET'],
    docEnv: 'JWT_SECRET',
    group: 'security',
    kind: 'secret',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: true,
  },
  {
    key: 'jwtIssuer',
    env: ['JWT_ISSUER'],
    docEnv: 'JWT_ISSUER',
    group: 'security',
    kind: 'string',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: false,
  },
  {
    key: 'bootstrapSecret',
    env: ['ADMIN_BOOTSTRAP_TOKEN'],
    docEnv: 'ADMIN_BOOTSTRAP_TOKEN',
    group: 'security',
    kind: 'secret',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: true,
  },
  {
    key: 'inviteHmacKey',
    env: ['INVITE_HMAC_KEY'],
    docEnv: 'INVITE_HMAC_KEY',
    group: 'security',
    kind: 'secret',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: true,
  },
  {
    key: 'publicShareHmacKey',
    env: ['PUBLIC_SHARE_HMAC_KEY'],
    docEnv: 'PUBLIC_SHARE_HMAC_KEY',
    group: 'security',
    kind: 'secret',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: true,
  },
  {
    key: 'accessTokenTtlSeconds',
    env: ['ACCESS_TOKEN_TTL_SECONDS'],
    docEnv: 'ACCESS_TOKEN_TTL_SECONDS',
    group: 'session',
    kind: 'integer',
    editable: true,
    restartRequired: false,
    exposed: false,
    secret: false,
  },
  {
    key: 'refreshTokenTtlSeconds',
    env: ['REFRESH_TOKEN_TTL_SECONDS', 'REFRESH_TOKEN_TTL_DAYS'],
    docEnv: 'REFRESH_TOKEN_TTL_DAYS',
    group: 'session',
    kind: 'integer',
    editable: true,
    restartRequired: false,
    exposed: false,
    secret: false,
  },
  {
    key: 'corsOrigins',
    env: ['CORS_ORIGINS'],
    docEnv: 'CORS_ORIGINS',
    group: 'client',
    kind: 'string-list',
    editable: true,
    restartRequired: false,
    exposed: false,
    secret: false,
  },
  {
    key: 'trustProxy',
    env: ['TRUST_PROXY'],
    docEnv: 'TRUST_PROXY',
    group: 'network',
    kind: 'boolean',
    editable: true,
    restartRequired: true,
    exposed: false,
    secret: false,
  },
  {
    key: 'jsonBodyLimit',
    env: ['JSON_BODY_LIMIT'],
    docEnv: 'JSON_BODY_LIMIT',
    group: 'limits',
    kind: 'string',
    editable: true,
    restartRequired: true,
    exposed: false,
    secret: false,
  },
  {
    key: 'rateLimitEnabled',
    env: ['RATE_LIMIT_ENABLED'],
    docEnv: 'RATE_LIMIT_ENABLED',
    group: 'limits',
    kind: 'boolean',
    editable: true,
    restartRequired: true,
    exposed: false,
    secret: false,
  },
  {
    key: 'environment',
    env: ['NODE_ENV'],
    docEnv: 'NODE_ENV',
    group: 'runtime',
    kind: 'string',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: false,
    surfaces: { compose: false },
  },
  {
    key: 'containerMode',
    env: ['CONTAINER_MODE'],
    docEnv: 'CONTAINER_MODE',
    group: 'runtime',
    kind: 'boolean',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: false,
    surfaces: { example: false },
  },
  {
    key: 'webClientUrl',
    env: ['WEB_CLIENT_URL'],
    docEnv: 'WEB_CLIENT_URL',
    group: 'client',
    kind: 'url',
    editable: true,
    restartRequired: false,
    exposed: true,
    secret: false,
  },
  {
    key: 'officialSiteUrl',
    env: ['OFFICIAL_SITE_URL'],
    docEnv: 'OFFICIAL_SITE_URL',
    group: 'client',
    kind: 'url',
    editable: true,
    restartRequired: false,
    exposed: true,
    secret: false,
  },
  {
    key: 'llmProvider',
    env: ['LLM_PROVIDER'],
    docEnv: 'LLM_PROVIDER',
    group: 'llm',
    kind: 'enum',
    editable: true,
    restartRequired: false,
    exposed: false,
    secret: false,
  },
  {
    key: 'llmBaseUrl',
    env: ['LLM_BASE_URL'],
    docEnv: 'LLM_BASE_URL',
    group: 'llm',
    kind: 'string',
    editable: true,
    restartRequired: false,
    exposed: false,
    secret: false,
  },
  {
    key: 'llmModel',
    env: ['LLM_MODEL'],
    docEnv: 'LLM_MODEL',
    group: 'llm',
    kind: 'string',
    editable: true,
    restartRequired: false,
    exposed: false,
    secret: false,
  },
  {
    key: 'llmApiKey',
    env: ['LLM_API_KEY'],
    docEnv: 'LLM_API_KEY',
    group: 'llm',
    kind: 'secret',
    editable: false,
    restartRequired: true,
    exposed: false,
    secret: true,
  },
  {
    key: 'llmTimeoutSeconds',
    env: ['LLM_TIMEOUT_SECONDS'],
    docEnv: 'LLM_TIMEOUT_SECONDS',
    group: 'llm',
    kind: 'integer',
    editable: true,
    restartRequired: false,
    exposed: false,
    secret: false,
  },
];

export function surfaceEnabled(field: ConfigField, surface: 'example' | 'readme' | 'compose'): boolean {
  return field.surfaces?.[surface] !== false;
}
