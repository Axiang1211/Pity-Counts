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

  it('flags a newer cloud backup that lost records', () => {
    const c = compareSnapshots(snap(5 * H, 200_000, 1500), snap(10 * H, 190_000, 1490));
    expect(c.newer).toBe('cloud');
    expect(c.anomaly).toMatchObject({ side: 'cloud', missingRecords: 10 });
  });

  it('flags a newer copy under half the size even when the count is unknown', () => {
    const c = compareSnapshots(snap(10 * H, 40_000, null), snap(5 * H, 200_000, 1500));
    expect(c.anomaly).toMatchObject({ side: 'local', missingRecords: null });
    expect(c.anomaly!.sizeRatio).toBeCloseTo(0.2);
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
