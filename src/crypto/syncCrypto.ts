import { deriveMasterKey, fromBase64, toBase64 } from './vaultCrypto';

const IV_BYTES = 12;
const VERIFIER_TOKEN = 'cipherbox-v1';

export interface EncryptedBlob {
  iv: string;
  ciphertext: string;
}

export async function encryptSyncObject<T>(obj: T, key: CryptoKey): Promise<EncryptedBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify(obj));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext
  );
  return {
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptSyncObject<T>(
  ivB64: string,
  ciphertextB64: string,
  key: CryptoKey
): Promise<T> {
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(ciphertextB64);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    cipher as BufferSource
  );
  return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
}

export async function createMasterPasswordVerifier(
  vaultId: string,
  key: CryptoKey
): Promise<{ verifierIv: string; verifierCipher: string }> {
  const encrypted = await encryptSyncObject({ check: VERIFIER_TOKEN, vaultId }, key);
  return {
    verifierIv: encrypted.iv,
    verifierCipher: encrypted.ciphertext,
  };
}

export async function verifyKeyAgainstVerifier(
  vaultId: string,
  verifierIv: string,
  verifierCipher: string,
  key: CryptoKey
): Promise<boolean> {
  try {
    const parsed = await decryptSyncObject<{ check?: string; vaultId?: string }>(
      verifierIv,
      verifierCipher,
      key
    );
    return parsed?.check === VERIFIER_TOKEN && parsed?.vaultId === vaultId;
  } catch {
    return false;
  }
}

export async function unlockRemoteMetaWithPassword(
  meta: {
    vaultId: string;
    salt: string;
    iterations: number;
    verifierIv: string;
    verifierCipher: string;
  },
  password: string
): Promise<{ key: CryptoKey; salt: Uint8Array }> {
  const salt = fromBase64(meta.salt);
  const key = await deriveMasterKey(password, salt, meta.iterations);
  const ok = await verifyKeyAgainstVerifier(meta.vaultId, meta.verifierIv, meta.verifierCipher, key);
  if (!ok) {
    throw new Error('Incorrect master password for your synced cloud vault.');
  }
  return { key, salt };
}
