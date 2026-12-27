import Database from 'better-sqlite3';
import { AppError } from '../errors/app-error';
import { validatePersonalDictionarySnapshot } from '../personal-dictionary-snapshot/model';
import { getValidatedPersonalSnapshot } from '../session-catalog/account-session-catalog';
import { listSharedSessions } from './catalog';
import { AccountShareGrantRow } from './model';
import { promotedPersonalSessionIds } from './promotion';
import { expireShareGrants } from './service';

export interface SharedDictionaryItem {
  dictType: 'device' | 'antenna' | 'callsign' | 'qth';
  raw: string;
  pinyin: string | null;
  abbreviation: string | null;
}

export interface SharedCallsignHistoryItem {
  candidateId: string;
  callsign: string;
  device: string;
  antenna: string;
  qth: string;
  power: string;
  height: string;
}

interface HistoryCandidate extends SharedCallsignHistoryItem {
  time: string;
  rank: number;
}

function readableGrant(
  db: Database.Database,
  grantId: string,
  actorUserId: string,
): AccountShareGrantRow & { grantor_username: string } {
  expireShareGrants(db);
  const grant = db.prepare(`
    SELECT g.*, u.username AS grantor_username
    FROM account_share_grants g
    JOIN users u ON u.id = g.grantor_user_id
    WHERE g.id = ? AND g.grantee_user_id = ? AND g.status = 'accepted'
      AND g.share_dictionary = 1
      AND u.disabled_at IS NULL AND u.deleted_at IS NULL
  `).get(grantId, actorUserId) as (AccountShareGrantRow & { grantor_username: string }) | undefined;
  if (!grant) throw new AppError(404, 'NOT_FOUND', 'Shared dictionary was not found');
  return grant;
}

export function readSharedDictionary(
  db: Database.Database,
  input: { grantId: string; actorUserId: string },
) {
  const grant = readableGrant(db, input.grantId, input.actorUserId);
  const row = db.prepare(`
    SELECT revision, snapshot_json FROM personal_dictionary_snapshots WHERE user_id = ?
  `).get(grant.grantor_user_id) as { revision: number; snapshot_json: string } | undefined;
  if (!row) {
    return {
      grantId: grant.id,
      grantorUsername: grant.grantor_username,
      exists: false,
      revision: 0,
      items: [] as SharedDictionaryItem[],
    };
  }
  const validated = validatePersonalDictionarySnapshot(JSON.parse(row.snapshot_json));
  return {
    grantId: grant.id,
    grantorUsername: grant.grantor_username,
    exists: true,
    revision: Number(row.revision),
    items: validated.snapshot.items
      .filter((item) => item.origin === 'user' && item.state === 'active')
      .map((item) => ({
        dictType: item.dictType,
        raw: item.raw,
        pinyin: item.pinyin,
        abbreviation: item.abbreviation,
      })),
  };
}

function normalizeCallsign(value: unknown): string {
  if (typeof value !== 'string') {
    throw new AppError(422, 'VALIDATION_FAILED', 'callsign is invalid', { field: 'callsign' });
  }
  const callsign = value.trim().toUpperCase();
  if (callsign.length < 2 || callsign.length > 32) {
    throw new AppError(422, 'VALIDATION_FAILED', 'callsign is invalid', { field: 'callsign' });
  }
  return callsign;
}

function text(value: string | null | undefined): string {
  return value ?? '';
}

export function listSharedCallsignHistory(
  db: Database.Database,
  input: { grantId: string; actorUserId: string; callsign: unknown },
) {
  const callsign = normalizeCallsign(input.callsign);
  const grant = readableGrant(db, input.grantId, input.actorUserId);
  const sessions = listSharedSessions(db, input.actorUserId).items
    .filter((item) => item.grantId === grant.id);
  const promoted = promotedPersonalSessionIds(db, grant.grantor_user_id);
  const snapshot = getValidatedPersonalSnapshot(db, grant.grantor_user_id);
  const collaborationLogs = db.prepare(`
    SELECT sync_id, callsign, time, device, antenna, qth, power, height
    FROM logs
    WHERE session_id = ? AND deleted_at IS NULL
  `);
  const chosen = new Map<string, HistoryCandidate>();
  const add = (candidate: HistoryCandidate) => {
    const previous = chosen.get(candidate.candidateId);
    if (!previous || candidate.rank > previous.rank) chosen.set(candidate.candidateId, candidate);
  };
  for (const session of sessions) {
    if (session.source === 'personal') {
      if (promoted.has(session.sessionId) || !snapshot) continue;
      for (const log of snapshot.logs) {
        if (log.session_id !== session.sessionId || log.deleted_at) continue;
        if (log.callsign.trim().toUpperCase() !== callsign) continue;
        add({
          candidateId: log.sync_id,
          callsign,
          device: text(log.device),
          antenna: text(log.antenna),
          qth: text(log.qth),
          power: text(log.power),
          height: text(log.height),
          time: log.time,
          rank: 1,
        });
      }
      continue;
    }
    const rows = collaborationLogs.all(session.sessionId) as Array<{
      sync_id: string;
      callsign: string;
      time: string;
      device: string | null;
      antenna: string | null;
      qth: string | null;
      power: string | null;
      height: string | null;
    }>;
    for (const log of rows) {
      if (log.callsign.trim().toUpperCase() !== callsign) continue;
      add({
        candidateId: log.sync_id,
        callsign,
        device: text(log.device),
        antenna: text(log.antenna),
        qth: text(log.qth),
        power: text(log.power),
        height: text(log.height),
        time: log.time,
        rank: 2,
      });
    }
  }
  const items = [...chosen.values()]
    .sort((left, right) => right.time.localeCompare(left.time) || right.candidateId.localeCompare(left.candidateId))
    .slice(0, 10)
    .map(({ time: _time, rank: _rank, ...item }) => item);
  return {
    grantId: grant.id,
    grantorUsername: grant.grantor_username,
    callsign,
    items,
  };
}
