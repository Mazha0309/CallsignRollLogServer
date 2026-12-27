import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import Database from 'better-sqlite3';
import { AppConfig } from '../config';
import { AppError } from '../errors/app-error';

const DOMAIN = 'registration-invite-v1';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface RegistrationInviteSettings {
  required: boolean;
  fixedHash: string | null;
}

export interface ResolvedRegistrationInvite {
  /** Set when the code is a one-time invite that must be consumed atomically. */
  oneTimeId: string | null;
}

export function normalizeRegistrationInviteCode(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]/g, '');
}

export function isValidRegistrationInviteCode(value: string): boolean {
  return /^[A-Z0-9]{6,64}$/.test(normalizeRegistrationInviteCode(value));
}

export function generateRegistrationInviteCode(): string {
  return Array.from(
    randomBytes(8),
    (byte) => ALPHABET[byte % ALPHABET.length],
  ).join('');
}

export function hashRegistrationInviteCode(
  config: AppConfig,
  value: string,
): string {
  if (!config.inviteHmacKey) {
    throw new AppError(
      500,
      'INVITE_HMAC_KEY_MISSING',
      'INVITE_HMAC_KEY is required for registration invitation codes',
    );
  }
  return createHmac('sha256', config.inviteHmacKey)
    .update(`${DOMAIN}\0${normalizeRegistrationInviteCode(value)}`)
    .digest('hex');
}

export function readRegistrationInviteSettings(
  db: Database.Database,
): RegistrationInviteSettings {
  const row = db
    .prepare(
      `SELECT registration_invite_required, registration_fixed_invite_hash
       FROM server_settings WHERE id = 1`,
    )
    .get() as
    | {
        registration_invite_required: number;
        registration_fixed_invite_hash: string | null;
      }
    | undefined;
  if (!row) {
    throw new AppError(
      500,
      'SERVER_SETTINGS_MISSING',
      'Server settings are not initialized',
    );
  }
  if (row.registration_invite_required !== 0 && row.registration_invite_required !== 1) {
    throw new AppError(
      500,
      'SERVER_SETTINGS_INVALID',
      'Server registration invitation setting is invalid',
    );
  }
  return {
    required: row.registration_invite_required === 1,
    fixedHash: row.registration_fixed_invite_hash ?? null,
  };
}

/**
 * Accepts either the reusable fixed code or an unused one-time code.
 * Returns null for any invalid, used, revoked or malformed code; callers
 * deliberately return one error for all of them.
 */
export function resolveRegistrationInvite(
  db: Database.Database,
  config: AppConfig,
  value: string,
): ResolvedRegistrationInvite | null {
  if (!isValidRegistrationInviteCode(value)) return null;
  const settings = readRegistrationInviteSettings(db);
  const hash = hashRegistrationInviteCode(config, value);
  if (settings.fixedHash) {
    const expected = Buffer.from(settings.fixedHash, 'hex');
    const supplied = Buffer.from(hash, 'hex');
    if (
      expected.length === supplied.length &&
      timingSafeEqual(expected, supplied)
    ) {
      return { oneTimeId: null };
    }
  }
  const row = db
    .prepare(
      `SELECT id FROM registration_invites
       WHERE code_hash = ? AND used_at IS NULL AND revoked_at IS NULL`,
    )
    .get(hash) as { id: string } | undefined;
  return row ? { oneTimeId: row.id } : null;
}

export function consumeRegistrationInvite(
  db: Database.Database,
  inviteId: string,
  userId: string,
  usedAt: string = new Date().toISOString(),
): void {
  const result = db
    .prepare(
      `UPDATE registration_invites
       SET used_at = ?, used_by = ?
       WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL`,
    )
    .run(usedAt, userId, inviteId);
  if (result.changes !== 1) {
    throw new AppError(
      403,
      'REGISTRATION_INVITE_INVALID',
      'Registration invitation code is invalid',
    );
  }
}
