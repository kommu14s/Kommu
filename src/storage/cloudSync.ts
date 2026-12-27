import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  browserPopupRedirectResolver,
  inMemoryPersistence,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase/config';
import {
  createMasterPasswordVerifier,
  encryptSyncObject,
} from '../crypto/syncCrypto';
import { PBKDF2_ITERATIONS, toBase64 } from '../crypto/vaultCrypto';
import type { CredentialEntry, VaultSettings } from '../types/vault';

export interface RemoteVaultMeta {
  ownerId: string;
  vaultId: string;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  verifierIv: string;
  verifierCipher: string;
  settingsIv: string;
  settingsCipher: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface RemoteEncryptedEntry {
  id: string;
  ownerId: string;
  vaultId: string;
  iv: string;
  ciphertext: string;
  deleted: boolean;
  revision: number;
  clientUpdatedAt: string;
  createdAt: unknown;
  updatedAt: unknown;
}

const MAX_CIPHERTEXT_LENGTH = 65536;
const MAX_SETTINGS_CIPHER_LENGTH = 8192;
const MAX_BATCH_OPS = 450;
const ENTRIES_QUERY_LIMIT = 500;

export async function signInWithGoogle(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    return result.user;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (msg.includes('DB_TIMEOUT') || msg.includes('auth/internal-error')) {
      try {
        await setPersistence(auth, inMemoryPersistence);
        const retryResult = await signInWithPopup(
          auth,
          googleProvider,
          browserPopupRedirectResolver
        );
        return retryResult.user;
      } catch {
        throw new Error(
          'Browser storage timed out during Google sign-in. Close duplicate tabs or restart the app and try again.'
        );
      }
    }
    throw err;
  }
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export async function fetchRemoteVaultMeta(uid: string): Promise<RemoteVaultMeta | null> {
  const path = `users/${uid}/vaultMeta/primary`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'vaultMeta', 'primary'));
    if (!snap.exists()) return null;
    return snap.data() as RemoteVaultMeta;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllRemoteEntries(uid: string): Promise<RemoteEncryptedEntry[]> {
  const path = `users/${uid}/entries`;
  try {
    const q = query(
      collection(db, 'users', uid, 'entries'),
      where('ownerId', '==', uid),
      limit(ENTRIES_QUERY_LIMIT)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RemoteEncryptedEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeRemoteEntries(
  uid: string,
  onEntries: (entries: RemoteEncryptedEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/entries`;
  const q = query(
    collection(db, 'users', uid, 'entries'),
    where('ownerId', '==', uid),
    limit(ENTRIES_QUERY_LIMIT)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RemoteEncryptedEntry, 'id'>),
      }));
      onEntries(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

function assertCiphertextSize(ciphertext: string, maxLen: number, label: string): void {
  if (ciphertext.length > maxLen) {
    throw new Error(`${label} is too large to sync (max ${maxLen} characters).`);
  }
}

function sanitizeDocId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!cleaned) {
    throw new Error('Invalid credential identifier for sync.');
  }
  return cleaned;
}

/**
 * Uploads a user's initial vaultMeta/primary and all encrypted entries using batched writes.
 */
export async function uploadInitialVaultAndEntries(params: {
  uid: string;
  vaultId: string;
  key: CryptoKey;
  salt: Uint8Array;
  iterations?: number;
  settings: VaultSettings;
  entries: CredentialEntry[];
}): Promise<{ meta: RemoteVaultMeta; revisions: Map<string, number> }> {
  const { uid, vaultId, key, salt, iterations = PBKDF2_ITERATIONS, settings, entries } = params;
  const metaPath = `users/${uid}/vaultMeta/primary`;
  const verifier = await createMasterPasswordVerifier(vaultId, key);
  const encSettings = await encryptSyncObject(settings, key);
  assertCiphertextSize(encSettings.ciphertext, MAX_SETTINGS_CIPHER_LENGTH, 'Settings payload');

  const metaDoc = {
    ownerId: uid,
    vaultId,
    cipher: 'AES-256-GCM' as const,
    kdf: 'PBKDF2-SHA256' as const,
    iterations,
    salt: toBase64(salt),
    verifierIv: verifier.verifierIv,
    verifierCipher: verifier.verifierCipher,
    settingsIv: encSettings.iv,
    settingsCipher: encSettings.ciphertext,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const revisions = new Map<string, number>();

  try {
    const metaRef = doc(db, 'users', uid, 'vaultMeta', 'primary');
    const existingMetaSnap = await getDoc(metaRef);
    if (existingMetaSnap.exists()) {
      const existingEntries = await fetchAllRemoteEntries(uid);
      for (const item of existingEntries) {
        revisions.set(item.id, item.revision);
      }
      return {
        meta: existingMetaSnap.data() as RemoteVaultMeta,
        revisions,
      };
    }

    const firstBatch = writeBatch(db);
    firstBatch.set(metaRef, metaDoc);

    const firstChunk = entries.slice(0, MAX_BATCH_OPS - 1);
    for (const entry of firstChunk) {
      const docId = sanitizeDocId(entry.id);
      const enc = await encryptSyncObject(entry, key);
      assertCiphertextSize(enc.ciphertext, MAX_CIPHERTEXT_LENGTH, `Entry "${entry.title}"`);
      firstBatch.set(doc(db, 'users', uid, 'entries', docId), {
        ownerId: uid,
        vaultId,
        iv: enc.iv,
        ciphertext: enc.ciphertext,
        deleted: false,
        revision: 1,
        clientUpdatedAt: (entry.updatedAt || new Date().toISOString()).slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      revisions.set(docId, 1);
    }
    await firstBatch.commit();

    // Commit remaining entries in subsequent chunks if > 449 entries
    for (let i = MAX_BATCH_OPS - 1; i < entries.length; i += MAX_BATCH_OPS) {
      const chunk = entries.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const docId = sanitizeDocId(entry.id);
        const enc = await encryptSyncObject(entry, key);
        assertCiphertextSize(enc.ciphertext, MAX_CIPHERTEXT_LENGTH, `Entry "${entry.title}"`);
        batch.set(doc(db, 'users', uid, 'entries', docId), {
          ownerId: uid,
          vaultId,
          iv: enc.iv,
          ciphertext: enc.ciphertext,
          deleted: false,
          revision: 1,
          clientUpdatedAt: (entry.updatedAt || new Date().toISOString()).slice(0, 40),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        revisions.set(docId, 1);
      }
      await batch.commit();
    }

    return {
      meta: metaDoc as unknown as RemoteVaultMeta,
      revisions,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, metaPath);
  }
}

/**
 * Encrypts and pushes a single credential entry (or tombstone deletion) to Firestore.
 */
export async function pushEncryptedEntry(params: {
  uid: string;
  vaultId: string;
  key: CryptoKey;
  entry: CredentialEntry;
  existingRevision: number;
  deleted: boolean;
}): Promise<number> {
  const { uid, vaultId, key, entry, existingRevision, deleted } = params;
  const docId = sanitizeDocId(entry.id);
  const path = `users/${uid}/entries/${docId}`;
  const payloadToEncrypt = deleted
    ? { id: docId, title: '', deleted: true, updatedAt: new Date().toISOString() }
    : entry;

  const enc = await encryptSyncObject(payloadToEncrypt, key);
  assertCiphertextSize(enc.ciphertext, MAX_CIPHERTEXT_LENGTH, 'Credential entry');
  const clientUpdatedAt = (entry.updatedAt || new Date().toISOString()).slice(0, 40);

  const entryRef = doc(db, 'users', uid, 'entries', docId);
  let effectiveRev = existingRevision;

  try {
    if (effectiveRev <= 0) {
      const existingSnap = await getDoc(entryRef);
      if (existingSnap.exists()) {
        const data = existingSnap.data() as Partial<RemoteEncryptedEntry>;
        effectiveRev = typeof data.revision === 'number' && data.revision >= 1 ? data.revision : 1;
      }
    }

    if (effectiveRev <= 0) {
      await setDoc(entryRef, {
        ownerId: uid,
        vaultId,
        iv: enc.iv,
        ciphertext: enc.ciphertext,
        deleted,
        revision: 1,
        clientUpdatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return 1;
    }

    const nextRev = effectiveRev + 1;
    await updateDoc(entryRef, {
      iv: enc.iv,
      ciphertext: enc.ciphertext,
      deleted,
      revision: nextRev,
      clientUpdatedAt,
      updatedAt: serverTimestamp(),
    });
    return nextRev;
  } catch (error) {
    handleFirestoreError(
      error,
      effectiveRev <= 0 ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

/**
 * Updates only the encrypted vault settings on vaultMeta/primary.
 */
export async function pushEncryptedSettings(params: {
  uid: string;
  key: CryptoKey;
  settings: VaultSettings;
}): Promise<void> {
  const { uid, key, settings } = params;
  const path = `users/${uid}/vaultMeta/primary`;
  const enc = await encryptSyncObject(settings, key);
  assertCiphertextSize(enc.ciphertext, MAX_SETTINGS_CIPHER_LENGTH, 'Settings payload');
  try {
    await updateDoc(doc(db, 'users', uid, 'vaultMeta', 'primary'), {
      settingsIv: enc.iv,
      settingsCipher: enc.ciphertext,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Re-encrypts vaultMeta/primary and all live entries atomically when rotating the master password.
 */
export async function rotateRemoteVaultKey(params: {
  uid: string;
  vaultId: string;
  newKey: CryptoKey;
  newSalt: Uint8Array;
  iterations?: number;
  settings: VaultSettings;
  entries: CredentialEntry[];
  knownRevisions: Map<string, number>;
}): Promise<Map<string, number>> {
  const {
    uid,
    vaultId,
    newKey,
    newSalt,
    iterations = PBKDF2_ITERATIONS,
    settings,
    entries,
    knownRevisions,
  } = params;
  const path = `users/${uid}/vaultMeta/primary`;
  const verifier = await createMasterPasswordVerifier(vaultId, newKey);
  const encSettings = await encryptSyncObject(settings, newKey);
  assertCiphertextSize(encSettings.ciphertext, MAX_SETTINGS_CIPHER_LENGTH, 'Settings payload');

  const updatedRevisions = new Map(knownRevisions);

  try {
    const remoteExisting = await fetchAllRemoteEntries(uid);
    for (const rdoc of remoteExisting) {
      const currentKnown = updatedRevisions.get(rdoc.id) ?? 0;
      if (rdoc.revision > currentKnown) {
        updatedRevisions.set(rdoc.id, rdoc.revision);
      }
    }

    const firstBatch = writeBatch(db);
    firstBatch.update(doc(db, 'users', uid, 'vaultMeta', 'primary'), {
      cipher: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations,
      salt: toBase64(newSalt),
      verifierIv: verifier.verifierIv,
      verifierCipher: verifier.verifierCipher,
      settingsIv: encSettings.iv,
      settingsCipher: encSettings.ciphertext,
      updatedAt: serverTimestamp(),
    });

    const firstChunk = entries.slice(0, MAX_BATCH_OPS - 1);
    for (const entry of firstChunk) {
      const docId = sanitizeDocId(entry.id);
      const enc = await encryptSyncObject(entry, newKey);
      assertCiphertextSize(enc.ciphertext, MAX_CIPHERTEXT_LENGTH, `Entry "${entry.title}"`);
      const prevRev = updatedRevisions.get(docId) ?? 0;
      const clientUpdatedAt = (entry.updatedAt || new Date().toISOString()).slice(0, 40);
      if (prevRev <= 0) {
        firstBatch.set(doc(db, 'users', uid, 'entries', docId), {
          ownerId: uid,
          vaultId,
          iv: enc.iv,
          ciphertext: enc.ciphertext,
          deleted: false,
          revision: 1,
          clientUpdatedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        updatedRevisions.set(docId, 1);
      } else {
        const nextRev = prevRev + 1;
        firstBatch.update(doc(db, 'users', uid, 'entries', docId), {
          iv: enc.iv,
          ciphertext: enc.ciphertext,
          deleted: false,
          revision: nextRev,
          clientUpdatedAt,
          updatedAt: serverTimestamp(),
        });
        updatedRevisions.set(docId, nextRev);
      }
    }
    await firstBatch.commit();

    for (let i = MAX_BATCH_OPS - 1; i < entries.length; i += MAX_BATCH_OPS) {
      const chunk = entries.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const docId = sanitizeDocId(entry.id);
        const enc = await encryptSyncObject(entry, newKey);
        assertCiphertextSize(enc.ciphertext, MAX_CIPHERTEXT_LENGTH, `Entry "${entry.title}"`);
        const prevRev = updatedRevisions.get(docId) ?? 0;
        const clientUpdatedAt = (entry.updatedAt || new Date().toISOString()).slice(0, 40);
        if (prevRev <= 0) {
          batch.set(doc(db, 'users', uid, 'entries', docId), {
            ownerId: uid,
            vaultId,
            iv: enc.iv,
            ciphertext: enc.ciphertext,
            deleted: false,
            revision: 1,
            clientUpdatedAt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          updatedRevisions.set(docId, 1);
        } else {
          const nextRev = prevRev + 1;
          batch.update(doc(db, 'users', uid, 'entries', docId), {
            iv: enc.iv,
            ciphertext: enc.ciphertext,
            deleted: false,
            revision: nextRev,
            clientUpdatedAt,
            updatedAt: serverTimestamp(),
          });
          updatedRevisions.set(docId, nextRev);
        }
      }
      await batch.commit();
    }

    return updatedRevisions;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRemoteVault(uid: string): Promise<void> {
  const path = `users/${uid}/vaultMeta/primary`;
  try {
    const entries = await fetchAllRemoteEntries(uid);
    for (let i = 0; i < entries.length; i += MAX_BATCH_OPS) {
      const batch = writeBatch(db);
      for (const entry of entries.slice(i, i + MAX_BATCH_OPS)) {
        batch.delete(doc(db, 'users', uid, 'entries', entry.id));
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'vaultMeta', 'primary'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
