import { decryptJson, encryptJson, type EncryptedEnvelope } from './crypto';
import type { Account } from './types';
import { APP_VERSION } from './uigf';

/**
 * Google Drive backup, entirely client-side (Google Identity Services token model).
 * Uses the `drive.appdata` scope: the app can only see its own hidden folder in the player's
 * Drive — not their other files — and our servers never receive the token or the data.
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
}

export interface BackupInfo {
  id: string;
  modifiedTime: string;
  size?: string;
}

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
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || undefined;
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

export async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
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
        resolve(resp.access_token);
      },
      error_callback: (err) => reject(new Error(err.type || 'oauth-failed')),
    });
    client.requestAccessToken();
  });
}

export async function signOut(): Promise<void> {
  if (!cachedToken) return;
  const token = cachedToken.value;
  cachedToken = undefined;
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
    `${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime,size)&orderBy=modifiedTime desc`,
  );
  const body = (await res.json()) as { files: BackupInfo[] };
  return body.files[0];
}

/** Strip anything that shouldn't be persisted outside this device (the AuthKey link). */
function sanitise(accounts: Account[]): Account[] {
  return accounts.map(({ savedUrl: _drop, ...rest }) => rest);
}

export async function uploadBackup(accounts: Account[], passphrase: string): Promise<BackupInfo> {
  const token = await getAccessToken();
  const payload: BackupPayload = { app: 'pity-counts', version: APP_VERSION, createdAt: Date.now(), accounts: sanitise(accounts) };
  const envelope = await encryptJson(payload, passphrase);
  const body = JSON.stringify(envelope);
  const existing = await findBackup(token);
  if (existing) {
    const res = await driveFetch(token, `${UPLOAD}/files/${existing.id}?uploadType=media&fields=id,modifiedTime,size`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    return (await res.json()) as BackupInfo;
  }
  const boundary = `pc-${crypto.randomUUID()}`;
  const metadata = { name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const res = await driveFetch(token, `${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime,size`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  });
  return (await res.json()) as BackupInfo;
}

export async function downloadBackup(passphrase: string): Promise<BackupPayload | undefined> {
  const token = await getAccessToken();
  const info = await findBackup(token);
  if (!info) return undefined;
  const res = await driveFetch(token, `${API}/files/${info.id}?alt=media`);
  const envelope = (await res.json()) as EncryptedEnvelope;
  const payload = await decryptJson<BackupPayload>(envelope, passphrase);
  if (payload.app !== 'pity-counts' || !Array.isArray(payload.accounts)) throw new Error('backup-invalid');
  return payload;
}
