import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  Archive,
  FileSpreadsheet,
  FileJson,
  Printer,
  Trash2,
  RotateCcw,
  Lock,
  AlertTriangle,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { CredentialEntry, LocalBackupSnapshot, VaultEnvelope } from '../types/vault';
import {
  exportEncryptedBackupFile,
  exportPlaintextCSV,
  exportPlaintextJSON,
  formatBytes,
  formatRelativeDate,
  importCredentialsFromCSV,
} from '../utils/exportImport';
import { isValidVaultEnvelope } from '../crypto/vaultCrypto';

interface BackupExportViewProps {
  entries: CredentialEntry[];
  envelope: VaultEnvelope | null;
  snapshots: LocalBackupSnapshot[];
  lastBackupAt?: string;
  onCreateSnapshot: (label: string) => Promise<void>;
  onRestoreSnapshot: (snapshot: LocalBackupSnapshot, password: string) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
  onExportEncryptedWithPassword: (customPassword?: string) => Promise<void>;
  onImportEncryptedBackup: (
    importedEnvelope: VaultEnvelope,
    password: string,
    mode: 'merge' | 'replace'
  ) => Promise<number>;
  onImportCSVEntries: (entries: CredentialEntry[]) => Promise<void>;
  onVerifyMasterPassword: (password: string) => Promise<boolean>;
  onPrintEmergencySheet: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

type PendingSensitiveExport = 'csv' | 'json' | 'print' | null;

export const BackupExportView: React.FC<BackupExportViewProps> = ({
  entries,
  snapshots,
  lastBackupAt,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onExportEncryptedWithPassword,
  onImportEncryptedBackup,
  onImportCSVEntries,
  onVerifyMasterPassword,
  onPrintEmergencySheet,
  onNotify,
}) => {
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [customBackupPw, setCustomBackupPw] = useState('');
  const [useCustomPw, setUseCustomPw] = useState(false);
  const [busy, setBusy] = useState(false);

  const [pendingImportEnv, setPendingImportEnv] = useState<VaultEnvelope | null>(null);
  const [pendingImportName, setPendingImportName] = useState('');
  const [importPassword, setImportPassword] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  const [pendingSnapshot, setPendingSnapshot] = useState<LocalBackupSnapshot | null>(null);
  const [snapshotRestorePw, setSnapshotRestorePw] = useState('');

  const [pendingExport, setPendingExport] = useState<PendingSensitiveExport>(null);
  const [verifyPw, setVerifyPw] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const encFileRef = useRef<HTMLInputElement | null>(null);
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  const handleManualSnapshot = async () => {
    setBusy(true);
    try {
      await onCreateSnapshot(snapshotLabel.trim() || `Manual backup (${entries.length} items)`);
      setSnapshotLabel('');
      onNotify('Encrypted local snapshot saved to device storage.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create snapshot.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadEncrypted = async () => {
    if (useCustomPw && customBackupPw.length < 8) {
      onNotify('Custom backup password must be at least 8 characters.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onExportEncryptedWithPassword(useCustomPw ? customBackupPw : undefined);
      setCustomBackupPw('');
      setUseCustomPw(false);
      onNotify('Encrypted .cipherbox backup downloaded.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup export failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEncFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!isValidVaultEnvelope(parsed)) {
        onNotify('Invalid .cipherbox backup file.', 'error');
        return;
      }
      setPendingImportEnv(parsed);
      setPendingImportName(file.name);
      setImportPassword('');
      setImportMode('merge');
    } catch {
      onNotify('Could not read the selected backup file.', 'error');
    }
  };

  const handleConfirmImportEncrypted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingImportEnv) return;
    setBusy(true);
    try {
      const count = await onImportEncryptedBackup(pendingImportEnv, importPassword, importMode);
      setPendingImportEnv(null);
      setImportPassword('');
      onNotify(`Restored ${count} encrypted credential${count === 1 ? '' : 's'}.`);
    } catch {
      onNotify('Incorrect backup password or corrupted file.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = importCredentialsFromCSV(text);
      await onImportCSVEntries(parsed);
      onNotify(`Imported ${parsed.length} credential${parsed.length === 1 ? '' : 's'} into encrypted vault.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'CSV import failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestoreSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSnapshot) return;
    setBusy(true);
    try {
      await onRestoreSnapshot(pendingSnapshot, snapshotRestorePw);
      setPendingSnapshot(null);
      setSnapshotRestorePw('');
      onNotify('Snapshot restored and re-encrypted cleanly.');
    } catch {
      onNotify('Incorrect master password for this snapshot.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSensitiveExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    setBusy(true);
    try {
      const ok = await onVerifyMasterPassword(verifyPw);
      if (!ok) {
        setVerifyError('Incorrect master password.');
        return;
      }
      const action = pendingExport;
      setPendingExport(null);
      setVerifyPw('');
      if (action === 'csv') {
        exportPlaintextCSV(entries);
        onNotify('Plaintext CSV exported. Store it safely and delete when done.');
      } else if (action === 'json') {
        exportPlaintextJSON(entries);
        onNotify('Plaintext JSON exported. Store it safely and delete when done.');
      } else if (action === 'print') {
        onPrintEmergencySheet();
      }
    } finally {
      setBusy(false);
    }
  };

  const cardClass =
    'rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6';
  const inputClass =
    'w-full min-h-[46px] rounded-xl bg-white dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70';

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Backups &amp; Exports
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Keep offline copies on your device, AirDrop, USB drive, or external files alongside encrypted sync.
        </p>
        <p className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
          {lastBackupAt ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Last file backup: {formatRelativeDate(lastBackupAt)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5" />
              No encrypted backup file downloaded yet
            </span>
          )}
        </p>
      </div>

      {/* Encrypted Backup File Section */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Encrypted Vault Backup (.cipherbox)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              Recommended for offline archives and moving between iPhone, Android, and desktop. Protected with AES-256-GCM and PBKDF2-SHA256.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={useCustomPw}
            onChange={(e) => setUseCustomPw(e.target.checked)}
            className="h-4 w-4 rounded accent-emerald-600 dark:accent-emerald-500"
          />
          <span>Protect this backup file with a separate backup passphrase</span>
        </label>

        {useCustomPw && (
          <input
            type="password"
            value={customBackupPw}
            onChange={(e) => setCustomBackupPw(e.target.value)}
            placeholder="Custom backup password (min 8 characters)"
            className={inputClass}
          />
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDownloadEncrypted()}
            className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Download Encrypted Backup</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => encFileRef.current?.click()}
            className="flex-1 min-h-[46px] rounded-xl bg-white dark:bg-white/[0.06] text-slate-800 dark:text-slate-100 text-sm font-medium hover:bg-slate-100 dark:hover:bg-white/[0.11] border border-slate-300 dark:border-white/[0.09] transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Import Backup File</span>
          </button>
        </div>

        <input
          ref={encFileRef}
          type="file"
          accept=".cipherbox,.json,application/json"
          onChange={(e) => void handleEncFileChange(e)}
          className="hidden"
        />
      </section>

      {/* Plaintext Export & CSV Import */}
      <section className={`${cardClass} space-y-4`}>
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Portable Exports &amp; CSV Import
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Plaintext exports include user IDs, passwords, old passwords, and security answers. Your master password is required to unlock export.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/[0.06] border-t border-slate-200 dark:border-white/[0.06]">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Export CSV (Unencrypted)</p>
                <p className="text-xs text-slate-500">Spreadsheet-safe format with old passwords &amp; questions</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setVerifyError(null);
                setVerifyPw('');
                setPendingExport('csv');
              }}
              className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-white/[0.06] border border-slate-300 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.11] text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Export CSV
            </button>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <FileJson className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Export JSON (Unencrypted)</p>
                <p className="text-xs text-slate-500">Structured full backup including timestamps</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setVerifyError(null);
                setVerifyPw('');
                setPendingExport('json');
              }}
              className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-white/[0.06] border border-slate-300 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.11] text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Export JSON
            </button>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Printer className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Print Emergency Sheet</p>
                <p className="text-xs text-slate-500">Paper copy or Save as PDF for offline physical safe</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setVerifyError(null);
                setVerifyPw('');
                setPendingExport('print');
              }}
              className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-white/[0.06] border border-slate-300 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.11] text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Print / PDF
            </button>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Import from CSV</p>
                <p className="text-xs text-slate-500">Import existing logins and encrypt them immediately</p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => csvFileRef.current?.click()}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-transparent hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Import CSV
            </button>
          </div>
        </div>

        <input
          ref={csvFileRef}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void handleCsvFileChange(e)}
          className="hidden"
        />
      </section>

      {/* On-Device Encrypted Snapshots */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-center gap-3">
          <Archive className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              On-Device Encrypted Snapshots ({snapshots.length})
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Saved inside local encrypted browser storage for quick rollback without leaving your device.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            placeholder="Snapshot label (optional, e.g. Before rotation)"
            className="flex-1 min-h-[44px] rounded-xl bg-white dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleManualSnapshot()}
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-white/[0.08] border border-slate-300 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.13] text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Create Snapshot
          </button>
        </div>

        {snapshots.length === 0 ? (
          <p className="text-xs text-slate-500 pt-1">
            No local snapshots yet. Snapshots are created automatically before imports, master password changes, or on demand.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/[0.06] border-t border-slate-200 dark:border-white/[0.06]">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">{snap.label}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {new Date(snap.createdAt).toLocaleString()} · {formatBytes(snap.sizeBytes)} ·{' '}
                    {snap.reason === 'manual' ? 'Manual' : 'Automatic'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => exportEncryptedBackupFile(snap.envelope, snap.reason)}
                    aria-label="Download snapshot"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingSnapshot(snap);
                      setSnapshotRestorePw('');
                    }}
                    className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-transparent text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteSnapshot(snap.id)}
                    aria-label="Delete snapshot"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modals */}
      {pendingImportEnv && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setPendingImportEnv(null)}
        >
          <form
            onSubmit={(e) => void handleConfirmImportEncrypted(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.1] p-6 space-y-4 shadow-2xl animate-sheet-up"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Import Encrypted Backup
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-all">{pendingImportName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPendingImportEnv(null)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Import Mode</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer ${
                    importMode === 'merge'
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-[#0B0E13] border-slate-300 dark:border-white/[0.08] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Merge Entries
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer ${
                    importMode === 'replace'
                      ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-500 dark:border-amber-500/40 text-amber-800 dark:text-amber-300'
                      : 'bg-white dark:bg-[#0B0E13] border-slate-300 dark:border-white/[0.08] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Replace Vault
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="enc-import-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Backup Password
              </label>
              <input
                id="enc-import-pw"
                type="password"
                required
                autoFocus
                value={importPassword}
                onChange={(e) => setImportPassword(e.target.value)}
                placeholder="Password used when creating backup"
                className={inputClass}
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingImportEnv(null)}
                className="flex-1 min-h-[46px] rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !importPassword}
                className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Decrypting…' : 'Decrypt & Import'}
              </button>
            </div>
          </form>
        </div>
      )}

      {pendingSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setPendingSnapshot(null)}
        >
          <form
            onSubmit={(e) => void handleConfirmRestoreSnapshot(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.1] p-6 space-y-4 shadow-2xl animate-sheet-up"
          >
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Restore Local Snapshot
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Restoring &ldquo;{pendingSnapshot.label}&rdquo; saves a rollback snapshot of your current vault first.
            </p>
            <input
              type="password"
              required
              autoFocus
              value={snapshotRestorePw}
              onChange={(e) => setSnapshotRestorePw(e.target.value)}
              placeholder="Master password for that snapshot"
              className={inputClass}
            />
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setPendingSnapshot(null)}
                className="flex-1 min-h-[46px] rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !snapshotRestorePw}
                className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Restoring…' : 'Restore'}
              </button>
            </div>
          </form>
        </div>
      )}

      {pendingExport && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setPendingExport(null)}
        >
          <form
            onSubmit={(e) => void handleConfirmSensitiveExport(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.1] p-6 space-y-4 shadow-2xl animate-sheet-up"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Confirm Unencrypted Export
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  This {pendingExport === 'print' ? 'printable sheet' : pendingExport.toUpperCase()} file will contain readable passwords and security answers. Re-enter your master password to continue.
                </p>
              </div>
            </div>

            <input
              type="password"
              required
              autoFocus
              value={verifyPw}
              onChange={(e) => setVerifyPw(e.target.value)}
              placeholder="Enter master password"
              className={inputClass}
            />
            {verifyError && <p className="text-xs text-rose-600 dark:text-rose-400">{verifyError}</p>}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setPendingExport(null)}
                className="flex-1 min-h-[46px] rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !verifyPw}
                className="flex-1 min-h-[46px] rounded-xl bg-amber-500 text-white dark:text-[#1A1002] text-sm font-semibold hover:bg-amber-600 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Verifying…' : 'Confirm Export'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
