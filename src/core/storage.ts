import type { Account } from './types';

/**
 * Local persistence in IndexedDB. Gacha history never leaves the browser unless the player
 * exports it or backs it up to their own Google Drive.
 */
const DB_NAME = 'pity-counts';
const DB_VERSION = 1;
const ACCOUNTS = 'accounts';

let dbPromise: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ACCOUNTS)) db.createObjectStore(ACCOUNTS, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(ACCOUNTS, mode);
        const req = fn(t.objectStore(ACCOUNTS));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export function listAccounts(): Promise<Account[]> {
  return tx('readonly', (s) => s.getAll() as IDBRequest<Account[]>);
}

export function getAccount(key: string): Promise<Account | undefined> {
  return tx('readonly', (s) => s.get(key) as IDBRequest<Account | undefined>);
}

export async function putAccount(account: Account): Promise<void> {
  await tx('readwrite', (s) => s.put(account));
}

export async function deleteAccount(key: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(key));
}

