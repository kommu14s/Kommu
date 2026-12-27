import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  Upload,
  AlertCircle,
  ShieldCheck,
  RotateCcw,
  LogOut,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { BrandLogo } from './BrandMark';
import { StrengthMeter } from './StrengthMeter';
import { PWAInstallButton } from './PWAInstallButton';
import type { BiometricAvailability } from '../crypto/biometrics';
import type { BiometricRecord, VaultEnvelope } from '../types/vault';
import type { RemoteVaultMeta } from '../storage/cloudSync';
import { isValidVaultEnvelope } from '../crypto/vaultCrypto';
import { formatFirestoreSyncError } from '../firebase/config';

interface LockScreenProps {
  mode: 'setup' | 'unlock' | 'cloud-unlock';
  biometricAvailability: BiometricAvailability;
  biometricRecord: BiometricRecord | null;
  lastUpdatedAt?: string;
  authUser: User | null;
  remoteMeta: RemoteVaultMeta | null;
  syncBusy: boolean;
  onSignOutGoogle: () => Promise<void>;
  onCreateVault: (password: string, enableBiometrics: boolean) => Promise<void>;
  onUnlockWithPassword: (password: string) => Promise<void>;
  onUnlockWithBiometrics: () => Promise<void>;
  onUnlockCloudVault: (password: string) => Promise<void>;
  onRestoreEnvelope: (envelope: VaultEnvelope, password: string) => Promise<void>;
  onResetVault: () => Promise<void>;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  mode,
  biometricAvailability,
  biometricRecord,
  lastUpdatedAt,
  authUser,
  remoteMeta,
  syncBusy,
  onSignOutGoogle,
  onCreateVault,
  onUnlockWithPassword,
  onUnlockWithBiometrics,
  onUnlockCloudVault,
  onRestoreEnvelope,
  onResetVault,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [wantBiometrics, setWantBiometrics] = useState(biometricAvailability.supported);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  const [restoreEnvelope, setRestoreEnvelope] = useState<VaultEnvelope | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setWantBiometrics(biometricAvailability.supported);
  }, [biometricAvailability.supported]);

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 360);
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Use at least 8 characters for your master password.');
      triggerShake();
      return;
    }
    if (password !== confirmPassword) {
      setError('Master passwords do not match.');
      triggerShake();
      return;
    }
    setBusy(true);
    try {
      await onCreateVault(password, wantBiometrics && biometricAvailability.supported);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create vault.');
      triggerShake();
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Enter your master password.');
      triggerShake();
      return;
    }
    setBusy(true);
    try {
      if (mode === 'cloud-unlock') {
        await onUnlockCloudVault(password);
      } else {
        await onUnlockWithPassword(password);
      }
      setPassword('');
    } catch (err) {
      setError(
        mode === 'cloud-unlock'
          ? formatFirestoreSyncError(err, 'Incorrect master password. Unable to decrypt vault.')
          : 'Incorrect master password. Unable to decrypt vault.'
      );
      triggerShake();
    } finally {
      setBusy(false);
    }
  };

  const handleBiometricClick = async () => {
    setError(null);
    setBusy(true);
    try {
      await onUnlockWithBiometrics();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Biometric verification failed. Use your master password instead.'
      );
      triggerShake();
    } finally {
      setBusy(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!isValidVaultEnvelope(parsed)) {
        setError('Selected file is not a valid CipherBox encrypted backup.');
        return;
      }
      setRestoreEnvelope(parsed);
      setRestoreFileName(file.name);
      setRestorePassword('');
    } catch {
      setError('Unable to read backup file. Make sure it is a valid .cipherbox JSON file.');
    }
  };

  const handleRestoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreEnvelope) return;
    setError(null);
    setBusy(true);
    try {
      await onRestoreEnvelope(restoreEnvelope, restorePassword);
      setRestoreEnvelope(null);
      setRestorePassword('');
    } catch {
      setError('Incorrect backup password or corrupted backup file.');
      triggerShake();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    setBusy(true);
    try {
      await onResetVault();
      setShowResetConfirm(false);
      setPassword('');
      setError(null);
    } finally {
      setBusy(false);
    }
  };

  const isLoading = busy || syncBusy;

  const inputClass =
    'w-full min-h-[48px] rounded-xl bg-white dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/20';

  return (
    <div className="min-h-[100dvh] w-full bg-white dark:bg-[#090B0E] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-4 px-5 sm:px-8 py-4 pt-safe">
        <BrandLogo showSubtitle />
        <PWAInstallButton compact />
      </header>

      <main className="flex-1 flex items-center justify-center px-5 pb-12 pt-4">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-5 text-center lg:text-left">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance leading-tight">
              {mode === 'cloud-unlock'
                ? 'Synced vault found. Enter your master password.'
                : mode === 'setup'
                ? 'Your private vault, encrypted & sealed.'
                : 'Unlock your encrypted vault.'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-md mx-auto lg:mx-0">
              {mode === 'cloud-unlock'
                ? 'Only encrypted ciphertext is stored in the cloud. Your master password decrypts credentials locally on this device.'
                : mode === 'setup'
                ? 'Every login, old password, and security answer is encrypted on-device with AES-256-GCM before saving locally.'
                : 'Credentials stay encrypted at rest on this device and are unlocked only with your master password or biometrics.'}
            </p>

            <div className="pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                AES-256-GCM
              </span>
              <span aria-hidden="true">·</span>
              <span>PBKDF2 600k rounds</span>
              <span aria-hidden="true">·</span>
              <span>Offline-ready</span>
            </div>

            {mode === 'unlock' && lastUpdatedAt && (
              <p className="hidden lg:block text-xs text-slate-500 font-mono tabular-nums pt-2">
                Last encrypted save: {new Date(lastUpdatedAt).toLocaleString()}
              </p>
            )}
          </div>

          <div className="lg:col-span-6 w-full max-w-md mx-auto">
            <div
              className={`rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] p-6 sm:p-7 ${
                shake ? 'animate-shake' : ''
              }`}
            >
              {restoreEnvelope ? (
                <form onSubmit={(e) => void handleRestoreSubmit(e)} className="space-y-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                      Restore Encrypted Backup
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 break-all">
                      {restoreFileName} · {restoreEnvelope.kdf}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="restore-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Backup Master Password
                    </label>
                    <input
                      id="restore-password"
                      type={showPassword ? 'text' : 'password'}
                      value={restorePassword}
                      onChange={(e) => setRestorePassword(e.target.value)}
                      autoFocus
                      placeholder="Enter password used for this backup"
                      className={inputClass}
                    />
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRestoreEnvelope(null);
                        setError(null);
                      }}
                      className="flex-1 min-h-[46px] rounded-xl bg-slate-200/80 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isLoading || !restorePassword}
                      className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isLoading ? 'Decrypting…' : 'Restore Vault'}
                    </button>
                  </div>
                </form>
              ) : mode === 'setup' ? (
                <div className="space-y-4">
                  <form onSubmit={(e) => void handleSetupSubmit(e)} className="space-y-4">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                        Create Master Password
                      </h2>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        No server stores your master password. Keep it safe or maintain an offline backup.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="setup-master-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Master Password
                      </label>
                      <div className="relative">
                        <input
                          id="setup-master-password"
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          autoComplete="new-password"
                          placeholder="Minimum 8 characters"
                          className={`${inputClass} pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-0 top-0 bottom-0 w-12 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <div className="pt-1">
                        <StrengthMeter password={password} />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="confirm-master-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Confirm Master Password
                      </label>
                      <input
                        id="confirm-master-password"
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Re-enter master password"
                        className={inputClass}
                      />
                    </div>

                    {biometricAvailability.supported && (
                      <label className="flex items-start gap-3 pt-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={wantBiometrics}
                          onChange={(e) => setWantBiometrics(e.target.checked)}
                          className="mt-1 h-4 w-4 rounded accent-emerald-600 dark:accent-emerald-500"
                        />
                        <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          Enable <strong className="text-slate-900 dark:text-slate-100">{biometricAvailability.label}</strong> for quick unlock on this device
                        </span>
                      </label>
                    )}

                    {error && (
                      <div className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full min-h-[48px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{isLoading ? 'Encrypting Vault…' : 'Create Vault'}</span>
                    </button>

                    <div className="pt-2 border-t border-slate-200 dark:border-white/[0.07] text-center">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Restore from Backup File (.cipherbox)</span>
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="space-y-4">
                  {mode === 'cloud-unlock' && authUser && (
                    <div className="pb-3 border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-2 text-xs">
                      <span className="text-emerald-700 dark:text-emerald-300 truncate">
                        Synced: {authUser.email}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onSignOutGoogle()}
                        className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer shrink-0"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  )}

                  {mode === 'cloud-unlock' && remoteMeta && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Found your encrypted {remoteMeta.cipher} vault ({remoteMeta.iterations.toLocaleString()} PBKDF2 rounds). Enter your master password to decrypt and save a local offline copy.
                    </p>
                  )}

                  <form onSubmit={(e) => void handleUnlockSubmit(e)} className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="unlock-master-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Master Password
                      </label>
                      <div className="relative">
                        <input
                          id="unlock-master-password"
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          autoComplete="current-password"
                          autoFocus={mode === 'cloud-unlock' || !biometricRecord}
                          placeholder="Enter master password"
                          className={`${inputClass} pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-0 top-0 bottom-0 w-12 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {error && (
                      <div className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full min-h-[48px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Lock className="w-4 h-4" />
                      <span>
                        {isLoading
                          ? 'Decrypting…'
                          : mode === 'cloud-unlock'
                          ? 'Decrypt & Sync Vault'
                          : 'Unlock Vault'}
                      </span>
                    </button>
                  </form>

                  {mode === 'unlock' && biometricRecord && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => void handleBiometricClick()}
                      className="w-full min-h-[48px] rounded-xl bg-white dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.09] border border-slate-300 dark:border-white/[0.09] text-slate-900 dark:text-slate-100 text-sm font-medium transition-colors cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50"
                    >
                      <Fingerprint className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      <span>Unlock with {biometricRecord.deviceLabel}</span>
                    </button>
                  )}

                  <div className="pt-2 border-t border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Restore Backup</span>
                    </button>
                    {mode === 'unlock' && (
                      <button
                        type="button"
                        onClick={() => setShowResetConfirm(true)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Local</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".cipherbox,.json,application/json"
                onChange={(e) => void handleBackupFileSelected(e)}
                className="hidden"
              />
            </div>

            {showResetConfirm && (
              <div className="mt-4 rounded-2xl bg-rose-50 dark:bg-[#161215] border border-rose-200 dark:border-rose-500/30 p-5 space-y-3">
                <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                  Erase local vault permanently?
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  This deletes all encrypted credentials and local snapshots stored on this device. Cloud-synced copies remain safe until erased inside Settings.
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm(false)}
                    className="flex-1 min-h-[42px] rounded-xl bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-transparent text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void handleConfirmReset()}
                    className="flex-1 min-h-[42px] rounded-xl bg-rose-600 dark:bg-rose-500 text-white text-xs font-semibold hover:bg-rose-700 dark:hover:bg-rose-400 cursor-pointer"
                  >
                    Erase Local Copy
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
