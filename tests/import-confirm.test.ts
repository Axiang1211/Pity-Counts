import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAccounts, putAccount } from '../src/core/storage';
import type { Account } from '../src/core/types';
import { applyImport, getState, init, resolveImport } from '../src/state/store';
import { rec } from './helpers';

vi.mock('../src/core/drive', () => ({
  downloadBackup: vi.fn(), uploadBackup: vi.fn(), isConnected: vi.fn(async () => false),
  NotConnectedError: class extends Error {},
}));
vi.mock('../src/core/storage', () => ({ listAccounts: vi.fn(), putAccount: vi.fn(), deleteAccount: vi.fn() }));
vi.mock('../src/core/farmStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/core/farmStorage')>()),
  listFarmPlayers: vi.fn(async () => []), saveFarmPlayer: vi.fn(), deleteFarmPlayer: vi.fn(),
}));
vi.mock('../src/core/metadata', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/core/metadata')>();
  return { ...actual, loadMetadata: vi.fn(async () => new actual.MetadataIndex('hk4e')) };
});

const old = rec({ gachaType: '301', time: '2026-01-01 10:00:00' });
const local: Account = { key: 'hk4e:800000001', game: 'hk4e', uid: '800000001', timezone: 8, lang: 'zh-tw', records: [old], createdAt: 1, updatedAt: 2 };
const imported = (records = [old, rec({ gachaType: '301', rank: 5 }), rec({ gachaType: '302' })]) => [
  { game: 'hk4e' as const, uid: '800000001', timezone: 8, lang: 'zh-tw', records },
];

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(listAccounts).mockResolvedValue(structuredClone([local]));
  await init();
});

const pending = async () => {
  await vi.waitFor(() => expect(getState().pendingImport).toBeDefined());
  return getState().pendingImport!;
};

describe('import confirmation', () => {
  it('previews only the new records and saves nothing until confirmed', async () => {
    const run = applyImport(imported());
    const p = await pending();
    expect(p.accounts).toHaveLength(1);
    expect(p.accounts[0]!.isNew).toBe(false);
    expect(p.accounts[0]!.records.map((r) => r.gachaType)).toEqual(['301', '302']);
    expect(putAccount).not.toHaveBeenCalled();
    resolveImport(p.id, true);
    expect(await run).toEqual({ accounts: 1, added: 2 });
    expect(putAccount).toHaveBeenCalledTimes(1);
    expect(getState().pendingImport).toBeUndefined();
  });

  it('keeps the stored records untouched when cancelled', async () => {
    const run = applyImport(imported());
    resolveImport((await pending()).id, false);
    expect(await run).toEqual({ accounts: 0, added: 0, cancelled: true });
    expect(putAccount).not.toHaveBeenCalled();
    expect(getState().accounts[0]!.records).toHaveLength(1);
  });

  it('skips the preview when nothing is new', async () => {
    expect(await applyImport(imported([old]))).toEqual({ accounts: 1, added: 0 });
    expect(getState().pendingImport).toBeUndefined();
  });
});
