import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Shield,
  KeyRound,
  Archive,
  Settings,
  Plus,
  Search,
  Lock,
  Star,
  ChevronRight,
  AlertTriangle,
  History,
  HelpCircle,
  X,
  RefreshCw,
  CloudOff,
} from 'lucide-react';
import {
  CREDENTIAL_CATEGORIES,
  DEFAULT_VAULT_SETTINGS,
  type AppView,
  type BiometricRecord,
  type CredentialEntry,
  type LocalBackupSnapshot,
  type VaultEnvelope,
  type VaultFilter,
  type VaultPayload,
  type VaultSettings,
} from './types/vault';
import {
  decryptVaultWithKey,
  decryptVaultWithPassword,
  encryptVaultWithKey,
  encryptVaultWithPassword,
  fromBase64,
  generateId,
  isWebCryptoAvailable,
  PBKDF2_ITERATIONS,
} from './crypto/vaultCrypto';
import {
  decryptSyncObject,
  unlockRemoteMetaWithPassword,
  verifyKeyAgainstVerifier,
} from './crypto/syncCrypto';
import {
  checkBiometricAvailability,
  enableBiometricUnlock,
  unlockWithBiometrics,
  type BiometricAvailability,
} from './crypto/biometrics';
import {
  clearBiometricRecord,
  clearPendingSyncQueue,
  deleteBackupSnapshot,
  listBackupSnapshots,
  loadBiometricRecord,
  loadPendingSyncQueue,
  loadVaultEnvelope,
  saveBackupSnapshot,
  saveBiometricRecord,
  savePendingSyncQueue,
  saveVaultEnvelope,
  wipeAllLocalVaultData,
  type PendingSyncOp,
} from './storage/vaultStorage';
import {
  deleteRemoteVault,
  fetchAllRemoteEntries,
  fetchRemoteVaultMeta,
  pushEncryptedEntry,
  pushEncryptedSettings,
  rotateRemoteVaultKey,
  signInWithGoogle,
  signOutGoogle,
  subscribeRemoteEntries,
  uploadInitialVaultAndEntries,
  type RemoteEncryptedEntry,
  type RemoteVaultMeta,
} from './storage/cloudSync';
import { auth, formatFirestoreSyncError } from './firebase/config';
import { evaluatePasswordStrength } from './utils/passwordGenerator';
import { exportEncryptedBackupFile } from './utils/exportImport';
import { BrandLogo, BrandMark, BrandShieldIcon } from './components/BrandMark';
import { LockScreen } from './components/LockScreen';
import { OfflineBanner } from './components/OfflineBanner';
import { UpdatePromptBanner } from './components/UpdatePromptBanner';
import { CredentialDetailPane } from './components/CredentialDetailPane';
import { CredentialEditorModal } from './components/CredentialEditorModal';
import { PasswordGeneratorView } from './components/PasswordGeneratorView';
import { BackupExportView } from './components/BackupExportView';
import { SettingsView, type SyncStatusKind } from './components/SettingsView';
import { EmergencyPrintSheet } from './components/EmergencyPrintSheet';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTheme } from './hooks/useTheme';
import { useAppUpdater } from './hooks/useAppUpdater';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

