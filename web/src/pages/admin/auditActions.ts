import type { TranslationKey } from '../../i18n';

/** Human-readable labels for the governance audit action codes. */
export const AUDIT_ACTION_LABELS: Record<string, TranslationKey> = {
  'account_share.accepted': 'audit.action.accountShareAccepted',
  'account_share.blocked': 'audit.action.accountShareBlocked',
  'account_share.cancelled': 'audit.action.accountShareCancelled',
  'account_share.joined': 'audit.action.accountShareJoined',
  'account_share.rejected': 'audit.action.accountShareRejected',
  'account_share.requested': 'audit.action.accountShareRequested',
  'account_share.revoked': 'audit.action.accountShareRevoked',
  'account_share.session_promoted': 'audit.action.accountShareSessionPromoted',
  'account_share.unblocked': 'audit.action.accountShareUnblocked',
  'account_share.updated': 'audit.action.accountShareUpdated',
  'database.backup.prepared': 'audit.action.databaseBackupPrepared',
  'database.backup.safety-downloaded': 'audit.action.databaseBackupSafetyDownloaded',
  'database.restore.completed': 'audit.action.databaseRestoreCompleted',
  'database.restore.queued': 'audit.action.databaseRestoreQueued',
  'database.restore.validated': 'audit.action.databaseRestoreValidated',
  'invite.created': 'audit.action.inviteCreated',
  'invite.redeemed': 'audit.action.inviteRedeemed',
  'invite.revoked': 'audit.action.inviteRevoked',
  'membership.added': 'audit.action.membershipAdded',
  'membership.removed': 'audit.action.membershipRemoved',
  'membership.role.updated': 'audit.action.membershipRoleUpdated',
  'ownership.transferred': 'audit.action.ownershipTransferred',
  'public_share.created': 'audit.action.publicShareCreated',
  'public_share.revoked': 'audit.action.publicShareRevoked',
  'server.llm_credential.removed': 'audit.action.serverLlmCredentialRemoved',
  'server.llm_credential.updated': 'audit.action.serverLlmCredentialUpdated',
  'server.operational_settings.updated': 'audit.action.serverOperationalSettingsUpdated',
  'server.registration.updated': 'audit.action.serverRegistrationUpdated',
  'session.deleted': 'audit.action.sessionDeleted',
  'session.events.pruned': 'audit.action.sessionEventsPruned',
  'session.excel_corrections.apply': 'audit.action.sessionExcelCorrectionsApplied',
  'session.exported': 'audit.action.sessionExported',
  'session.ownership.transferred': 'audit.action.sessionOwnershipTransferred',
  'session.recovered_as_copy': 'audit.action.sessionRecoveredAsCopy',
  'settings.registration.updated': 'audit.action.serverRegistrationUpdated',
  'user.deleted': 'audit.action.userDeleted',
  'user.device_sessions.revoked': 'audit.action.userDeviceSessionsRevoked',
  'user.login_expiration.updated': 'audit.action.userLoginExpirationUpdated',
  'user.password.reset': 'audit.action.userPasswordReset',
  'user.refresh_tokens.revoked': 'audit.action.userRefreshTokensRevoked',
  'user.role.updated': 'audit.action.userRoleUpdated',
};

export function auditActionLabel(code: string): TranslationKey | null {
  return AUDIT_ACTION_LABELS[code] ?? null;
}

export const AUDIT_ACTION_OPTIONS = Object.keys(AUDIT_ACTION_LABELS);
