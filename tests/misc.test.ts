import { describe, expect, it } from 'vitest';
import { decryptJson, DecryptError, encryptJson } from '../src/core/crypto';
import { guessTimezone, normaliseGachaType, normaliseRank } from '../src/core/games';
import { maskUid } from '../src/core/share';
import { isAuthKeyExpired, staleness } from '../src/core/staleness';
import type { Account } from '../src/core/types';

const DAY = 24 * 3600 * 1000;

describe('crypto', () => {
  it('round-trips and rejects a wrong passphrase', async () => {
    const env = await encryptJson({ hello: '世界' }, 'correct horse');
    expect(env.data).not.toContain('hello');
    await expect(decryptJson(env, 'correct horse')).resolves.toEqual({ hello: '世界' });
    await expect(decryptJson(env, 'wrong horse')).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('staleness', () => {
  const acc = (last: number) => ({ lastFetchedAt: last }) as Account;
  it('warns after 30 days and alarms after 150', () => {
    const now = Date.parse('2026-10-13T00:00:00Z');
    expect(staleness(undefined, now).level).toBe('never');
    expect(staleness(acc(now - 3 * DAY), now).level).toBe('fresh');
    expect(staleness(acc(now - 40 * DAY), now)).toMatchObject({ level: 'warn', days: 40, daysUntilLoss: 140 });
    expect(staleness(acc(now - 170 * DAY), now).level).toBe('danger');
    expect(isAuthKeyExpired(now - 25 * 3600 * 1000, now)).toBe(true);
    expect(isAuthKeyExpired(now - 3600 * 1000, now)).toBe(false);
  });
});

describe('game helpers', () => {
  it('normalises ZZZ ranks and channel ids', () => {
    expect(normaliseRank('nap', '4')).toBe(5);
    expect(normaliseRank('hk4e', '4')).toBe(4);
    expect(normaliseGachaType('nap', '2001')).toBe('2');
    expect(normaliseGachaType('nap', '102')).toBe('102');
    expect(normaliseGachaType('hk4e', '400')).toBe('400');
  });
  it('guesses server timezones', () => {
    expect(guessTimezone('hk4e', '612345678')).toBe(-5);
    expect(guessTimezone('hkrpg', '712345678')).toBe(1);
    expect(guessTimezone('hk4e', '812345678')).toBe(8);
  });
  it('masks UIDs for screenshots', () => {
    expect(maskUid('812345678')).toBe('81****678');
  });
});
