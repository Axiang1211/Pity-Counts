import { mergeFarm, type FarmRecord } from './farm';

/**
 * Farm records saved in this browser (a separate IndexedDB database from the HoYoverse
 * accounts), keyed by Discord user id so two players sharing a computer never see each other's.
 * Keeping them lets the page show history older than the API's 90-day window, and still work
 * while the farm is down.
 */
export interface FarmPlayer {
  id: string;
  records: FarmRecord[];
  /** When our server last fetched from the farm (ms). */
  fetchedAt: number | null;
  /** When this device last gained records (ms) — compared with the Google Drive backup. */
  updatedAt?: number;
}

/** Merge a backed-up copy into a local one (records by id, newest timestamps win). */
export function mergeFarmPlayer(local: FarmPlayer | undefined, incoming: FarmPlayer): { player: FarmPlayer; added: number } {
  if (!local) return { player: incoming, added: incoming.records.length };
  const records = mergeFarm(local.records, incoming.records);
  const added = records.length - local.records.length;
  return {
    player: {
      id: local.id,
      records,
      fetchedAt: Math.max(local.fetchedAt ?? 0, incoming.fetchedAt ?? 0) || null,
      updatedAt: added ? Date.now() : local.updatedAt,
    },
    added,
  };
}

const DB_NAME = 'pity-counts-farm';
const STORE = 'players';
let dbPromise: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export function loadFarmPlayer(id: string): Promise<FarmPlayer | undefined> {
  return tx('readonly', (s) => s.get(id) as IDBRequest<FarmPlayer | undefined>);
}

export async function saveFarmPlayer(p: FarmPlayer): Promise<void> {
  await tx('readwrite', (s) => s.put(p));
}

export async function deleteFarmPlayer(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export function listFarmPlayers(): Promise<FarmPlayer[]> {
  return tx('readonly', (s) => s.getAll() as IDBRequest<FarmPlayer[]>);
}
