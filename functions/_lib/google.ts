import { cookie, readCookie, safeReturn as safeReturnTo, seal, unseal } from './seal';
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

// Existing cookies were sealed with this purpose string; keep it so they stay valid.
const PURPOSE = 'google-refresh-token-cookie';

export { readCookie };

export function sealToken(secret: string, refreshToken: string): Promise<string> {
  return seal(secret, PURPOSE, refreshToken);
}

export function openToken(secret: string, sealed: string): Promise<string | undefined> {
  return unseal(secret, PURPOSE, sealed);
}

export function setCookie(name: string, value: string, maxAge: number): string {
  return cookie(name, value, COOKIE_PATH, maxAge);
}

export function clearCookie(name: string): string {
  return setCookie(name, '', 0);
}

export function redirectUri(request: Request): string {
  return `${new URL(request.url).origin}/api/google/callback`;
}

export function safeReturn(path: string | null | undefined): string {
  return safeReturnTo(path, '/settings');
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
