import React, { useEffect, useState } from 'react';
import {
  Fingerprint,
  ShieldCheck,
  KeyRound,
  HardDrive,
  Lock,
  RotateCcw,
  RefreshCw,
  LogOut,
  CloudOff,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
  ArrowUpCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { BiometricRecord, VaultEnvelope, VaultSettings } from '../types/vault';
import type { BiometricAvailability } from '../crypto/biometrics';
import type { ThemeMode } from '../hooks/useTheme';
import type { UpdateCheckStatus } from '../hooks/useAppUpdater';
import {
  APP_RELEASE_DATE,
  VERSION_HISTORY,
  type AppVersionEntry,
} from '../config/version';
import { computeEnvelopeFingerprint, PBKDF2_ITERATIONS } from '../crypto/vaultCrypto';
import { formatFirestoreSyncError } from '../firebase/config';
import { getStorageEstimate, requestPersistentStorage } from '../storage/vaultStorage';
import { formatBytes, formatRelativeDate } from '../utils/exportImport';
import { StrengthMeter } from './StrengthMeter';
import { PWAInstallButton } from './PWAInstallButton';

export type SyncStatusKind =
  | 'disconnected'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  | 'mismatch';

interface SettingsViewProps {
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  settings: VaultSettings;
  envelope: VaultEnvelope | null;
  biometricAvailability: BiometricAvailability;
  biometricRecord: BiometricRecord | null;
  authUser: User | null;
  syncStatus: SyncStatusKind;
  syncError: string | null;
  lastSyncedAt: string | null;
  pendingSyncCount: number;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onLinkCloudWithPassword: (cloudPassword: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<VaultSettings>) => Promise<void>;
  onToggleBiometrics: (enable: boolean) => Promise<void>;
  onChangeMasterPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onLockNow: () => void;
  onEraseVault: (includeCloud: boolean) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  appVersion: string;
  updateAvailable: boolean;
  availableVersion: AppVersionEntry | null;
  updateCheckStatus: UpdateCheckStatus;
  lastUpdateCheckedAt: string | null;
  upgradingApp: boolean;
  onCheckForUpdates: () => Promise<'available' | 'up-to-date' | 'error'>;
  onApplyUpgrade: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onChangeTheme,
  settings,
  envelope,
  biometricAvailability,
  biometricRecord,
  authUser,
  syncStatus,
  syncError,
  lastSyncedAt,
  pendingSyncCount,
  onSignInGoogle,
  onSignOutGoogle,
  onSyncNow,
  onLinkCloudWithPassword,
  onUpdateSettings,
  onToggleBiometrics,
  onChangeMasterPassword,
  onLockNow,
  onEraseVault,
  onNotify,
  appVersion,
  updateAvailable,
  availableVersion,
  updateCheckStatus,
  lastUpdateCheckedAt,
  upgradingApp,
  onCheckForUpdates,
  onApplyUpgrade,
}) => {
  const [fingerprint, setFingerprint] = useState('—');
  const [storageEst, setStorageEst] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [cloudLinkPw, setCloudLinkPw] = useState('');
  const [showVersionHistory, setShowVersionHistory] = useState(true);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const [confirmErase, setConfirmErase] = useState(false);
  const [erasePhrase, setErasePhrase] = useState('');
  const [eraseCloudToo, setEraseCloudToo] = useState(false);

  useEffect(() => {
    if (envelope) {
      void computeEnvelopeFingerprint(envelope).then(setFingerprint);
    }
    void getStorageEstimate().then(setStorageEst);
  }, [envelope]);

  const handleSignIn = async () => {
    setSyncBusy(true);
    try {
      await onSignInGoogle();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Google sign-in was cancelled.',
        'error'
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncBusy(true);
    try {
      await onSyncNow();
      onNotify('Encrypted vault synchronized across devices.');
    } catch (err) {
      onNotify(formatFirestoreSyncError(err, 'Sync failed.'), 'error');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleLinkCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncBusy(true);
    try {
      await onLinkCloudWithPassword(cloudLinkPw);
      setCloudLinkPw('');
      onNotify('Cloud vault unlocked and merged securely.');
    } catch (err) {
      onNotify(
        formatFirestoreSyncError(err, 'Incorrect password for cloud vault.'),
        'error'
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const handleBioSwitch = async (next: boolean) => {
    setBioBusy(true);
    try {
      await onToggleBiometrics(next);
      onNotify(next ? 'Biometric unlock enabled on this device.' : 'Biometric unlock disabled.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update biometric settings.',
        'error'
      );
    } finally {
      setBioBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 8) {
      onNotify('New master password must be at least 8 characters.', 'error');
      return;
    }
    if (newPw !== confirmPw) {
      onNotify('New passwords do not match.', 'error');
      return;
    }
    setPwBusy(true);
    try {
      await onChangeMasterPassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      onNotify('Master password updated and vault re-encrypted.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Current master password is incorrect.',
        'error'
      );
    } finally {
      setPwBusy(false);
    }
  };

  const handleRequestPersist = async () => {
    const granted = await requestPersistentStorage();
    onNotify(
      granted
        ? 'Browser granted persistent local storage protection.'
        : 'Storage persistence request was not granted by this browser.',
      granted ? 'success' : 'error'
    );
  };

  const cardClass =
    'rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6';
  const inputClass =
    'w-full min-h-[46px] rounded-xl bg-white dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70';

  return (
    <div className="max-w-3xl mx-auto space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Security &amp; Sync
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sync encrypted credentials across mobile and desktop, adjust appearance, and manage device protection.
          </p>
        </div>
        <button
          type="button"
          onClick={onLockNow}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.11] border border-slate-200 dark:border-white/[0.09] text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Lock Vault</span>
        </button>
      </div>

      {/* Appearance (Light default / Dark toggle) */}
      <section className={`${cardClass} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Appearance
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            White light mode is active by default. Switch to dark mode anytime.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0B0E13] border border-slate-200 dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              theme === 'dark'
                ? 'bg-[#1D2430] text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
        </div>
      </section>

      {/* Cross-Device Zero-Knowledge Encrypted Sync */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center shrink-0">
              {syncStatus === 'offline' ? (
                <CloudOff className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              ) : (
                <RefreshCw
                  className={`w-5 h-5 text-emerald-600 dark:text-emerald-400 ${
                    syncStatus === 'syncing' ? 'animate-spin' : ''
                  }`}
                />
              )}
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Cross-Device Encrypted Sync
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                Keep mobile, tablet, and desktop/laptop vaults synchronized in real time. Only AES-256-GCM encrypted ciphertext is transmitted — your master password and plaintext secrets never leave your device.
              </p>
            </div>
          </div>
        </div>

        {!authUser ? (
          <button
            type="button"
            disabled={syncBusy}
            onClick={() => void handleSignIn()}
            className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{syncBusy ? 'Connecting…' : 'Sign in with Google to Enable Sync'}</span>
          </button>
        ) : (
          <div className="space-y-4 pt-1 border-t border-slate-200 dark:border-white/[0.06]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{authUser.email}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  {syncStatus === 'synced' && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Synced
                    </span>
                  )}
                  {syncStatus === 'syncing' && (
                    <span className="text-slate-600 dark:text-slate-300">Syncing encrypted entries…</span>
                  )}
                  {syncStatus === 'offline' && (
                    <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                      <CloudOff className="w-3.5 h-3.5" />
                      Offline · {pendingSyncCount} pending change{pendingSyncCount === 1 ? '' : 's'}
                    </span>
                  )}
                  {syncStatus === 'error' && (
                    <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Sync error
                    </span>
                  )}
                  {syncStatus === 'mismatch' && (
                    <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Different master password on synced cloud vault
                    </span>
                  )}
                  {lastSyncedAt && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-500 font-mono tabular-nums">
                        Last synced {formatRelativeDate(lastSyncedAt)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={syncBusy || syncStatus === 'mismatch'}
                  onClick={() => void handleSyncNow()}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-white dark:bg-white/[0.07] border border-slate-300 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.12] text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                  <span>Sync Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOutGoogle()}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-slate-200/70 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.09] text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>

            {syncError && <p className="text-xs text-rose-600 dark:text-rose-400">{syncError}</p>}

            {syncStatus === 'mismatch' && (
              <form
                onSubmit={(e) => void handleLinkCloud(e)}
                className="rounded-xl bg-amber-50 dark:bg-[#0B0E13] border border-amber-300 dark:border-amber-500/25 p-4 space-y-3"
              >
                <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                  An existing synced vault was found under this Google account with a different master password. Enter that cloud vault&apos;s master password to decrypt and merge both devices safely.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    required
                    value={cloudLinkPw}
                    onChange={(e) => setCloudLinkPw(e.target.value)}
                    placeholder="Cloud vault master password"
                    className={`flex-1 ${inputClass} min-h-[44px]`}
                  />
                  <button
                    type="submit"
                    disabled={syncBusy || !cloudLinkPw}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-xs font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    Unlock &amp; Merge
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </section>

      {/* App Installation, Version & In-Place Upgrades */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                App Version &amp; Updates
              </h3>
              <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                v{appVersion}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Released {APP_RELEASE_DATE}. New releases upgrade your existing installed app in place without creating separate copies or affecting your encrypted vault.
            </p>
            <div className="pt-1 text-xs">
              {updateAvailable ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                  {availableVersion?.version
                    ? `Version v${availableVersion.version} is ready to upgrade`
                    : 'A newer version is ready to upgrade'}
                </span>
              ) : updateCheckStatus === 'up-to-date' ? (
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  You are on the latest version
                  {lastUpdateCheckedAt && ` · checked ${formatRelativeDate(lastUpdateCheckedAt)}`}
                </span>
              ) : updateCheckStatus === 'error' ? (
                <span className="text-amber-700 dark:text-amber-400">
                  Could not check right now (offline or unreachable).
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {updateAvailable ? (
              <button
                type="button"
                disabled={upgradingApp}
                onClick={() => void onApplyUpgrade()}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-xs font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <ArrowUpCircle className="w-4 h-4" />
                <span>{upgradingApp ? 'Upgrading…' : 'Upgrade Now'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={updateCheckStatus === 'checking'}
                onClick={() => {
                  void onCheckForUpdates().then((result) => {
                    if (result === 'available') {
                      onNotify('New version found. Tap Upgrade Now to update in place.');
                    } else if (result === 'up-to-date') {
                      onNotify(`You are running the latest version (v${appVersion}).`);
                    } else {
                      onNotify('Unable to check for updates while offline.', 'error');
                    }
                  });
                }}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-white dark:bg-white/[0.07] border border-slate-300 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.12] text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${updateCheckStatus === 'checking' ? 'animate-spin' : ''}`}
                />
                <span>
                  {updateCheckStatus === 'checking' ? 'Checking…' : 'Check for Updates'}
                </span>
              </button>
            )}
            <PWAInstallButton compact />
          </div>
        </div>

        {/* Version History & Release Notes */}
        <div className="pt-3 border-t border-slate-200 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => setShowVersionHistory((v) => !v)}
            className="w-full flex items-center justify-between text-left py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
          >
            <span>Version History &amp; What&apos;s New ({VERSION_HISTORY.length} versions)</span>
            {showVersionHistory ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showVersionHistory && (
            <div className="mt-3 space-y-4 divide-y divide-slate-200/80 dark:divide-white/[0.06]">
              {VERSION_HISTORY.map((release) => {
                const isCurrent = release.version === appVersion;
                return (
                  <div key={release.version} className="pt-3 first:pt-0 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          v{release.version}
                        </span>{' '}
                        · {release.title}
                        {isCurrent && (
                          <span className="ml-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            (Current)
                          </span>
                        )}
                      </p>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {release.date}
                      </span>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4 leading-relaxed">
                      {release.highlights.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Biometric & Session Protection */}
      <section className={`${cardClass} divide-y divide-slate-200 dark:divide-white/[0.06]`}>
        <div className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Fingerprint className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Biometric Unlock ({biometricAvailability.label})
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {biometricAvailability.supported
                  ? biometricRecord
                    ? biometricRecord.prfEnabled
                      ? 'Active with hardware-backed WebAuthn key wrapping.'
                      : 'Active with device-verified non-extractable key wrapping.'
                    : 'Use Face ID, Touch ID, or Fingerprint instead of typing your master password.'
                  : biometricAvailability.reason}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={bioBusy || (!biometricAvailability.supported && !biometricRecord)}
            onClick={() => void handleBioSwitch(!biometricRecord)}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-40 ${
              biometricRecord
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                : 'bg-white dark:bg-white/[0.07] border border-slate-300 dark:border-transparent text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.12]'
            }`}
          >
            {bioBusy ? 'Working…' : biometricRecord ? 'Disable' : 'Enable'}
          </button>
        </div>

        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Auto-lock after inactivity</p>
            <p className="text-xs text-slate-500">Clears decrypted credentials from memory when idle</p>
          </div>
          <select
            value={settings.autoLockMinutes}
            onChange={(e) => void onUpdateSettings({ autoLockMinutes: Number(e.target.value) })}
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70"
          >
            <option value={1} className="bg-white dark:bg-[#11151B]">1 minute</option>
            <option value={5} className="bg-white dark:bg-[#11151B]">5 minutes</option>
            <option value={15} className="bg-white dark:bg-[#11151B]">15 minutes</option>
            <option value={30} className="bg-white dark:bg-[#11151B]">30 minutes</option>
            <option value={0} className="bg-white dark:bg-[#11151B]">Manual lock only</option>
          </select>
        </div>

        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Clear clipboard automatically</p>
            <p className="text-xs text-slate-500">Attempts to clear copied secrets while app stays active</p>
          </div>
          <select
            value={settings.clipboardClearSeconds}
            onChange={(e) =>
              void onUpdateSettings({ clipboardClearSeconds: Number(e.target.value) })
            }
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70"
          >
            <option value={15} className="bg-white dark:bg-[#11151B]">15 seconds</option>
            <option value={30} className="bg-white dark:bg-[#11151B]">30 seconds</option>
            <option value={60} className="bg-white dark:bg-[#11151B]">60 seconds</option>
            <option value={0} className="bg-white dark:bg-[#11151B]">Off</option>
          </select>
        </div>

        <label className="pt-4 flex items-center justify-between gap-4 cursor-pointer select-none">
          <div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Automatic rollback snapshots</p>
            <p className="text-xs text-slate-500">Save an encrypted snapshot before imports or password rotation</p>
          </div>
          <input
            type="checkbox"
            checked={settings.autoSnapshotEnabled}
            onChange={(e) => void onUpdateSettings({ autoSnapshotEnabled: e.target.checked })}
            className="h-5 w-5 rounded accent-emerald-600 dark:accent-emerald-500 shrink-0"
          />
        </label>
      </section>

      {/* Change Master Password */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-slate-500 dark:text-slate-400" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Change Master Password
          </h3>
        </div>
        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
          <input
            type="password"
            required
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            placeholder="Current master password"
            className={inputClass}
          />
          <input
            type="password"
            required
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder="New master password (min 8 characters)"
            className={inputClass}
          />
          <StrengthMeter password={newPw} />
          <input
            type="password"
            required
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            placeholder="Confirm new master password"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={pwBusy || !currentPw || !newPw || !confirmPw}
            className="min-h-[46px] px-5 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {pwBusy ? 'Re-encrypting Vault…' : 'Update Master Password'}
          </button>
        </form>
      </section>

      {/* Cryptography & Storage Details */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Encryption &amp; Storage
          </h3>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-6 text-xs">
          <div>
            <dt className="text-slate-500">Cipher</dt>
            <dd className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">{envelope?.cipher ?? 'AES-256-GCM'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Key Derivation</dt>
            <dd className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
              {envelope?.kdf ?? 'PBKDF2-SHA256'} ({(envelope?.iterations ?? PBKDF2_ITERATIONS).toLocaleString()} rounds)
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Vault Fingerprint</dt>
            <dd className="mt-0.5 font-mono tabular-nums text-emerald-700 dark:text-emerald-300">{fingerprint}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Storage Backend</dt>
            <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
              {authUser ? 'Local IndexedDB + Encrypted Cloud Sync' : 'Local IndexedDB (Device Only)'}
            </dd>
          </div>
          {storageEst && (
            <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.06]">
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <HardDrive className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                <span>
                  {formatBytes(storageEst.usageBytes)} used of {formatBytes(storageEst.quotaBytes)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleRequestPersist()}
                className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-white/[0.06] border border-slate-300 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.11] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer self-start sm:self-auto"
              >
                Protect Local Storage
              </button>
            </div>
          )}
        </dl>
      </section>

      {/* Danger Zone */}
      <section className="rounded-2xl bg-rose-50 dark:bg-[#151114] border border-rose-200 dark:border-rose-500/20 p-5 sm:p-6 space-y-3">
        <h3 className="font-display text-base font-semibold text-rose-700 dark:text-rose-300">Erase Vault</h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Permanently deletes encrypted credentials, biometric keys, and local snapshots from this device.
        </p>
        {!confirmErase ? (
          <button
            type="button"
            onClick={() => setConfirmErase(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 border border-rose-300 dark:border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Erase All Data</span>
          </button>
        ) : (
          <div className="space-y-3 pt-1">
            {authUser && (
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={eraseCloudToo}
                  onChange={(e) => setEraseCloudToo(e.target.checked)}
                  className="h-4 w-4 rounded accent-rose-600 dark:accent-rose-500"
                />
                <span>Also delete the encrypted synced vault from the cloud</span>
              </label>
            )}
            <input
              type="text"
              value={erasePhrase}
              onChange={(e) => setErasePhrase(e.target.value)}
              placeholder='Type "DELETE" to confirm'
              className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#0B0E13] border border-rose-300 dark:border-rose-500/30 px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmErase(false);
                  setErasePhrase('');
                  setEraseCloudToo(false);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-white/[0.06] border border-slate-300 dark:border-transparent text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={erasePhrase.trim().toUpperCase() !== 'DELETE'}
                onClick={() => void onEraseVault(eraseCloudToo)}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 dark:bg-rose-500 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Permanently Erase
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
