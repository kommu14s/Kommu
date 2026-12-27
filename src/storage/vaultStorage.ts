import type { BiometricRecord, LocalBackupSnapshot, VaultEnvelope } from '../types/vault';

const DB_NAME = 'cipherbox_vault_db';
const DB_VERSION = 1;
const STORE_VAULT = 'vault';
const STORE_BACKUPS = 'backups';
const STORE_META = 'meta';

const PRIMARY_VAULT_KEY = 'primary_envelope';
const BIOMETRIC_RECORD_KEY = 'biometric_record';
const PENDING_SYNC_KEY = 'pending_sync_ops';
const MAX_AUTO_SNAPSHOTS = 12;

export interface PendingSyncOp {
  entryId: string;
  deleted: boolean;
  updatedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        db.createObjectStore(STORE_VAULT);
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Unable to open local vault database.'));
    };
  });
  return dbPromise;
}

function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      })
  );
}

function idbPut<T>(storeName: string, value: T, key?: IDBValidKey): Promise<void> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = key !== undefined ? store.put(value, key) : store.put(value);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      })
  );
}

function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      })
  );
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as T[]) ?? []);
        req.onerror = () => reject(req.error);
      })
  );
}

export async function loadVaultEnvelope(): Promise<VaultEnvelope | null> {
  const envelope = await idbGet<VaultEnvelope>(STORE_VAULT, PRIMARY_VAULT_KEY);
  return envelope ?? null;
}

export async function saveVaultEnvelope(envelope: VaultEnvelope): Promise<void> {
  await idbPut(STORE_VAULT, envelope, PRIMARY_VAULT_KEY);
}

export async function loadBiometricRecord(): Promise<BiometricRecord | null> {
  const rec = await idbGet<BiometricRecord>(STORE_META, BIOMETRIC_RECORD_KEY);
  return rec ?? null;
}

export async function saveBiometricRecord(record: BiometricRecord): Promise<void> {
  await idbPut(STORE_META, record, BIOMETRIC_RECORD_KEY);
}

export async function clearBiometricRecord(): Promise<void> {
  await idbDelete(STORE_META, BIOMETRIC_RECORD_KEY);
}

export async function loadPendingSyncQueue(): Promise<PendingSyncOp[]> {
  const queue = await idbGet<PendingSyncOp[]>(STORE_META, PENDING_SYNC_KEY);
  return Array.isArray(queue) ? queue : [];
}

export async function savePendingSyncQueue(queue: PendingSyncOp[]): Promise<void> {
  await idbPut(STORE_META, queue, PENDING_SYNC_KEY);
}

export async function clearPendingSyncQueue(): Promise<void> {
  await idbDelete(STORE_META, PENDING_SYNC_KEY);
}

export async function listBackupSnapshots(): Promise<LocalBackupSnapshot[]> {
  const all = await idbGetAll<LocalBackupSnapshot>(STORE_BACKUPS);
  return all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function saveBackupSnapshot(snapshot: LocalBackupSnapshot): Promise<void> {
  await idbPut(STORE_BACKUPS, snapshot);

  // Prune older automatic snapshots while keeping all manual backups
  const all = await listBackupSnapshots();
  const autoSnapshots = all.filter((s) => s.reason !== 'manual');
  if (autoSnapshots.length > MAX_AUTO_SNAPSHOTS) {
    const toDelete = autoSnapshots.slice(MAX_AUTO_SNAPSHOTS);
    for (const old of toDelete) {
      await idbDelete(STORE_BACKUPS, old.id);
    }
  }
}

export async function deleteBackupSnapshot(id: string): Promise<void> {
  await idbDelete(STORE_BACKUPS, id);
}

export async function wipeAllLocalVaultData(): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_VAULT, STORE_BACKUPS, STORE_META], 'readwrite');
    tx.objectStore(STORE_VAULT).clear();
    tx.objectStore(STORE_BACKUPS).clear();
    tx.objectStore(STORE_META).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getStorageEstimate(): Promise<{ usageBytes: number; quotaBytes: number } | null> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage ?? 0,
        quotaBytes: est.quota ?? 0,
      };
    } catch {
      return null;
    }
  }
  return null;
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}
