import { describe, expect, it } from 'vitest';
import { compareSnapshots, type Snapshot } from '../src/core/sync';

const H = 3600_000;
const snap = (updatedAt: number, bytes: number, records: number | null, accounts: number | null = 1): Snapshot => ({ updatedAt, bytes, records, accounts });

describe('compareSnapshots', () => {
  it('reports newer / larger and stays quiet when the newest side has more', () => {
    const c = compareSnapshots(snap(10 * H, 200_000, 1500), snap(5 * H, 150_000, 1200));
    expect(c).toMatchObject({ newer: 'local', larger: 'local', inSync: false });
    expect(c.anomaly).toBeUndefined();
  });

  it('does not ask for a size check for a small difference in records or size', () => {
    const c = compareSnapshots(snap(5 * H, 200_000, 1500), snap(10 * H, 190_000, 1490));
    expect(c.newer).toBe('cloud');
    expect(c.anomaly).toBeUndefined();
  });

  it('does not flag a smaller local copy, even when it is newer', () => {
    const c = compareSnapshots(snap(10 * H, 40_000, null), snap(5 * H, 200_000, 1500));
    expect(c.anomaly).toBeUndefined();
  });

  it.each([5 * H, 10 * H, 15 * H])('flags a cloud copy under half the local size at timestamp %s', cloudTime => {
    const c = compareSnapshots(snap(10 * H, 200_000, 1500), snap(cloudTime, 40_000, 300));
    expect(c.anomaly).toEqual({ side: 'cloud', missingRecords: 1200, sizeRatio: 0.2 });
  });

  it.each([100_000, 100_001, 200_000, 300_000])('does not flag cloud size %s at or above the 50%% boundary', bytes => {
    expect(compareSnapshots(snap(5 * H, 200_000, 1500), snap(10 * H, bytes, 500)).anomaly).toBeUndefined();
  });

  it('flags just below 50% even if record counts match or are unknown', () => {
    for (const count of [1500, null]) {
      expect(compareSnapshots(snap(5 * H, 200_000, 1500), snap(5 * H, 99_999, count)).anomaly)
        .toEqual({ side: 'cloud', missingRecords: null, sizeRatio: 0.499995 });
    }
  });

  it('handles empty cloud content without relying on the record count', () => {
    expect(compareSnapshots(snap(5 * H, 200_000, 1500), snap(0, 80, 0, 0)).anomaly)
      .toMatchObject({ side: 'cloud', missingRecords: 1500 });
  });

  it('does not flag invalid sizes or divide by zero', () => {
    for (const [localBytes, cloudBytes] of [[0, 0], [0, 100], [NaN, 100], [100, NaN], [Infinity, 100], [100, -1]]) {
      expect(compareSnapshots(snap(0, localBytes!, null), snap(H, cloudBytes!, null)).anomaly).toBeUndefined();
    }
  });

  it('treats identical content as in sync whatever the timestamps', () => {
    const c = compareSnapshots(snap(5 * H, 200_000, 1500), snap(9 * H, 200_010, 1500));
    expect(c).toMatchObject({ inSync: true, newer: 'cloud' });
    expect(c.anomaly).toBeUndefined();
  });

  it('handles an empty side and a missing backup', () => {
    expect(compareSnapshots(snap(0, 80, 0, 0), snap(5 * H, 200_000, 1500)).anomaly).toBeUndefined();
    expect(compareSnapshots(snap(5 * H, 200_000, 1500), undefined)).toMatchObject({ newer: null, larger: null });
  });
});
