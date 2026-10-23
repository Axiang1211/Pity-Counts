import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBackup, isConnected, uploadBackup } from '../src/core/drive';
import { listFarmPlayers, saveFarmPlayer, type FarmPlayer } from '../src/core/farmStorage';
import { listAccounts, putAccount } from '../src/core/storage';
import type { Account } from '../src/core/types';
import { applyFullBackup, autoBackupAfterImport, backupToDrive, getState, init, removeAccount, removeFarmEverywhere } from '../src/state/store';
import { rec } from './helpers';

vi.mock('../src/core/drive', () => ({
  downloadBackup: vi.fn(), uploadBackup: vi.fn(), isConnected: vi.fn(),
  NotConnectedError: class extends Error {},
}));
vi.mock('../src/core/storage', () => ({
  listAccounts: vi.fn(), putAccount: vi.fn(), deleteAccount: vi.fn(),
}));
vi.mock('../src/core/farmStorage', async importOriginal => ({
  ...await importOriginal<typeof import('../src/core/farmStorage')>(),
  listFarmPlayers: vi.fn(), saveFarmPlayer: vi.fn(), deleteFarmPlayer: vi.fn(),
}));
vi.mock('../src/core/metadata', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/core/metadata')>();
  return { ...actual, loadMetadata: vi.fn(async () => new actual.MetadataIndex('hk4e')) };
});

const local: Account = {
  key: 'hk4e:800000001', game: 'hk4e', uid: '800000001', timezone: 8, lang: 'zh-tw',
  records: [rec({ gachaType: '301' })], createdAt: 1, updatedAt: 2,
};
const farm: FarmPlayer = { id: '123', records: [], fetchedAt: 2, updatedAt: 2 };
const cloud = {
  app: 'pity-counts' as const, version: '0.1.0', createdAt: 3,
  accounts: [{ ...local, records: [...local.records, rec({ gachaType: '301' })], updatedAt: 3 }],
  farm: [{ id: '456', records: [], fetchedAt: 3 }],
};
const uploaded = { id: 'backup', modifiedTime: '2026-10-23T00:00:00Z' };

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(listAccounts).mockResolvedValue(structuredClone([local]));
  vi.mocked(listFarmPlayers).mockResolvedValue(structuredClone([farm]));
  vi.mocked(downloadBackup).mockResolvedValue(structuredClone(cloud));
  vi.mocked(uploadBackup).mockResolvedValue(uploaded);
  vi.mocked(isConnected).mockResolvedValue(true);
  await init();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('cloud backup direction', () => {
  it('uploads only local content even when the cloud contains newer, additional records', async () => {
    expect(await backupToDrive()).toEqual(uploaded);
    expect(uploadBackup).toHaveBeenCalledExactlyOnceWith([local], [farm]);
    expect(downloadBackup).not.toHaveBeenCalled();
    expect(getState().accounts).toEqual([local]);
    expect(getState().farm).toEqual([farm]);
    expect(putAccount).not.toHaveBeenCalled();
    expect(saveFarmPlayer).not.toHaveBeenCalled();
  });

  it('does not bring a locally deleted account back during backup', async () => {
    await removeAccount(local.key);
    await backupToDrive();
    expect(uploadBackup).toHaveBeenCalledExactlyOnceWith([], [farm]);
    expect(getState().accounts).toEqual([]);
    expect(downloadBackup).not.toHaveBeenCalled();
  });

  it('backs up an empty local state as empty instead of restoring cloud records', async () => {
    vi.mocked(listAccounts).mockResolvedValue([]);
    vi.mocked(listFarmPlayers).mockResolvedValue([]);
    await init();
    await backupToDrive();
    expect(uploadBackup).toHaveBeenCalledExactlyOnceWith([], []);
    expect(downloadBackup).not.toHaveBeenCalled();
  });

  it('uses the same local-to-cloud direction for automatic backup', async () => {
    expect(await autoBackupAfterImport()).toBe(true);
    expect(uploadBackup).toHaveBeenCalledExactlyOnceWith([local], [farm]);
    expect(downloadBackup).not.toHaveBeenCalled();
    expect(getState().accounts).toEqual([local]);
  });

  it('skips automatic backup when disconnected', async () => {
    vi.mocked(isConnected).mockResolvedValue(false);
    expect(await autoBackupAfterImport()).toBe(false);
    expect(uploadBackup).not.toHaveBeenCalled();
    expect(downloadBackup).not.toHaveBeenCalled();
  });

  it('leaves local data intact when upload fails', async () => {
    vi.mocked(uploadBackup).mockRejectedValueOnce(new Error('offline'));
    await expect(backupToDrive()).rejects.toThrow('offline');
    expect(downloadBackup).not.toHaveBeenCalled();
    expect(getState().accounts).toEqual([local]);
    expect(getState().farm).toEqual([farm]);
    expect(putAccount).not.toHaveBeenCalled();
    expect(saveFarmPlayer).not.toHaveBeenCalled();
  });

  it('keeps farm deletion out of the uploaded snapshot', async () => {
    await removeFarmEverywhere(farm.id);
    expect(uploadBackup).toHaveBeenCalledExactlyOnceWith([local], []);
    expect(getState().farm).toEqual([]);
    expect(downloadBackup).not.toHaveBeenCalled();
  });

  it('still merges cloud records when explicitly restoring a backup', async () => {
    expect(await applyFullBackup(structuredClone(cloud))).toBe(1);
    expect(getState().accounts[0]!.records).toEqual(cloud.accounts[0]!.records);
    expect(getState().farm.map(p => p.id)).toEqual(['123', '456']);
    expect(uploadBackup).not.toHaveBeenCalled();
  });
});
