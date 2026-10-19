import { config } from '../config';
import { decryptJson, type EncryptedEnvelope } from './crypto';
import type { Snapshot } from './sync';
import type { FarmPlayer } from './farmStorage';
import type { Account } from './types';
import { APP_VERSION } from './uigf';

/**
 * Google Drive backup, entirely client-side (Google Identity Services token model): one click,
 * sign in with Google, done. Uses the `drive.appdata` scope — the app can only see its own
 * hidden folder in the player's Drive, not their other files — and our servers never receive
 * the token or the data. Backups are plain JSON; early versions wrapped them in a
 * passphrase-encrypted envelope, which restore still accepts.
 */
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'pity-counts-backup.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export interface BackupPayload {
  app: 'pity-counts';
  version: string;
  createdAt: number;
  accounts: Account[];
  /** Dreamsworld 農場 players (absent in backups made before it existed). */
  farm?: FarmPlayer[];
}

/** Pulls and accounts in a backup, HoYoverse accounts and farm players together. */
export function backupCounts(accounts: Account[], farm: FarmPlayer[] = []): { records: number; accounts: number } {
  return {
    records: accounts.reduce((n, a) => n + a.records.length, 0) + farm.reduce((n, p) => n + p.records.length, 0),
    accounts: accounts.length + farm.length,
  };
}

export interface BackupInfo {
  id: string;
  modifiedTime: string;
  size?: string;
  /** Written on upload so the cloud side can be compared without downloading the file. */
  appProperties?: { records?: string; accounts?: string; createdAt?: string };
}

const FILE_FIELDS = 'id,modifiedTime,size,appProperties';

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (resp: { access_token?: string; error?: string; expires_in?: number }) => void;
    error_callback?: (err: { type: string; message?: string }) => void;
  }): TokenClient;
  revoke(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } };
  }
}

export function googleClientId(): string | undefined {
  return config.googleClientId || undefined;
}

let gisPromise: Promise<GoogleOAuth2> | undefined;

function loadGis(): Promise<GoogleOAuth2> {
  gisPromise ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve(window.google.accounts.oauth2);
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => (window.google ? resolve(window.google.accounts.oauth2) : reject(new Error('gis-unavailable')));
    s.onerror = () => {
      gisPromise = undefined;
      reject(new Error('gis-unavailable'));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

let cachedToken: { value: string; expiresAt: number } | undefined;

/**
 * Remembered on this device so the UI can show "connected" (and the disconnect button) only
 * after the player has actually authorized Google. The access token itself is never stored.
 */
export interface DriveStatus {
  connected: boolean;
  /** RFC 3339 modifiedTime of the last backup made from this device. */
  lastBackup?: string;
}

const STATUS_KEY = 'pc.drive';

export function driveStatus(): DriveStatus {
  try {
    return { connected: false, ...(JSON.parse(localStorage.getItem(STATUS_KEY) ?? '{}') as Partial<DriveStatus>) };
  } catch {
    return { connected: false };
  }
}

function saveStatus(patch: Partial<DriveStatus> | null): void {
  try {
    if (patch === null) localStorage.removeItem(STATUS_KEY);
    else localStorage.setItem(STATUS_KEY, JSON.stringify({ ...driveStatus(), ...patch }));
  } catch {
    // Storage unavailable: the status just won't persist across reloads.
  }
}

// --- Server-side connection ---------------------------------------------------------------
// When the Worker has GOOGLE_CLIENT_SECRET, connecting goes through /api/google/login once; the
// Worker keeps the (encrypted) refresh token in an HttpOnly cookie and hands out short-lived
// access tokens on request, so later visits need no sign-in at all. Without the secret, the
// browser-only Google Identity Services popup below is used instead.

export interface ServerStatus {
  enabled: boolean;
  connected: boolean;
}

export class NotConnectedError extends Error {
  constructor() {
    super('google-not-connected');
    this.name = 'NotConnectedError';
  }
}

let serverStatusPromise: Promise<ServerStatus> | undefined;

export function serverStatus(refresh = false): Promise<ServerStatus> {
  if (refresh || !serverStatusPromise) {
    serverStatusPromise = fetch('/api/google/status', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<ServerStatus>) : { enabled: false, connected: false }))
      .catch(() => ({ enabled: false, connected: false }));
  }
  return serverStatusPromise;
}

/** Has this device connected Google Drive (server cookie, or the popup flow's local flag)? */
export async function isConnected(): Promise<boolean> {
  const s = await serverStatus();
  return s.enabled ? s.connected : driveStatus().connected;
}

/** Can we get an access token right now without showing anything to the user? */
export async function canConnectSilently(): Promise<boolean> {
  if (hasValidToken()) return true;
  const s = await serverStatus();
  return s.enabled && s.connected;
}

/** Full-page trip to Google's consent screen; comes back to returnPath (optionally resuming an action). */
export function connectWithGoogle(next?: 'backup' | 'restore', returnPath = '/settings'): void {
  const back = `${returnPath}${next ? `?drive=${next}` : ''}`;
  location.assign(`/api/google/login?return=${encodeURIComponent(back)}`);
}

