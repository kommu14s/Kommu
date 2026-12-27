import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Check,
  Eye,
  EyeOff,
  ExternalLink,
  Pencil,
  Trash2,
  Star,
  AlertTriangle,
  History,
  HelpCircle,
} from 'lucide-react';
import type { CredentialEntry } from '../types/vault';
import { evaluatePasswordStrength } from '../utils/passwordGenerator';
import { formatRelativeDate, sanitizeExternalUrl } from '../utils/exportImport';
import { StrengthMeter } from './StrengthMeter';

interface CredentialDetailPaneProps {
  entry: CredentialEntry;
  isReused: boolean;
  onBack?: () => void;
  onEdit: (entry: CredentialEntry) => void;
  onDelete: (id: string) => Promise<void>;
  onToggleFavorite: (entry: CredentialEntry) => Promise<void>;
  onCopySecret: (value: string, label: string) => void;
}

export const CredentialDetailPane: React.FC<CredentialDetailPaneProps> = ({
  entry,
  isReused,
  onBack,
  onEdit,
  onDelete,
  onToggleFavorite,
  onCopySecret,
}) => {
  const [revealPassword, setRevealPassword] = useState(false);
  const [revealedOldIds, setRevealedOldIds] = useState<Set<string>>(new Set());
  const [revealedQIds, setRevealedQIds] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setRevealPassword(false);
    setRevealedOldIds(new Set());
    setRevealedQIds(new Set());
    setConfirmDelete(false);
    setCopiedKey(null);
  }, [entry.id]);

  const strength = evaluatePasswordStrength(entry.password);
  const safeUrl = sanitizeExternalUrl(entry.url);
  const passwordAgeDays = Math.floor(
    (Date.now() - new Date(entry.passwordChangedAt || entry.updatedAt).getTime()) /
      (1000 * 60 * 60 * 24)
  );
  const isStale = passwordAgeDays > 180;

  const handleCopy = (key: string, value: string, label: string) => {
    onCopySecret(value, label);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
  };

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const monogram = entry.title.trim().slice(0, 2).toUpperCase() || 'CB';

  return (
    <div className="h-full flex flex-col">
      {/* Top Action Header */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-white/[0.07]">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to list"
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {entry.category}
            <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
            Updated {formatRelativeDate(entry.updatedAt)}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void onToggleFavorite(entry)}
            aria-label={entry.favorite ? 'Remove from favorites' : 'Add to favorites'}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
              entry.favorite
                ? 'text-amber-500 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Star className={`w-4.5 h-4.5 ${entry.favorite ? 'fill-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onEdit(entry)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.11] text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-7 pb-28 lg:pb-10">
        {/* Title Lockup */}
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-[#161C24] border border-emerald-200 dark:border-white/[0.1] flex items-center justify-center font-display text-base font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
            {monogram}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {entry.title}
            </h2>
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 hover:underline mt-0.5 truncate max-w-full"
              >
                <span className="truncate">{entry.url}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            )}
          </div>
        </div>

        {/* Security Notices */}
        {(strength.score === 1 || isReused || isStale) && (
          <div className="space-y-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/[0.07] border border-amber-200 dark:border-amber-500/20 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            {isReused && (
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>This password is reused on another vault entry.</span>
              </div>
            )}
            {strength.score === 1 && entry.password && (
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                <span className="text-rose-700 dark:text-rose-200">
                  Weak password ({strength.entropyBits} bits). Consider generating a stronger one.
                </span>
              </div>
            )}
            {isStale && (
              <div className="flex items-center gap-2">
                <History className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Unchanged for {passwordAgeDays} days. Rotating periodically is recommended.</span>
              </div>
            )}
          </div>
        )}

        {/* Primary Credentials Section */}
        <div className="rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.06]">
          <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">User ID / Email</p>
              <p className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 break-all">
                {entry.username || <span className="text-slate-400 dark:text-slate-500 font-sans">Not set</span>}
              </p>
            </div>
            {entry.username && (
              <button
                type="button"
                onClick={() => handleCopy('user', entry.username, 'User ID')}
                aria-label="Copy username"
                className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
              >
                {copiedKey === 'user' ? (
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Password</p>
                <p className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 break-all tracking-wide">
                  {entry.password
                    ? revealPassword
                      ? entry.password
                      : '•'.repeat(Math.min(entry.password.length, 20))
                    : <span className="text-slate-400 dark:text-slate-500 font-sans">Not set</span>}
                </p>
              </div>
              {entry.password && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRevealPassword((v) => !v)}
                    aria-label={revealPassword ? 'Hide password' : 'Reveal password'}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                  >
                    {revealPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy('pw', entry.password, 'Password')}
                    aria-label="Copy password"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-transparent hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                  >
                    {copiedKey === 'pw' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              )}
            </div>
            {entry.password && <StrengthMeter password={entry.password} />}
          </div>
        </div>

        {/* Old Passwords History */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Old Passwords
              <span className="ml-2 text-xs font-mono font-normal text-slate-500">
                {entry.oldPasswords.length}
              </span>
            </h3>
          </div>

          {entry.oldPasswords.length === 0 ? (
            <p className="text-xs text-slate-500">
              No previous passwords recorded yet. Updating this entry&apos;s password archives the previous one automatically.
            </p>
          ) : (
            <div className="rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.06]">
              {entry.oldPasswords.map((old) => {
                const isRevealed = revealedOldIds.has(old.id);
                return (
                  <div key={old.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-sm text-slate-800 dark:text-slate-200 break-all">
                        {isRevealed ? old.value : '•'.repeat(Math.min(old.value.length, 16))}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        Archived {new Date(old.changedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleSet(setRevealedOldIds, old.id)}
                        aria-label={isRevealed ? 'Hide old password' : 'Reveal old password'}
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(`old-${old.id}`, old.value, 'Old password')}
                        aria-label="Copy old password"
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        {copiedKey === `old-${old.id}` ? (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Security Questions */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Security Questions
              <span className="ml-2 text-xs font-mono font-normal text-slate-500">
                {entry.securityQuestions.length}
              </span>
            </h3>
          </div>

          {entry.securityQuestions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No security questions stored for this credential.
            </p>
          ) : (
            <div className="rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.06]">
              {entry.securityQuestions.map((sq) => {
                const isRevealed = revealedQIds.has(sq.id);
                return (
                  <div key={sq.id} className="p-4 space-y-1.5">
                    <p className="text-xs text-slate-600 dark:text-slate-400">{sq.question}</p>
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-mono text-sm text-slate-900 dark:text-slate-100 break-all">
                        {isRevealed ? sq.answer : '•'.repeat(Math.min(Math.max(sq.answer.length, 6), 16))}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleSet(setRevealedQIds, sq.id)}
                          aria-label={isRevealed ? 'Hide answer' : 'Reveal answer'}
                          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`sq-${sq.id}`, sq.answer, 'Security answer')}
                          aria-label="Copy security answer"
                          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          {copiedKey === `sq-${sq.id}` ? (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Notes */}
        {entry.notes && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Notes</h3>
            <div className="rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] p-4 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              {entry.notes}
            </div>
          </section>
        )}

        {/* Metadata Footer + Delete */}
        <div className="pt-4 border-t border-slate-200 dark:border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-slate-500 font-mono tabular-nums space-y-0.5">
            <p>Created {new Date(entry.createdAt).toLocaleDateString()}</p>
            <p>Password changed {new Date(entry.passwordChangedAt || entry.updatedAt).toLocaleDateString()}</p>
          </div>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-transparent hover:border-rose-200 dark:hover:border-rose-500/20 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Credential</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/[0.1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void onDelete(entry.id)}
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 dark:bg-rose-500 text-white text-xs font-semibold hover:bg-rose-700 dark:hover:bg-rose-400 cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
