import type { FarmPlayer } from './farmStorage';
import type { Account } from './types';

/**
 * Compares this device's history with the Google Drive backup so the UI can say which side is
 * newer / larger, and flag the dangerous case: the *newest* copy holding noticeably *less* —
 * typically a backup made from an empty or freshly-cleared browser.
 */
export interface Snapshot {
  /** Epoch ms of the last change (local) or of the backup (cloud). 0 = nothing yet. */
  updatedAt: number;
  /** Size of the backup JSON in bytes (local: what a backup would upload now). */
  bytes: number;
  /** Total pulls across all accounts; null when unknown (old encrypted backup). */
  records: number | null;
  accounts: number | null;
}

export type Side = 'local' | 'cloud';

export interface Comparison {
  local: Snapshot;
  cloud?: Snapshot;
  newer: Side | 'same' | null;
  larger: Side | 'same' | null;
  /** Same records and (almost) the same size: nothing to do, whatever the timestamps say. */
  inSync: boolean;
  /** Newest side looks truncated. */
  anomaly?: { side: Side; missingRecords: number | null; sizeRatio: number };
}

/** Newer copy under half the size of the older one counts as "suspiciously small". */
export const SHRINK_RATIO = 0.5;
/** Timestamps within this window are treated as the same moment. */
const SAME_TIME_MS = 60_000;

export function localSnapshot(accounts: Account[], serialised: string, farm: FarmPlayer[] = []): Snapshot {
  return {
    updatedAt: Math.max(
      accounts.reduce((max, a) => Math.max(max, a.updatedAt), 0),
      farm.reduce((max, p) => Math.max(max, p.updatedAt ?? 0), 0),
    ),
    bytes: new TextEncoder().encode(serialised).length,
    records: accounts.reduce((sum, a) => sum + a.records.length, 0) + farm.reduce((sum, p) => sum + p.records.length, 0),
    accounts: accounts.length + farm.length,
  };
}

export function compareSnapshots(local: Snapshot, cloud: Snapshot | undefined): Comparison {
  if (!cloud) return { local, newer: null, larger: null, inSync: false };
  const dt = local.updatedAt - cloud.updatedAt;
  const newer: Comparison['newer'] = Math.abs(dt) <= SAME_TIME_MS ? 'same' : dt > 0 ? 'local' : 'cloud';
  const larger: Comparison['larger'] = local.bytes === cloud.bytes ? 'same' : local.bytes > cloud.bytes ? 'local' : 'cloud';
  const inSync =
    local.records !== null &&
    local.records === cloud.records &&
    Math.abs(local.bytes - cloud.bytes) <= Math.max(local.bytes, cloud.bytes) * 0.02;
  const result: Comparison = { local, cloud, newer, larger, inSync };
  if (newer === 'same' || inSync) return result;

  const recent = newer === 'local' ? local : cloud;
  const old = newer === 'local' ? cloud : local;
  if (old.bytes === 0 || (old.records ?? 0) === 0) return result;
  const sizeRatio = recent.bytes / old.bytes;
  const missing = recent.records !== null && old.records !== null ? old.records - recent.records : null;
  if ((missing !== null && missing > 0) || sizeRatio < SHRINK_RATIO) {
    result.anomaly = { side: newer, missingRecords: missing !== null && missing > 0 ? missing : null, sizeRatio };
  }
  return result;
}