export default function App() {
  const isOnline = useOnlineStatus();
  const { theme, setTheme } = useTheme();
  const updater = useAppUpdater();

  const [initializing, setInitializing] = useState(true);
  const [cryptoError, setCryptoError] = useState<string | null>(null);

  const [envelope, setEnvelope] = useState<VaultEnvelope | null>(null);
  const [biometricRecord, setBiometricRecord] = useState<BiometricRecord | null>(null);
  const [biometricAvailability, setBiometricAvailability] = useState<BiometricAvailability>({
    supported: false,
    label: 'Device Biometrics',
  });
  const [snapshots, setSnapshots] = useState<LocalBackupSnapshot[]>([]);

  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [remoteMeta, setRemoteMeta] = useState<RemoteVaultMeta | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatusKind>('disconnected');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncReady, setSyncReady] = useState(false);
  const [pendingOps, setPendingOps] = useState<PendingSyncOp[]>([]);

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [vaultSalt, setVaultSalt] = useState<Uint8Array | null>(null);
  const [vaultPayload, setVaultPayload] = useState<VaultPayload | null>(null);

  const [activeView, setActiveView] = useState<AppView>('vault');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<VaultFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CredentialEntry | null>(null);
  const [printModeActive, setPrintModeActive] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const clipboardTimerRef = useRef<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const toastIdRef = useRef(0);
  const knownRevisionsRef = useRef<Map<string, number>>(new Map());
  const pendingOpsRef = useRef<PendingSyncOp[]>([]);
  const vaultPayloadRef = useRef<VaultPayload | null>(null);
  const vaultKeyRef = useRef<CryptoKey | null>(null);
  const vaultSaltRef = useRef<Uint8Array | null>(null);
  const envelopeRef = useRef<VaultEnvelope | null>(null);
  const remoteMetaRef = useRef<RemoteVaultMeta | null>(null);

  useEffect(() => {
    pendingOpsRef.current = pendingOps;
  }, [pendingOps]);
  useEffect(() => {
    vaultPayloadRef.current = vaultPayload;
  }, [vaultPayload]);
  useEffect(() => {
    vaultKeyRef.current = vaultKey;
  }, [vaultKey]);
  useEffect(() => {
    vaultSaltRef.current = vaultSalt;
  }, [vaultSalt]);
  useEffect(() => {
    envelopeRef.current = envelope;
  }, [envelope]);
  useEffect(() => {
    remoteMetaRef.current = remoteMeta;
  }, [remoteMeta]);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = ++toastIdRef.current;
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      if (!isWebCryptoAvailable()) {
        setCryptoError(
          'Your browser does not expose the Web Crypto API (HTTPS or localhost is required for AES-256-GCM encryption).'
        );
        setInitializing(false);
        return;
      }
      try {
        const [loadedEnv, loadedBio, bioAvail, loadedSnaps, loadedQueue] = await Promise.all([
          loadVaultEnvelope(),
          loadBiometricRecord(),
          checkBiometricAvailability(),
          listBackupSnapshots(),
          loadPendingSyncQueue(),
        ]);
        if (cancelled) return;
        setEnvelope(loadedEnv);
        setBiometricRecord(loadedBio);
        setBiometricAvailability(bioAvail);
        setSnapshots(loadedSnaps);
        setPendingOps(loadedQueue);
      } catch (err) {
        if (cancelled) return;
        setCryptoError(
          err instanceof Error ? err.message : 'Unable to initialize local encrypted storage.'
        );
      } finally {
        if (!cancelled) setInitializing(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setRemoteMeta(null);
        setSyncReady(false);
        setSyncStatus('disconnected');
        setSyncError(null);
        knownRevisionsRef.current.clear();
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !authUser) return;
    if (!isOnline) {
      setSyncStatus('offline');
      return;
    }
    let cancelled = false;
    async function loadMeta() {
      try {
        const meta = await fetchRemoteVaultMeta(authUser!.uid);
        if (cancelled) return;
        setRemoteMeta(meta);
      } catch (err) {
        if (cancelled) return;
        setSyncStatus('error');
        setSyncError(formatFirestoreSyncError(err, 'Unable to reach cloud sync right now.'));
      }
    }
    void loadMeta();
    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, isOnline]);

  const lockVault = useCallback(() => {
    setIsUnlocked(false);
    setVaultKey(null);
    setVaultSalt(null);
    setVaultPayload(null);
    setSelectedId(null);
    setMobileDetailOpen(false);
    setEditorOpen(false);
    setEditingEntry(null);
    setSearchQuery('');
    setPrintModeActive(false);
    setSyncReady(false);
  }, []);

  useEffect(() => {
    if (!isUnlocked || !vaultPayload) return;
    const autoLockMins = vaultPayload.settings.autoLockMinutes;
    if (!autoLockMins || autoLockMins <= 0) return;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const interval = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs >= autoLockMins * 60 * 1000) {
        lockVault();
        notify('Vault auto-locked due to inactivity.');
      }
    }, 15000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      window.clearInterval(interval);
    };
  }, [isUnlocked, vaultPayload, lockVault, notify]);

  const handleCopySecret = useCallback(
    async (value: string, label: string) => {
      try {
        await navigator.clipboard.writeText(value);
        const clearSecs = vaultPayload?.settings.clipboardClearSeconds ?? 30;
        if (clipboardTimerRef.current) {
          window.clearTimeout(clipboardTimerRef.current);
        }
        if (clearSecs > 0) {
          notify(`${label} copied · clears in ${clearSecs}s`);
          clipboardTimerRef.current = window.setTimeout(() => {
            navigator.clipboard.writeText('').catch(() => {
              /* Browser may disallow background clipboard write */
            });
          }, clearSecs * 1000);
        } else {
          notify(`${label} copied to clipboard`);
        }
      } catch {
        notify(`Could not access clipboard for ${label}`, 'error');
      }
    },
    [vaultPayload?.settings.clipboardClearSeconds, notify]
  );

  const persistSnapshot = useCallback(
    async (env: VaultEnvelope, label: string, reason: LocalBackupSnapshot['reason']) => {
      const serialized = JSON.stringify(env);
      const snap: LocalBackupSnapshot = {
        id: generateId(),
        label,
        createdAt: new Date().toISOString(),
        reason,
        envelope: env,
        sizeBytes: new Blob([serialized]).size,
      };
      await saveBackupSnapshot(snap);
      const refreshed = await listBackupSnapshots();
      setSnapshots(refreshed);
    },
    []
  );

  const commitPayload = useCallback(
    async (nextPayload: VaultPayload, overrideKey?: CryptoKey, overrideSalt?: Uint8Array) => {
      const activeKey = overrideKey ?? vaultKeyRef.current;
      const activeSalt = overrideSalt ?? vaultSaltRef.current;
      if (!activeKey || !activeSalt) {
        throw new Error('Vault is locked.');
      }
      const dated: VaultPayload = {
        ...nextPayload,
        updatedAt: new Date().toISOString(),
      };
      const nextEnv = await encryptVaultWithKey(
        dated,
        activeKey,
        activeSalt,
        envelopeRef.current?.iterations ?? PBKDF2_ITERATIONS
      );
      await saveVaultEnvelope(nextEnv);
      setEnvelope(nextEnv);
      setVaultPayload(dated);
      return nextEnv;
    },
    []
  );

  const enqueuePendingOp = useCallback(async (op: PendingSyncOp) => {
    const filtered = pendingOpsRef.current.filter((p) => p.entryId !== op.entryId);
    const next = [...filtered, op];
    pendingOpsRef.current = next;
    setPendingOps(next);
    await savePendingSyncQueue(next);
  }, []);

  const dequeuePendingOp = useCallback(async (entryId: string) => {
    const next = pendingOpsRef.current.filter((p) => p.entryId !== entryId);
    pendingOpsRef.current = next;
    setPendingOps(next);
    await savePendingSyncQueue(next);
  }, []);

  const initializeCloudSync = useCallback(async () => {
    const user = authUser;
    const key = vaultKeyRef.current;
    const salt = vaultSaltRef.current;
    const payload = vaultPayloadRef.current;
    if (!user || !key || !salt || !payload) return;
    if (!isOnline) {
      setSyncStatus('offline');
      return;
    }

    setSyncStatus('syncing');
    setSyncError(null);

    try {
      const meta = await fetchRemoteVaultMeta(user.uid);
      setRemoteMeta(meta);

      if (!meta) {
        const uploaded = await uploadInitialVaultAndEntries({
          uid: user.uid,
          vaultId: payload.vaultId,
          key,
          salt,
          iterations: envelopeRef.current?.iterations ?? PBKDF2_ITERATIONS,
          settings: payload.settings,
          entries: payload.entries,
        });
        setRemoteMeta(uploaded.meta);
        if (uploaded.meta.vaultId !== payload.vaultId) {
          const matchesExisting = await verifyKeyAgainstVerifier(
            uploaded.meta.vaultId,
            uploaded.meta.verifierIv,
            uploaded.meta.verifierCipher,
            key
          );
          if (!matchesExisting) {
            setSyncReady(false);
            setSyncStatus('mismatch');
            return;
          }
        }
        knownRevisionsRef.current = uploaded.revisions;
        await clearPendingSyncQueue();
        pendingOpsRef.current = [];
        setPendingOps([]);
        setSyncReady(true);
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
        return;
      }

      const keyMatches = await verifyKeyAgainstVerifier(
        meta.vaultId,
        meta.verifierIv,
        meta.verifierCipher,
        key
      );

      if (!keyMatches) {
        setSyncReady(false);
        setSyncStatus('mismatch');
        return;
      }

      const remoteDocs = await fetchAllRemoteEntries(user.uid);
      const revMap = new Map<string, number>();
      const localMap = new Map(payload.entries.map((e) => [e.id, e]));
      const pendingIds = new Set(pendingOpsRef.current.map((p) => p.entryId));
      const deletedIds = new Set<string>();

      for (const rdoc of remoteDocs) {
        revMap.set(rdoc.id, rdoc.revision);
        if (pendingIds.has(rdoc.id)) continue;
        if (rdoc.deleted) {
          deletedIds.add(rdoc.id);
          localMap.delete(rdoc.id);
          continue;
        }
        try {
          const decrypted = await decryptSyncObject<CredentialEntry>(
            rdoc.iv,
            rdoc.ciphertext,
            key
          );
          const localExisting = localMap.get(decrypted.id);
          if (!localExisting || decrypted.updatedAt >= localExisting.updatedAt) {
            localMap.set(decrypted.id, decrypted);
          }
        } catch {
          // Skip unreadable entry
        }
      }

      knownRevisionsRef.current = revMap;

      const remoteIds = new Set(remoteDocs.map((d) => d.id));
      for (const op of [...pendingOpsRef.current]) {
        const entry = localMap.get(op.entryId) ?? {
          id: op.entryId,
          title: '',
          category: 'Logins' as const,
          username: '',
          password: '',
          favorite: false,
          oldPasswords: [],
          securityQuestions: [],
          createdAt: op.updatedAt,
          updatedAt: op.updatedAt,
          passwordChangedAt: op.updatedAt,
        };
        const rev = revMap.get(op.entryId) ?? 0;
        const nextRev = await pushEncryptedEntry({
          uid: user.uid,
          vaultId: meta.vaultId,
          key,
          entry,
          existingRevision: rev,
          deleted: op.deleted,
        });
        revMap.set(op.entryId, nextRev);
        await dequeuePendingOp(op.entryId);
      }

      for (const [id, entry] of localMap.entries()) {
        if (!remoteIds.has(id) && !deletedIds.has(id)) {
          const nextRev = await pushEncryptedEntry({
            uid: user.uid,
            vaultId: meta.vaultId,
            key,
            entry,
            existingRevision: 0,
            deleted: false,
          });
          revMap.set(id, nextRev);
        }
      }

      knownRevisionsRef.current = revMap;

      let mergedSettings = payload.settings;
      try {
        const remoteSettings = await decryptSyncObject<VaultSettings>(
          meta.settingsIv,
          meta.settingsCipher,
          key
        );
        mergedSettings = { ...payload.settings, ...remoteSettings };
      } catch {
        // Keep local settings
      }

      const mergedEntries = Array.from(localMap.values()).sort((a, b) =>
        a.updatedAt < b.updatedAt ? 1 : -1
      );
      await commitPayload({
        ...payload,
        vaultId: meta.vaultId,
        entries: mergedEntries,
        settings: mergedSettings,
      });

      setSyncReady(true);
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setSyncReady(false);
      setSyncStatus('error');
      setSyncError(formatFirestoreSyncError(err, 'Unable to synchronize vault.'));
    }
  }, [authUser, isOnline, commitPayload, dequeuePendingOp]);

  useEffect(() => {
    if (!authReady || !authUser || !isUnlocked || !vaultKey) return;
    if (!isOnline) {
      setSyncStatus('offline');
      return;
    }
    void initializeCloudSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, authUser?.uid, isUnlocked, isOnline]);

  useEffect(() => {
    if (!authReady || !authUser || !isUnlocked || !syncReady || !isOnline || !vaultKey) return;
    const uid = authUser.uid;
    const unsub = subscribeRemoteEntries(
      uid,
      (remoteDocs: RemoteEncryptedEntry[]) => {
        void (async () => {
          const activeKey = vaultKeyRef.current;
          const activePayload = vaultPayloadRef.current;
          if (!activeKey || !activePayload) return;

          const pendingIds = new Set(pendingOpsRef.current.map((p) => p.entryId));
          const localMap = new Map(activePayload.entries.map((e) => [e.id, e]));
          let changed = false;

          for (const rdoc of remoteDocs) {
            const knownRev = knownRevisionsRef.current.get(rdoc.id) ?? 0;
            if (rdoc.revision <= knownRev && localMap.has(rdoc.id) === !rdoc.deleted) {
              continue;
            }
            if (pendingIds.has(rdoc.id)) continue;
            knownRevisionsRef.current.set(rdoc.id, rdoc.revision);

            if (rdoc.deleted) {
              if (localMap.delete(rdoc.id)) changed = true;
              continue;
            }

            try {
              const decrypted = await decryptSyncObject<CredentialEntry>(
                rdoc.iv,
                rdoc.ciphertext,
                activeKey
              );
              const existing = localMap.get(decrypted.id);
              if (
                !existing ||
                existing.updatedAt !== decrypted.updatedAt ||
                rdoc.revision > knownRev
              ) {
                localMap.set(decrypted.id, decrypted);
                changed = true;
              }
            } catch {
              // Skip unreadable doc
            }
          }

          if (changed) {
            const nextEntries = Array.from(localMap.values()).sort((a, b) =>
              a.updatedAt < b.updatedAt ? 1 : -1
            );
            await commitPayload({
              ...activePayload,
              entries: nextEntries,
            });
            setLastSyncedAt(new Date().toISOString());
            setSyncStatus('synced');
          }
        })();
      },
      (err) => {
        setSyncStatus('error');
        setSyncError(formatFirestoreSyncError(err, 'Unable to synchronize vault.'));
      }
    );
    return unsub;
  }, [authReady, authUser, isUnlocked, syncReady, isOnline, vaultKey, commitPayload]);

  const handleCreateVault = async (password: string, enableBio: boolean) => {
    const now = new Date().toISOString();
    const initialPayload: VaultPayload = {
      vaultId: generateId(),
      entries: [],
      settings: {
        ...DEFAULT_VAULT_SETTINGS,
        biometricsEnabled: false,
      },
      createdAt: now,
      updatedAt: now,
    };

    const { envelope: newEnv, key, salt } = await encryptVaultWithPassword(
      initialPayload,
      password
    );
    await saveVaultEnvelope(newEnv);
    setEnvelope(newEnv);
    setVaultKey(key);
    setVaultSalt(salt);
    setVaultPayload(initialPayload);
    setIsUnlocked(true);
    lastActivityRef.current = Date.now();

    if (enableBio) {
      try {
        const bioRec = await enableBiometricUnlock(key, initialPayload.vaultId);
        await saveBiometricRecord(bioRec);
        setBiometricRecord(bioRec);
        notify('Vault created with biometric unlock ready.');
      } catch {
        notify('Vault created. You can enable biometrics anytime in Settings.');
      }
    } else {
      notify('Encrypted vault created locally on this device.');
    }
  };

  const handleUnlockWithPassword = async (password: string) => {
    if (!envelope) throw new Error('No vault found.');
    const { payload, key, salt } = await decryptVaultWithPassword(envelope, password);
    setVaultKey(key);
    setVaultSalt(salt);
    setVaultPayload(payload);
    setIsUnlocked(true);
    lastActivityRef.current = Date.now();
    if (payload.entries.length > 0) {
      setSelectedId(payload.entries[0].id);
    }
  };

  const handleUnlockCloudVault = async (password: string) => {
    if (!authUser || !remoteMeta) {
      throw new Error('No synced cloud vault found for this account.');
    }
    setSyncBusy(true);
    try {
      const { key, salt } = await unlockRemoteMetaWithPassword(remoteMeta, password);
      const remoteDocs = await fetchAllRemoteEntries(authUser.uid);
      const decryptedEntries: CredentialEntry[] = [];
      const revMap = new Map<string, number>();

      for (const rdoc of remoteDocs) {
        revMap.set(rdoc.id, rdoc.revision);
        if (rdoc.deleted) continue;
        const entry = await decryptSyncObject<CredentialEntry>(
          rdoc.iv,
          rdoc.ciphertext,
          key
        );
        decryptedEntries.push(entry);
      }

      decryptedEntries.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

      let settings = DEFAULT_VAULT_SETTINGS;
      try {
        settings = await decryptSyncObject<VaultSettings>(
          remoteMeta.settingsIv,
          remoteMeta.settingsCipher,
          key
        );
      } catch {
        // Keep defaults
      }

      const now = new Date().toISOString();
      const payload: VaultPayload = {
        vaultId: remoteMeta.vaultId,
        entries: decryptedEntries,
        settings,
        createdAt: now,
        updatedAt: now,
      };

      const newEnv = await encryptVaultWithKey(payload, key, salt, remoteMeta.iterations);
      await saveVaultEnvelope(newEnv);
      knownRevisionsRef.current = revMap;

      setEnvelope(newEnv);
      setVaultKey(key);
      setVaultSalt(salt);
      setVaultPayload(payload);
      setIsUnlocked(true);
      setSyncReady(true);
      setSyncStatus('synced');
      setLastSyncedAt(now);
      setSelectedId(decryptedEntries[0]?.id ?? null);
      lastActivityRef.current = Date.now();
      notify(`Synced ${decryptedEntries.length} encrypted credential${decryptedEntries.length === 1 ? '' : 's'} to this device.`);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleLinkCloudWithPassword = async (cloudPassword: string) => {
    if (!authUser || !remoteMeta || !vaultPayload) {
      throw new Error('Cloud vault not available.');
    }
    const { key: cloudKey, salt: cloudSalt } = await unlockRemoteMetaWithPassword(
      remoteMeta,
      cloudPassword
    );
    const remoteDocs = await fetchAllRemoteEntries(authUser.uid);
    const revMap = new Map<string, number>();
    const mergedMap = new Map<string, CredentialEntry>();

    for (const rdoc of remoteDocs) {
      revMap.set(rdoc.id, rdoc.revision);
      if (rdoc.deleted) continue;
      const dec = await decryptSyncObject<CredentialEntry>(rdoc.iv, rdoc.ciphertext, cloudKey);
      mergedMap.set(dec.id, dec);
    }

    const toUpload: CredentialEntry[] = [];
    for (const localEntry of vaultPayload.entries) {
      const existing = mergedMap.get(localEntry.id);
      if (!existing || localEntry.updatedAt > existing.updatedAt) {
        mergedMap.set(localEntry.id, localEntry);
        toUpload.push(localEntry);
      }
    }

    for (const entry of toUpload) {
      const rev = revMap.get(entry.id) ?? 0;
      const nextRev = await pushEncryptedEntry({
        uid: authUser.uid,
        vaultId: remoteMeta.vaultId,
        key: cloudKey,
        entry,
        existingRevision: rev,
        deleted: false,
      });
      revMap.set(entry.id, nextRev);
    }

    knownRevisionsRef.current = revMap;
    const mergedEntries = Array.from(mergedMap.values()).sort((a, b) =>
      a.updatedAt < b.updatedAt ? 1 : -1
    );

    const updatedPayload: VaultPayload = {
      ...vaultPayload,
      vaultId: remoteMeta.vaultId,
      entries: mergedEntries,
    };

    const newEnv = await encryptVaultWithKey(
      updatedPayload,
      cloudKey,
      cloudSalt,
      remoteMeta.iterations
    );
    await saveVaultEnvelope(newEnv);
    setEnvelope(newEnv);
    setVaultKey(cloudKey);
    setVaultSalt(cloudSalt);
    setVaultPayload(updatedPayload);
    setSyncReady(true);
    setSyncStatus('synced');
    setLastSyncedAt(new Date().toISOString());
    if (biometricRecord) {
      await clearBiometricRecord();
      setBiometricRecord(null);
    }
  };

  const handleUnlockWithBiometrics = async () => {
    if (!envelope || !biometricRecord) {
      throw new Error('Biometric unlock is not configured.');
    }
    const unwrappedKey = await unlockWithBiometrics(biometricRecord);
    const payload = await decryptVaultWithKey(envelope, unwrappedKey);
    setVaultKey(unwrappedKey);
    setVaultSalt(fromBase64(envelope.salt));
    setVaultPayload(payload);
    setIsUnlocked(true);
    lastActivityRef.current = Date.now();
    if (payload.entries.length > 0) {
      setSelectedId(payload.entries[0].id);
    }
  };

  const handleRestoreFromLockScreen = async (
    importedEnvelope: VaultEnvelope,
    password: string
  ) => {
    const { payload, key, salt } = await decryptVaultWithPassword(importedEnvelope, password);
    if (envelope) {
      await persistSnapshot(envelope, 'Pre-restore backup', 'pre-import');
    }
    await saveVaultEnvelope(importedEnvelope);
    await clearBiometricRecord();
    setBiometricRecord(null);
    setEnvelope(importedEnvelope);
    setVaultKey(key);
    setVaultSalt(salt);
    setVaultPayload(payload);
    setIsUnlocked(true);
    setSelectedId(payload.entries[0]?.id ?? null);
    lastActivityRef.current = Date.now();
    notify(`Vault restored with ${payload.entries.length} credentials.`);
  };

  const handleSignInGoogle = async () => {
    setSyncBusy(true);
    try {
      await signInWithGoogle();
      notify('Signed in with Google for encrypted sync.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSignOutGoogle = async () => {
    await signOutGoogle();
    notify('Signed out. Local offline vault remains safe on this device.');
  };

  const handleEraseVault = async (includeCloud = false) => {
    if (includeCloud && authUser) {
      try {
        await deleteRemoteVault(authUser.uid);
      } catch {
        notify('Local data erased, but cloud vault could not be deleted.', 'error');
      }
    }
    await wipeAllLocalVaultData();
    lockVault();
    setEnvelope(null);
    setBiometricRecord(null);
    setSnapshots([]);
    setPendingOps([]);
    knownRevisionsRef.current.clear();
    notify(
      includeCloud
        ? 'Local and cloud-synced vaults erased.'
        : 'All local vault data erased from this device.'
    );
  };

  const syncEntryChange = useCallback(
    async (entry: CredentialEntry, deleted: boolean) => {
      if (!authUser) return;
      const meta = remoteMetaRef.current;
      const key = vaultKeyRef.current;
      if (!isOnline || !syncReady || !meta || !key) {
        await enqueuePendingOp({
          entryId: entry.id,
          deleted,
          updatedAt: entry.updatedAt || new Date().toISOString(),
        });
        if (!isOnline) setSyncStatus('offline');
        return;
      }

      try {
        setSyncStatus('syncing');
        const prevRev = knownRevisionsRef.current.get(entry.id) ?? 0;
        const nextRev = await pushEncryptedEntry({
          uid: authUser.uid,
          vaultId: meta.vaultId,
          key,
          entry,
          existingRevision: prevRev,
          deleted,
        });
        knownRevisionsRef.current.set(entry.id, nextRev);
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      } catch {
        await enqueuePendingOp({
          entryId: entry.id,
          deleted,
          updatedAt: entry.updatedAt || new Date().toISOString(),
        });
        setSyncStatus(isOnline ? 'error' : 'offline');
      }
    },
    [authUser, isOnline, syncReady, enqueuePendingOp]
  );

  const handleSaveEntry = async (entry: CredentialEntry) => {
    if (!vaultPayload) return;
    const exists = vaultPayload.entries.some((e) => e.id === entry.id);
    const nextEntries = exists
      ? vaultPayload.entries.map((e) => (e.id === entry.id ? entry : e))
      : [entry, ...vaultPayload.entries];

    await commitPayload({ ...vaultPayload, entries: nextEntries });
    setSelectedId(entry.id);
    await syncEntryChange(entry, false);
    notify(exists ? 'Credential updated & encrypted.' : 'Credential added & encrypted.');
  };

  const handleDeleteEntry = async (id: string) => {
    if (!vaultPayload) return;
    const target = vaultPayload.entries.find((e) => e.id === id);
    if (vaultPayload.settings.autoSnapshotEnabled && envelope) {
      await persistSnapshot(envelope, 'Before deleting credential', 'auto-edit');
    }
    const nextEntries = vaultPayload.entries.filter((e) => e.id !== id);
    await commitPayload({ ...vaultPayload, entries: nextEntries });
    if (selectedId === id) {
      setSelectedId(nextEntries[0]?.id ?? null);
      setMobileDetailOpen(false);
    }
    if (target) {
      await syncEntryChange({ ...target, updatedAt: new Date().toISOString() }, true);
    }
    notify('Credential deleted.');
  };

  const handleToggleFavorite = async (entry: CredentialEntry) => {
    if (!vaultPayload) return;
    const updated = { ...entry, favorite: !entry.favorite, updatedAt: new Date().toISOString() };
    const nextEntries = vaultPayload.entries.map((e) => (e.id === entry.id ? updated : e));
    await commitPayload({ ...vaultPayload, entries: nextEntries });
    await syncEntryChange(updated, false);
  };

  const handleCreateManualSnapshot = async (label: string) => {
    if (!envelope) return;
    await persistSnapshot(envelope, label, 'manual');
  };

  const handleRestoreSnapshot = async (snapshot: LocalBackupSnapshot, password: string) => {
    if (!vaultPayload || !envelope) return;
    const { payload } = await decryptVaultWithPassword(snapshot.envelope, password);
    await persistSnapshot(envelope, 'Before snapshot restore', 'pre-import');
    await commitPayload({
      ...vaultPayload,
      entries: payload.entries,
      settings: payload.settings,
    });
    for (const entry of payload.entries) {
      await syncEntryChange(entry, false);
    }
    setSelectedId(payload.entries[0]?.id ?? null);
  };

  const handleDeleteSnapshot = async (id: string) => {
    await deleteBackupSnapshot(id);
    setSnapshots(await listBackupSnapshots());
    notify('Local snapshot deleted.');
  };

  const handleExportEncrypted = async (customPassword?: string) => {
    if (!vaultPayload || !envelope) return;
    let exportEnv = envelope;
    if (customPassword) {
      const { envelope: customEnv } = await encryptVaultWithPassword(vaultPayload, customPassword);
      exportEnv = customEnv;
    }
    exportEncryptedBackupFile(exportEnv);
    const nextSettings = {
      ...vaultPayload.settings,
      lastBackupAt: new Date().toISOString(),
    };
    await commitPayload({
      ...vaultPayload,
      settings: nextSettings,
    });
    if (authUser && syncReady && isOnline && vaultKey) {
      void pushEncryptedSettings({ uid: authUser.uid, key: vaultKey, settings: nextSettings });
    }
  };

  const handleImportEncryptedBackup = async (
    importedEnv: VaultEnvelope,
    password: string,
    mode: 'merge' | 'replace'
  ): Promise<number> => {
    if (!vaultPayload || !envelope) return 0;
    const { payload: importedPayload } = await decryptVaultWithPassword(importedEnv, password);
    if (vaultPayload.settings.autoSnapshotEnabled) {
      await persistSnapshot(envelope, 'Before encrypted import', 'pre-import');
    }

    let nextEntries: CredentialEntry[];
    if (mode === 'replace') {
      const oldIds = vaultPayload.entries.map((e) => e.id);
      nextEntries = importedPayload.entries;
      await commitPayload({ ...vaultPayload, entries: nextEntries });
      for (const oldId of oldIds) {
        if (!nextEntries.some((e) => e.id === oldId)) {
          const oldEntry = vaultPayload.entries.find((e) => e.id === oldId);
          if (oldEntry) await syncEntryChange(oldEntry, true);
        }
      }
      for (const entry of nextEntries) {
        await syncEntryChange(entry, false);
      }
    } else {
      const existingIds = new Set(vaultPayload.entries.map((e) => e.id));
      const newItems = importedPayload.entries.map((item) =>
        existingIds.has(item.id) ? { ...item, id: generateId() } : item
      );
      nextEntries = [...newItems, ...vaultPayload.entries];
      await commitPayload({ ...vaultPayload, entries: nextEntries });
      for (const entry of newItems) {
        await syncEntryChange(entry, false);
      }
    }

    return importedPayload.entries.length;
  };

  const handleImportCSVEntries = async (incoming: CredentialEntry[]) => {
    if (!vaultPayload || !envelope) return;
    if (vaultPayload.settings.autoSnapshotEnabled) {
      await persistSnapshot(envelope, 'Before CSV import', 'pre-import');
    }
    await commitPayload({
      ...vaultPayload,
      entries: [...incoming, ...vaultPayload.entries],
    });
    for (const entry of incoming) {
      await syncEntryChange(entry, false);
    }
  };

  const handleVerifyMasterPassword = async (password: string): Promise<boolean> => {
    if (!envelope) return false;
    try {
      await decryptVaultWithPassword(envelope, password);
      return true;
    } catch {
      return false;
    }
  };

  const handlePrintEmergencySheet = () => {
    setPrintModeActive(true);
    const cleanup = () => {
      setPrintModeActive(false);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleUpdateSettings = async (patch: Partial<VaultSettings>) => {
    if (!vaultPayload) return;
    const nextSettings = { ...vaultPayload.settings, ...patch };
    await commitPayload({
      ...vaultPayload,
      settings: nextSettings,
    });
    if (authUser && syncReady && isOnline && vaultKey) {
      try {
        await pushEncryptedSettings({ uid: authUser.uid, key: vaultKey, settings: nextSettings });
      } catch {
        // Non-blocking settings sync
      }
    }
  };

  const handleToggleBiometrics = async (enable: boolean) => {
    if (!vaultKey || !vaultPayload) return;
    if (!enable) {
      await clearBiometricRecord();
      setBiometricRecord(null);
      await handleUpdateSettings({ biometricsEnabled: false });
      return;
    }
    const rec = await enableBiometricUnlock(vaultKey, vaultPayload.vaultId);
    await saveBiometricRecord(rec);
    setBiometricRecord(rec);
    await handleUpdateSettings({ biometricsEnabled: true });
  };

  const handleChangeMasterPassword = async (currentPassword: string, newPassword: string) => {
    if (!envelope || !vaultPayload) return;
    await decryptVaultWithPassword(envelope, currentPassword);
    await persistSnapshot(envelope, 'Before master password change', 'password-change');

    const { envelope: newEnv, key: newKey, salt: newSalt } = await encryptVaultWithPassword(
      { ...vaultPayload, updatedAt: new Date().toISOString() },
      newPassword
    );
    await saveVaultEnvelope(newEnv);
    setEnvelope(newEnv);
    setVaultKey(newKey);
    setVaultSalt(newSalt);

    if (authUser && syncReady && isOnline && remoteMeta) {
      const updatedRevs = await rotateRemoteVaultKey({
        uid: authUser.uid,
        vaultId: remoteMeta.vaultId,
        newKey,
        newSalt,
        iterations: newEnv.iterations,
        settings: vaultPayload.settings,
        entries: vaultPayload.entries,
        knownRevisions: knownRevisionsRef.current,
      });
      knownRevisionsRef.current = updatedRevs;
      setLastSyncedAt(new Date().toISOString());
    }

    if (biometricRecord) {
      try {
        const refreshedBio = await enableBiometricUnlock(newKey, vaultPayload.vaultId);
        await saveBiometricRecord(refreshedBio);
        setBiometricRecord(refreshedBio);
      } catch {
        await clearBiometricRecord();
        setBiometricRecord(null);
      }
    }
  };

  const entries = vaultPayload?.entries ?? [];

  const reusedPasswords = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) {
      if (!e.password) continue;
      counts.set(e.password, (counts.get(e.password) ?? 0) + 1);
    }
    const reused = new Set<string>();
    counts.forEach((cnt, pw) => {
      if (cnt > 1) reused.add(pw);
    });
    return reused;
  }, [entries]);

  const healthCounts = useMemo(() => {
    let weak = 0;
    let reused = 0;
    let old = 0;
    let favorites = 0;
    const now = Date.now();
    for (const e of entries) {
      if (e.favorite) favorites++;
      if (e.password && evaluatePasswordStrength(e.password).score === 1) weak++;
      if (e.password && reusedPasswords.has(e.password)) reused++;
      const ageDays = (now - new Date(e.passwordChangedAt || e.updatedAt).getTime()) / 86400000;
      if (ageDays > 180) old++;
    }
    return { weak, reused, old, favorites };
  }, [entries, reusedPasswords]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    return entries.filter((e) => {
      if (filter === 'favorites' && !e.favorite) return false;
      if (filter === 'weak' && (!e.password || evaluatePasswordStrength(e.password).score !== 1)) {
        return false;
      }
      if (filter === 'reused' && (!e.password || !reusedPasswords.has(e.password))) {
        return false;
      }
      if (filter === 'old') {
        const ageDays = (now - new Date(e.passwordChangedAt || e.updatedAt).getTime()) / 86400000;
        if (ageDays <= 180) return false;
      }
      if (
        CREDENTIAL_CATEGORIES.includes(filter as (typeof CREDENTIAL_CATEGORIES)[number]) &&
        e.category !== filter
      ) {
        return false;
      }

      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.url?.toLowerCase().includes(q) ?? false) ||
        (e.notes?.toLowerCase().includes(q) ?? false) ||
        e.securityQuestions.some((sq) => sq.question.toLowerCase().includes(q))
      );
    });
  }, [entries, filter, searchQuery, reusedPasswords]);

  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === selectedId) ?? null,
    [entries, selectedId]
  );

  if (initializing || !authReady) {
    return (
      <div className="min-h-[100dvh] bg-white dark:bg-[#090B0E] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <BrandMark className="w-20 h-20" />
          <p className="text-xs text-slate-500">Opening encrypted storage…</p>
        </div>
      </div>
    );
  }

  if (cryptoError) {
    return (
      <div className="min-h-[100dvh] bg-white dark:bg-[#090B0E] flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-rose-200 dark:border-rose-500/30 p-6 space-y-2 text-center">
          <h1 className="font-display text-lg font-semibold text-rose-700 dark:text-rose-300">
            Encrypted Storage Unavailable
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{cryptoError}</p>
        </div>
      </div>
    );
  }

  if (!isUnlocked || !vaultPayload) {
    const lockMode: 'setup' | 'unlock' | 'cloud-unlock' = envelope
      ? 'unlock'
      : authUser && remoteMeta
      ? 'cloud-unlock'
      : 'setup';

    return (
      <>
        <LockScreen
          mode={lockMode}
          biometricAvailability={biometricAvailability}
          biometricRecord={biometricRecord}
          lastUpdatedAt={envelope?.updatedAt}
          authUser={authUser}
          remoteMeta={remoteMeta}
          syncBusy={syncBusy}
          onSignOutGoogle={handleSignOutGoogle}
          onCreateVault={handleCreateVault}
          onUnlockWithPassword={handleUnlockWithPassword}
          onUnlockWithBiometrics={handleUnlockWithBiometrics}
          onUnlockCloudVault={handleUnlockCloudVault}
          onRestoreEnvelope={handleRestoreFromLockScreen}
          onResetVault={() => handleEraseVault(false)}
        />
        <UpdatePromptBanner
          visible={updater.promptVisible}
          currentVersion={updater.currentVersion}
          availableVersion={updater.availableVersion}
          upgradedNotice={updater.upgradedNotice}
          upgrading={updater.upgrading}
          onUpgrade={updater.applyUpgrade}
          onDismiss={updater.dismissUpdate}
          onAcknowledgeUpgraded={updater.acknowledgeUpgraded}
        />
        <OfflineBanner />
      </>
    );
  }

  const navItems: Array<{ id: AppView; label: string; icon: typeof Shield }> = [
    { id: 'vault', label: 'Vault', icon: Shield },
    { id: 'generator', label: 'Generator', icon: KeyRound },
    { id: 'backups', label: 'Backups', icon: Archive },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const syncLabel = !authUser
    ? 'Enable sync'
    : syncStatus === 'synced'
    ? 'Synced'
    : syncStatus === 'syncing'
    ? 'Syncing…'
    : syncStatus === 'offline'
    ? 'Offline queue'
    : syncStatus === 'mismatch'
    ? 'Merge needed'
    : 'Sync issue';

  return (
    <>
      <div className="h-[100dvh] w-full bg-white dark:bg-[#090B0E] text-slate-900 dark:text-slate-100 flex overflow-hidden no-print">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-slate-50 dark:bg-[#0C0F14] border-r border-slate-200 dark:border-white/[0.07] p-4">
          <BrandLogo showSubtitle className="px-2 py-2" />

          <button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setEditorOpen(true);
            }}
            className="mt-4 w-full min-h-[44px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>New Credential</span>
          </button>

          <nav className="mt-6 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#161C24] text-slate-900 dark:text-slate-100 shadow-xs border border-slate-200/80 dark:border-transparent'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                  <span>{item.label}</span>
                  {item.id === 'vault' && (
                    <span className="ml-auto font-mono tabular-nums text-xs text-slate-500">
                      {entries.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Desktop Category Quick Filters */}
          {activeView === 'vault' && (
            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-white/[0.06] flex-1 overflow-y-auto space-y-1">
              <p className="px-3 pb-1 text-xs font-medium text-slate-500">Folders</p>
              {CREDENTIAL_CATEGORIES.map((cat) => {
                const count = entries.filter((e) => e.category === cat).length;
                const active = filter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilter(active ? 'all' : cat)}
                    className={`w-full min-h-[36px] px-3 rounded-lg flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <span className="truncate">{cat}</span>
                    <span className="font-mono tabular-nums text-slate-500">{count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Sidebar Footer */}
          <div className="mt-auto pt-4 border-t border-slate-200 dark:border-white/[0.06] space-y-1.5">
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="w-full min-h-[38px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                {syncStatus === 'offline' ? (
                  <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${
                      syncStatus === 'synced'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : syncStatus === 'syncing'
                        ? 'text-emerald-600 dark:text-emerald-400 animate-spin'
                        : syncStatus === 'mismatch' || syncStatus === 'error'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500'
                    }`}
                  />
                )}
                <span className="truncate">{syncLabel}</span>
              </span>
              {pendingOps.length > 0 && (
                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                  {pendingOps.length}
                </span>
              )}
            </button>
            <PWAInstallButton compact className="w-full" />
            <button
              type="button"
              onClick={lockVault}
              className="w-full min-h-[40px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Vault</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="w-full py-1 text-center font-mono text-[11px] text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
            >
              v{updater.currentVersion}
              {updater.updateAvailable ? ' · Update ready' : ''}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          {/* Mobile Compact Sticky Top Bar */}
          <header className="lg:hidden shrink-0 h-[52px] px-4 pt-safe flex items-center justify-between gap-3 bg-white/95 dark:bg-[#0C0F14]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.07]">
            {activeView === 'vault' ? (
              <BrandLogo compact />
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <BrandShieldIcon className="w-7 h-7 shrink-0" />
                <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {activeView === 'generator'
                    ? 'Generator'
                    : activeView === 'backups'
                    ? 'Backups'
                    : 'Settings'}
                </span>
              </div>
            )}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveView('settings')}
                aria-label={syncLabel}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                {syncStatus === 'offline' ? (
                  <CloudOff className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                ) : (
                  <RefreshCw
                    className={`w-4 h-4 ${
                      syncStatus === 'synced'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : syncStatus === 'syncing'
                        ? 'text-emerald-600 dark:text-emerald-400 animate-spin'
                        : syncStatus === 'mismatch' || syncStatus === 'error'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={lockVault}
                aria-label="Lock vault"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setEditorOpen(true);
                }}
                aria-label="New credential"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 cursor-pointer"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
          </header>

          {/* View Switcher */}
          {activeView === 'vault' ? (
            <div className="flex-1 flex min-h-0 overflow-hidden">
              {/* Master List Pane */}
              <div
                className={`w-full lg:w-[370px] xl:w-[400px] shrink-0 flex flex-col border-r border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[#090B0E] ${
                  mobileDetailOpen ? 'hidden lg:flex' : 'flex'
                }`}
              >
                {/* Search + Filter Controls */}
                <div className="shrink-0 p-4 space-y-3 border-b border-slate-200 dark:border-white/[0.06]">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search logins, users, questions…"
                      className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] pl-10 pr-9 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/60"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Interactive Filter Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {[
                      { id: 'all' as VaultFilter, label: `All (${entries.length})` },
                      { id: 'favorites' as VaultFilter, label: `Favorites (${healthCounts.favorites})` },
                      ...(healthCounts.weak > 0
                        ? [{ id: 'weak' as VaultFilter, label: `Weak (${healthCounts.weak})` }]
                        : []),
                      ...(healthCounts.reused > 0
                        ? [{ id: 'reused' as VaultFilter, label: `Reused (${healthCounts.reused})` }]
                        : []),
                      ...(healthCounts.old > 0
                        ? [{ id: 'old' as VaultFilter, label: `Aged (${healthCounts.old})` }]
                        : []),
                    ].map((tab) => {
                      const active = filter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFilter(tab.id)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-900 dark:bg-[#1D2430] text-white dark:text-slate-100'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Scrollable Credential Rows */}
                <div className="flex-1 overflow-y-auto pb-24 lg:pb-6">
                  {entries.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-8">
                      <BrandMark className="w-20 h-20 mb-4" />
                      <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                        Your vault is ready
                      </h3>
                      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-xs leading-relaxed">
                        Store your first login, old password history, and security questions with AES-256-GCM encryption.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEntry(null);
                          setEditorOpen(true);
                        }}
                        className="mt-5 min-h-[46px] px-5 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 transition-colors cursor-pointer inline-flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add First Credential</span>
                      </button>
                    </div>
                  ) : filteredEntries.length === 0 ? (
                    <div className="p-8 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No matching credentials</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setFilter('all');
                        }}
                        className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Reset search and filters
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                      {filteredEntries.map((entry) => {
                        const isSelected = selectedId === entry.id;
                        const isWeak =
                          entry.password && evaluatePasswordStrength(entry.password).score === 1;
                        const isReused = Boolean(
                          entry.password && reusedPasswords.has(entry.password)
                        );
                        const monogram = entry.title.trim().slice(0, 2).toUpperCase() || 'CB';

                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => {
                              setSelectedId(entry.id);
                              setMobileDetailOpen(true);
                            }}
                            className={`w-full text-left px-4 py-3.5 min-h-[68px] flex items-center gap-3.5 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-50/70 dark:bg-[#131820]'
                                : 'hover:bg-slate-50 dark:hover:bg-[#0E1218]'
                            }`}
                          >
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-[#161C24] border border-emerald-200/80 dark:border-white/[0.08] flex items-center justify-center font-display text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                              {monogram}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {entry.title}
                                </span>
                                {entry.favorite && (
                                  <Star className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 fill-amber-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 truncate font-mono mt-0.5">
                                {entry.username || entry.category}
                              </p>
                              <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                                <span>{entry.category}</span>
                                {entry.oldPasswords.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <History className="w-3 h-3" />
                                      {entry.oldPasswords.length} old
                                    </span>
                                  </>
                                )}
                                {entry.securityQuestions.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <HelpCircle className="w-3 h-3" />
                                      {entry.securityQuestions.length}Q
                                    </span>
                                  </>
                                )}
                                {(isWeak || isReused) && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                                      <AlertTriangle className="w-3 h-3" />
                                      {isWeak ? 'Weak' : 'Reused'}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-600 shrink-0 lg:hidden" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Detail Inspector Pane */}
              <main
                className={`flex-1 min-w-0 bg-white dark:bg-[#090B0E] ${
                  mobileDetailOpen ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'
                }`}
              >
                {selectedEntry ? (
                  <CredentialDetailPane
                    entry={selectedEntry}
                    isReused={Boolean(
                      selectedEntry.password && reusedPasswords.has(selectedEntry.password)
                    )}
                    onBack={() => setMobileDetailOpen(false)}
                    onEdit={(entry) => {
                      setEditingEntry(entry);
                      setEditorOpen(true);
                    }}
                    onDelete={handleDeleteEntry}
                    onToggleFavorite={handleToggleFavorite}
                    onCopySecret={(val, label) => void handleCopySecret(val, label)}
                  />
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                    <Shield className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-3" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Select a credential to inspect
                    </p>
                    <p className="mt-1 text-xs text-slate-500 max-w-xs">
                      View encrypted passwords, archived old passwords, security questions, and health notices.
                    </p>
                  </div>
                )}
              </main>
            </div>
          ) : (
            <main className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 sm:py-8 pb-28 lg:pb-12 bg-white dark:bg-[#090B0E]">
              {activeView === 'generator' && (
                <PasswordGeneratorView
                  onCopySecret={(val, label) => void handleCopySecret(val, label)}
                />
              )}
              {activeView === 'backups' && (
                <BackupExportView
                  entries={entries}
                  envelope={envelope}
                  snapshots={snapshots}
                  lastBackupAt={vaultPayload.settings.lastBackupAt}
                  onCreateSnapshot={handleCreateManualSnapshot}
                  onRestoreSnapshot={handleRestoreSnapshot}
                  onDeleteSnapshot={handleDeleteSnapshot}
                  onExportEncryptedWithPassword={handleExportEncrypted}
                  onImportEncryptedBackup={handleImportEncryptedBackup}
                  onImportCSVEntries={handleImportCSVEntries}
                  onVerifyMasterPassword={handleVerifyMasterPassword}
                  onPrintEmergencySheet={handlePrintEmergencySheet}
                  onNotify={notify}
                />
              )}
              {activeView === 'settings' && (
                <SettingsView
                  theme={theme}
                  onChangeTheme={setTheme}
                  settings={vaultPayload.settings}
                  envelope={envelope}
                  biometricAvailability={biometricAvailability}
                  biometricRecord={biometricRecord}
                  authUser={authUser}
                  syncStatus={syncStatus}
                  syncError={syncError}
                  lastSyncedAt={lastSyncedAt}
                  pendingSyncCount={pendingOps.length}
                  onSignInGoogle={handleSignInGoogle}
                  onSignOutGoogle={handleSignOutGoogle}
                  onSyncNow={initializeCloudSync}
                  onLinkCloudWithPassword={handleLinkCloudWithPassword}
                  onUpdateSettings={handleUpdateSettings}
                  onToggleBiometrics={handleToggleBiometrics}
                  onChangeMasterPassword={handleChangeMasterPassword}
                  onLockNow={lockVault}
                  onEraseVault={handleEraseVault}
                  onNotify={notify}
                  appVersion={updater.currentVersion}
                  updateAvailable={updater.updateAvailable}
                  availableVersion={updater.availableVersion}
                  updateCheckStatus={updater.checkStatus}
                  lastUpdateCheckedAt={updater.lastCheckedAt}
                  upgradingApp={updater.upgrading}
                  onCheckForUpdates={updater.checkForUpdates}
                  onApplyUpgrade={updater.applyUpgrade}
                />
              )}
            </main>
          )}
        </div>

        {/* Mobile Fixed Bottom Tab Bar */}
        <nav
          aria-label="Primary navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0C0F14]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/[0.08] pb-safe"
        >
          <div className="grid grid-cols-4 h-16">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    if (item.id !== 'vault') setMobileDetailOpen(false);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                    active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] font-medium tracking-tight">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Credential Create / Edit Modal */}
        {editorOpen && (
          <CredentialEditorModal
            existing={editingEntry}
            onSave={handleSaveEntry}
            onClose={() => {
              setEditorOpen(false);
              setEditingEntry(null);
            }}
            onCopySecret={(val, label) => void handleCopySecret(val, label)}
          />
        )}

        {/* Toast Notification */}
        {toast && (
          <div
            role="status"
            className={`fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 rounded-xl px-4 py-2.5 text-xs font-medium shadow-xl border animate-sheet-up ${
              toast.tone === 'error'
                ? 'bg-rose-50 dark:bg-[#221317] border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-200'
                : 'bg-emerald-50 dark:bg-[#121D19] border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {toast.message}
          </div>
        )}

        <UpdatePromptBanner
          visible={updater.promptVisible}
          currentVersion={updater.currentVersion}
          availableVersion={updater.availableVersion}
          upgradedNotice={updater.upgradedNotice}
          upgrading={updater.upgrading}
          onUpgrade={updater.applyUpgrade}
          onDismiss={updater.dismissUpdate}
          onAcknowledgeUpgraded={updater.acknowledgeUpgraded}
        />
        <OfflineBanner />
      </div>

      {/* Print-only emergency sheet */}
      <EmergencyPrintSheet entries={entries} active={printModeActive} />
    </>
  );
}