async function serverAccessToken(): Promise<string> {
  const res = await fetch('/api/google/token', { method: 'POST' });
  if (res.status === 401) {
    serverStatusPromise = Promise.resolve({ enabled: true, connected: false });
    throw new NotConnectedError();
  }
  if (!res.ok) throw new Error(`google-token-${res.status}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  saveStatus({ connected: true });
  return body.access_token;
}

export async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const server = await serverStatus();
  if (server.enabled) {
    if (!server.connected) throw new NotConnectedError();
    return serverAccessToken();
  }
  const clientId = googleClientId();
  if (!clientId) throw new Error('google-not-configured');
  const oauth2 = await loadGis();
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (resp) => {
        if (!resp.access_token) return reject(new Error(resp.error ?? 'oauth-failed'));
        cachedToken = { value: resp.access_token, expiresAt: Date.now() + (resp.expires_in ?? 3600) * 1000 };
        saveStatus({ connected: true });
        resolve(resp.access_token);
      },
      error_callback: (err) => reject(new Error(err.type || 'oauth-failed')),
    });
    client.requestAccessToken();
  });
}

/** True while an access token from this visit is still usable (no popup needed). */
export function hasValidToken(): boolean {
  return !!cachedToken && cachedToken.expiresAt > Date.now() + 60_000;
}

/** Forget the connection on this device and revoke Google's authorization. */
export async function signOut(): Promise<void> {
  saveStatus(null);
  const token = cachedToken?.value;
  cachedToken = undefined;
  const server = await serverStatus();
  if (server.enabled) {
    await fetch('/api/google/disconnect', { method: 'POST' }).catch(() => undefined);
    serverStatusPromise = Promise.resolve({ enabled: true, connected: false });
    return;
  }
  if (!token) return;
  const oauth2 = await loadGis().catch(() => undefined);
  oauth2?.revoke(token);
}

async function driveFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401) cachedToken = undefined;
  if (!res.ok) throw new Error(`drive-http-${res.status}`);
  return res;
}

export async function findBackup(token: string): Promise<BackupInfo | undefined> {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const res = await driveFetch(
    token,
    `${API}/files?spaces=appDataFolder&q=${q}&fields=files(${FILE_FIELDS})&orderBy=modifiedTime desc`,
  );
  const body = (await res.json()) as { files: BackupInfo[] };
  return body.files[0];
}

/** Strip anything that shouldn't be persisted outside this device (the AuthKey link). */
function sanitise(accounts: Account[]): Account[] {
  return accounts.map(({ savedUrl: _drop, ...rest }) => rest);
}

/** Exactly what a backup uploads (also used to measure the local side's size). */
export function backupJson(accounts: Account[], farm: FarmPlayer[] = [], createdAt = Date.now()): string {
  const payload: BackupPayload = { app: 'pity-counts', version: APP_VERSION, createdAt, accounts: sanitise(accounts), farm };
  return JSON.stringify(payload);
}

export async function uploadBackup(accounts: Account[], farm: FarmPlayer[] = []): Promise<BackupInfo> {
  const token = await getAccessToken();
  const createdAt = Date.now();
  const body = backupJson(accounts, farm, createdAt);
  const existing = await findBackup(token);
  const counts = backupCounts(accounts, farm);
  const appProperties = {
    records: String(counts.records),
    accounts: String(counts.accounts),
    createdAt: String(createdAt),
  };
  // Multipart (metadata + content) for both create and update, so appProperties stay current.
  const metadata = existing
    ? { appProperties }
    : { name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json', appProperties };
  const boundary = `pc-${crypto.randomUUID()}`;
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const url = existing
    ? `${UPLOAD}/files/${existing.id}?uploadType=multipart&fields=${FILE_FIELDS}`
    : `${UPLOAD}/files?uploadType=multipart&fields=${FILE_FIELDS}`;
  const res = await driveFetch(token, url, {
    method: existing ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  });
  return recordBackup((await res.json()) as BackupInfo);
}

/** Fired after every successful upload so comparison views can refresh. */
export const DRIVE_CHANGED = 'pc:drive-changed';

function recordBackup(info: BackupInfo): BackupInfo {
  saveStatus({ connected: true, lastBackup: info.modifiedTime });
  window.dispatchEvent(new Event(DRIVE_CHANGED));
  return info;
}

function isEnvelope(value: unknown): value is EncryptedEnvelope {
  return !!value && typeof value === 'object' && (value as EncryptedEnvelope).alg === 'AES-GCM';
}

/**
 * @param askLegacyPassphrase only called for a backup made by an early version that was
 *   passphrase-encrypted; return null to cancel (rejects with an AbortError).
 */
export async function downloadBackup(
  askLegacyPassphrase: () => string | null,
): Promise<BackupPayload | undefined> {
  const token = await getAccessToken();
  const info = await findBackup(token);
  if (!info) return undefined;
  const res = await driveFetch(token, `${API}/files/${info.id}?alt=media`);
  let payload = (await res.json()) as BackupPayload | EncryptedEnvelope;
  if (isEnvelope(payload)) {
    const passphrase = askLegacyPassphrase();
    if (passphrase === null) throw new DOMException('cancelled', 'AbortError');
    payload = await decryptJson<BackupPayload>(payload, passphrase);
  }
  if (payload.app !== 'pity-counts' || !Array.isArray(payload.accounts)) throw new Error('backup-invalid');
  return payload;
}

/** Describe the cloud backup for comparison; undefined when there is none yet. */
export async function cloudSnapshot(): Promise<Snapshot | undefined> {
  const token = await getAccessToken();
  const info = await findBackup(token);
  if (!info) return undefined;
  const props = info.appProperties ?? {};
  let records: number | null = props.records !== undefined ? Number(props.records) : null;
  let accounts: number | null = props.accounts !== undefined ? Number(props.accounts) : null;
  if (records === null) {
    // Backups made before appProperties existed: read the file to count.
    const body = (await (await driveFetch(token, `${API}/files/${info.id}?alt=media`)).json()) as unknown;
    if (!isEnvelope(body) && Array.isArray((body as BackupPayload).accounts)) {
      const counts = backupCounts((body as BackupPayload).accounts, (body as BackupPayload).farm);
      records = counts.records;
      accounts = counts.accounts;
    }
  }
  return { updatedAt: Date.parse(info.modifiedTime), bytes: Number(info.size ?? 0), records, accounts };
}
