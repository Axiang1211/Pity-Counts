/**
 * Client-side encryption for cloud backups. The passphrase never leaves the browser, so the
 * file in Google Drive is unreadable to Google, to us, and to anyone who gets the file alone.
 *
 * Envelope (JSON): { v: 1, alg: "AES-GCM", kdf: "PBKDF2-SHA256", iter, salt, iv, data } (base64).
 */
export interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  data: string;
}

const ITERATIONS = 310_000;

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson(value: unknown, passphrase: string): Promise<EncryptedEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value)));
  return {
    v: 1,
    alg: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: ITERATIONS,
    salt: toB64(salt),
    iv: toB64(iv),
    data: toB64(new Uint8Array(data)),
  };
}

export class DecryptError extends Error {
  constructor() {
    super('decrypt-failed');
    this.name = 'DecryptError';
  }
}

export async function decryptJson<T>(env: EncryptedEnvelope, passphrase: string): Promise<T> {
  if (env.v !== 1 || env.alg !== 'AES-GCM') throw new DecryptError();
  try {
    const key = await deriveKey(passphrase, fromB64(env.salt), env.iter);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(env.iv) }, key, fromB64(env.data));
    return JSON.parse(dec.decode(plain)) as T;
  } catch {
    // Wrong passphrase and tampered data look identical under AES-GCM.
    throw new DecryptError();
  }
}
