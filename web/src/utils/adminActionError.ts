import type { TranslationKey } from '../i18n';

interface ApiErrorLike {
  status: number;
  code: string;
  message: string;
}

function isApiErrorLike(error: unknown): error is ApiErrorLike {
  if (!error || typeof error !== 'object') return false;
  const value = error as Partial<ApiErrorLike>;
  return typeof value.status === 'number' && typeof value.code === 'string' &&
    typeof value.message === 'string';
}

const ADMIN_ERROR_KEYS: Record<string, TranslationKey> = {
  VALIDATION_FAILED: 'error.VALIDATION_FAILED',
  ADMIN_ELEVATION_REQUIRED: 'error.ADMIN_ELEVATION_REQUIRED',
  ADMIN_ELEVATION_INVALID: 'error.ADMIN_ELEVATION_INVALID',
  NETWORK_ERROR: 'error.NETWORK_ERROR',
  FORBIDDEN: 'error.FORBIDDEN',
  NOT_FOUND: 'error.NOT_FOUND',
};

export function adminActionErrorMessage(error: unknown, fallback: string): string {
  if (isApiErrorLike(error)) return `${error.message} (${error.code})`;
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

/** Localized admin error text; unknown codes keep the server message. */
export function adminErrorMessage(
  error: unknown,
  t: (key: TranslationKey, values?: Record<string, string | number>) => string,
): string {
  if (!isApiErrorLike(error)) {
    return error instanceof Error && error.message.trim() ? error.message : t('error.default');
  }
  if (error.code === 'VALIDATION_FAILED') return `${t('error.VALIDATION_FAILED')} ${error.message}`;
  const key = ADMIN_ERROR_KEYS[error.code];
  return key ? t(key) : `${error.message} (${error.code})`;
}

export function isElevationError(error: unknown): boolean {
  return isApiErrorLike(error) &&
    (error.code === 'ADMIN_ELEVATION_REQUIRED' || error.code === 'ADMIN_ELEVATION_INVALID');
}

export function shouldReloadAfterAdminActionError(error: unknown): boolean {
  return isApiErrorLike(error) && error.status === 409;
}

export type AdminDangerActionRecovery = 'keep-open' | 'dismiss-and-reload';

export function adminDangerActionRecovery(error: unknown): AdminDangerActionRecovery {
  return shouldReloadAfterAdminActionError(error) ? 'dismiss-and-reload' : 'keep-open';
}
