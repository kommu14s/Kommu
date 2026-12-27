import type { VaultEnvelope, VaultPayload } from '../types/vault';

export const PBKDF2_ITERATIONS = 600000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isWebCryptoAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.crypto !== 'undefined' &&
    typeof window.crypto.subtle !== 'undefined'
  );
}

/**
 * Derive an extractable AES-256-GCM key from master password + salt using PBKDF2-SHA256.
 * Key is kept extractable ONLY in memory so it can optionally be wrapped under biometric unlock.
 */
export async function deriveMasterKey(
  password: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    true,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt VaultPayload using an already-derived AES-256-GCM key.
 * Always generates a fresh 12-byte random IV for every save.
 */
export async function encryptVaultWithKey(
  payload: VaultPayload,
  key: CryptoKey,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<VaultEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const enc = new TextEncoder();
  const plaintext = enc.encode(JSON.stringify(payload));

  const ciphertextBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
    },
    key,
    plaintext
  );

  return {
    format: 'cipherbox-vault',
    version: 1,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertextBuf)),
    updatedAt: payload.updatedAt,
  };
}

/**
 * Encrypt VaultPayload with a password (creates a fresh salt and derives key).
 */
export async function encryptVaultWithPassword(
  payload: VaultPayload,
  password: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<{ envelope: VaultEnvelope; key: CryptoKey; salt: Uint8Array }> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const key = await deriveMasterKey(password, salt, iterations);
  const envelope = await encryptVaultWithKey(payload, key, salt, iterations);
  return { envelope, key, salt };
}

/**
 * Decrypt VaultEnvelope using an already-derived AES-256-GCM key.
 */
export async function decryptVaultWithKey(
  envelope: VaultEnvelope,
  key: CryptoKey
): Promise<VaultPayload> {
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);

  const decryptedBuf = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
    },
    key,
    ciphertext as BufferSource
  );

  const dec = new TextDecoder();
  const parsed = JSON.parse(dec.decode(decryptedBuf)) as VaultPayload;
  if (!parsed || !Array.isArray(parsed.entries)) {
    throw new Error('Decrypted vault payload has an invalid structure.');
  }
  return parsed;
}

/**
 * Decrypt VaultEnvelope using a master password. Throws on wrong password or corrupted data.
 */
export async function decryptVaultWithPassword(
  envelope: VaultEnvelope,
  password: string
): Promise<{ payload: VaultPayload; key: CryptoKey; salt: Uint8Array }> {
  if (!isValidVaultEnvelope(envelope)) {
    throw new Error('This file is not a valid CipherBox encrypted vault.');
  }
  const salt = fromBase64(envelope.salt);
  const key = await deriveMasterKey(password, salt, envelope.iterations);
  const payload = await decryptVaultWithKey(envelope, key);
  return { payload, key, salt };
}

export function isValidVaultEnvelope(data: unknown): data is VaultEnvelope {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    obj.format === 'cipherbox-vault' &&
    obj.version === 1 &&
    obj.cipher === 'AES-256-GCM' &&
    obj.kdf === 'PBKDF2-SHA256' &&
    typeof obj.iterations === 'number' &&
    obj.iterations >= 100000 &&
    typeof obj.salt === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.ciphertext === 'string'
  );
}

/**
 * Export a CryptoKey's raw bytes, encrypt it with a wrapping key, and return base64 iv + ciphertext.
 */
export async function wrapVaultKey(
  vaultKey: CryptoKey,
  wrappingKey: CryptoKey
): Promise<{ iv: string; cipher: string }> {
  const rawVaultKey = await crypto.subtle.exportKey('raw', vaultKey);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    wrappingKey,
    rawVaultKey
  );
  return {
    iv: toBase64(iv),
    cipher: toBase64(new Uint8Array(cipherBuf)),
  };
}

/**
 * Unwrap (decrypt) the stored Vault CryptoKey using the biometric wrapping key.
 */
export async function unwrapVaultKey(
  wrappedIvB64: string,
  wrappedCipherB64: string,
  wrappingKey: CryptoKey
): Promise<CryptoKey> {
  const iv = fromBase64(wrappedIvB64);
  const cipher = fromBase64(wrappedCipherB64);
  const rawVaultKey = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    wrappingKey,
    cipher as BufferSource
  );
  return crypto.subtle.importKey(
    'raw',
    rawVaultKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export async function deriveKeyFromPrfOutput(prfBytes: ArrayBuffer): Promise<CryptoKey> {
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    prfBytes,
    'HKDF',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('cipherbox-biometric-wrap-v1'),
      info: new TextEncoder().encode('vault-key-wrapping'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Compute a short SHA-256 fingerprint of the current encrypted vault for integrity checks.
 */
export async function computeEnvelopeFingerprint(envelope: VaultEnvelope): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(`${envelope.salt}:${envelope.iv}:${envelope.ciphertext}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 16).toUpperCase().match(/.{1,4}/g)?.join(' ') ?? hex.slice(0, 16).toUpperCase();
}
