import { GOOGLE_CLIENT_ID } from './site';

/**
 * Server side of the Google Drive connection.
 *
 * The long-lived refresh token is never written to a database or log: it is encrypted with a
 * key derived from GOOGLE_CLIENT_SECRET (AES-256-GCM) and handed back to the browser in an
 * HttpOnly, Secure cookie scoped to /api/google. Only this server can decrypt and use it.
 */
export const TOKEN_COOKIE = 'pc_google';
export const STATE_COOKIE = 'pc_google_state';
/** Browsers cap cookie lifetime at 400 days. */
export const TOKEN_MAX_AGE = 400 * 24 * 3600;
const COOKIE_PATH = '/api/google';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function cookieKey(secret: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('pity-counts'), info: enc.encode('google-refresh-token-cookie') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealToken(secret: string, refreshToken: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cookieKey(secret), enc.encode(refreshToken));
  return `${b64url(iv)}.${b64url(new Uint8Array(data))}`;
}

export async function openToken(secret: string, sealed: string): Promise<string | undefined> {
  const [iv, data] = sealed.split('.');
  if (!iv || !data) return undefined;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await cookieKey(secret), fromB64url(data));
    return dec.decode(plain);
  } catch {
    return undefined;
  }
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return undefined;
}

export function setCookie(name: string, value: string, maxAge: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=${COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearCookie(name: string): string {
  return setCookie(name, '', 0);
}

export function redirectUri(request: Request): string {
  return `${new URL(request.url).origin}/api/google/callback`;
}

/** Only same-site relative paths, so the login flow can't be turned into an open redirect. */
export function safeReturn(path: string | null | undefined): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return '/settings';
  return path;
}

export interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
}

async function postForm(url: string, body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  try {
    return (await res.json()) as TokenResponse;
  } catch {
    return { error: `http-${res.status}` };
  }
}

export function exchangeCode(secret: string, code: string, redirect: string): Promise<TokenResponse> {
  return postForm(TOKEN_URL, {
    code,
    client_id: GOOGLE_CLIENT_ID,
    client_secret: secret,
    redirect_uri: redirect,
    grant_type: 'authorization_code',
  });
}

export function refreshAccess(secret: string, refreshToken: string): Promise<TokenResponse> {
  return postForm(TOKEN_URL, {
    refresh_token: refreshToken,
    client_id: GOOGLE_CLIENT_ID,
    client_secret: secret,
    grant_type: 'refresh_token',
  });
}

export async function revoke(token: string): Promise<void> {
  await postForm(REVOKE_URL, { token }).catch(() => undefined);
}
