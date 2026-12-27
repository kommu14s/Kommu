import React, { useState } from 'react';
import {
  X,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Star,
  Wand2,
  History,
  HelpCircle,
} from 'lucide-react';
import {
  CREDENTIAL_CATEGORIES,
  type CredentialCategory,
  type CredentialEntry,
  type OldPasswordRecord,
  type SecurityQuestion,
} from '../types/vault';
import { generateId } from '../crypto/vaultCrypto';
import { DEFAULT_GENERATOR_OPTIONS, generatePassword } from '../utils/passwordGenerator';
import { StrengthMeter } from './StrengthMeter';
import { PasswordGeneratorView } from './PasswordGeneratorView';

interface CredentialEditorModalProps {
  existing?: CredentialEntry | null;
  onSave: (entry: CredentialEntry) => Promise<void>;
  onClose: () => void;
  onCopySecret: (value: string, label: string) => void;
}

const COMMON_QUESTIONS = [
  "What was your first pet's name?",
  "What is your mother's maiden name?",
  'In what city were you born?',
  'What was the name of your first school?',
  'What was your first car model?',
  "What is your oldest sibling's middle name?",
];

export const CredentialEditorModal: React.FC<CredentialEditorModalProps> = ({
  existing,
  onSave,
  onClose,
  onCopySecret,
}) => {
  const [title, setTitle] = useState(existing?.title ?? '');
  const [category, setCategory] = useState<CredentialCategory>(existing?.category ?? 'Logins');
  const [username, setUsername] = useState(existing?.username ?? '');
  const [password, setPassword] = useState(existing?.password ?? '');
  const [url, setUrl] = useState(existing?.url ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [favorite, setFavorite] = useState(existing?.favorite ?? false);
  const [showPassword, setShowPassword] = useState(!existing);
  const [showGenerator, setShowGenerator] = useState(false);

  const [oldPasswords, setOldPasswords] = useState<OldPasswordRecord[]>(
    existing?.oldPasswords ? [...existing.oldPasswords] : []
  );
  const [newOldPwValue, setNewOldPwValue] = useState('');
  const [newOldPwDate, setNewOldPwDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [securityQuestions, setSecurityQuestions] = useState<SecurityQuestion[]>(
    existing?.securityQuestions ? existing.securityQuestions.map((q) => ({ ...q })) : []
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQuickGenerate = () => {
    const pw = generatePassword(DEFAULT_GENERATOR_OPTIONS);
    setPassword(pw);
    setShowPassword(true);
  };

  const handleAddOldPassword = () => {
    const trimmed = newOldPwValue.trim();
    if (!trimmed) return;
    setOldPasswords((prev) => [
      {
        id: generateId(),
        value: trimmed,
        changedAt: newOldPwDate ? `${newOldPwDate}T12:00:00.000Z` : new Date().toISOString(),
      },
      ...prev,
    ]);
    setNewOldPwValue('');
  };

  const handleAddSecurityQuestion = (preset = '') => {
    setSecurityQuestions((prev) => [
      ...prev,
      { id: generateId(), question: preset, answer: '' },
    ]);
  };

  const updateSecurityQuestion = (id: string, field: 'question' | 'answer', value: string) => {
    setSecurityQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, [field]: value } : q))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Please enter a title or account name.');
      return;
    }

    const now = new Date().toISOString();
    let updatedOldPasswords = [...oldPasswords];
    let passwordChangedAt = existing?.passwordChangedAt ?? now;

    if (
      existing &&
      existing.password &&
      existing.password !== password &&
      !updatedOldPasswords.some((o) => o.value === existing.password)
    ) {
      updatedOldPasswords = [
        {
          id: generateId(),
          value: existing.password,
          changedAt: now,
        },
        ...updatedOldPasswords,
      ];
      passwordChangedAt = now;
    } else if (existing && existing.password !== password) {
      passwordChangedAt = now;
    }

    const cleanedQuestions = securityQuestions
      .map((q) => ({ ...q, question: q.question.trim(), answer: q.answer.trim() }))
      .filter((q) => q.question.length > 0 || q.answer.length > 0);

    const record: CredentialEntry = {
      id: existing?.id ?? generateId(),
      title: title.trim(),
      category,
      username: username.trim(),
      password,
      url: url.trim() || undefined,
      notes: notes.trim() || undefined,
      favorite,
      oldPasswords: updatedOldPasswords,
      securityQuestions: cleanedQuestions,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      passwordChangedAt,
    };

    setSaving(true);
    try {
      await onSave(record);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save credential.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[46px] rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/20';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.1] shadow-2xl animate-sheet-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 sm:px-6 pt-3 pb-4 border-b border-slate-200 dark:border-white/[0.07]">
          <div className="w-10 h-1 bg-slate-300 dark:bg-white/15 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              {existing ? 'Edit Credential' : 'New Credential'}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFavorite((f) => !f)}
                aria-label={favorite ? 'Remove favorite' : 'Mark favorite'}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  favorite
                    ? 'text-amber-500 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Star className={`w-5 h-5 ${favorite ? 'fill-amber-400' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close editor"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        <form
          id="credential-editor-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="cred-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Title / Service
              </label>
              <input
                id="cred-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Primary Email, Chase Bank"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cred-category" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category
              </label>
              <select
                id="cred-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CredentialCategory)}
                className="w-full min-h-[46px] rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70"
              >
                {CREDENTIAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} className="bg-white dark:bg-[#11151B]">
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cred-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              User ID / Email / Login Handle
            </label>
            <input
              id="cred-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="name@example.com or user_id"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="cred-password" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Current Password
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleQuickGenerate}
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline transition-colors cursor-pointer"
                >
                  Quick generate
                </button>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setShowGenerator((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{showGenerator ? 'Hide options' : 'Customize'}</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                id="cred-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                placeholder="Enter or generate a strong password"
                className={`${inputClass} pr-12 font-mono min-h-[48px]`}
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

            <StrengthMeter password={password} />

            {existing && existing.password && existing.password !== password && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400/90">
                Your previous password will be automatically archived in Old Passwords when you save.
              </p>
            )}

            {showGenerator && (
              <div className="pt-2">
                <PasswordGeneratorView
                  embedded
                  onCopySecret={onCopySecret}
                  onUsePassword={(pw) => {
                    setPassword(pw);
                    setShowPassword(true);
                    setShowGenerator(false);
                  }}
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cred-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Website URL (optional)
            </label>
            <input
              id="cred-url"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="https://example.com"
              className={inputClass}
            />
          </div>

          {/* Old Passwords */}
          <div className="border-t border-slate-200 dark:border-white/[0.07] pt-5 space-y-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Old Passwords ({oldPasswords.length})
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Keep previously used passwords for recovery checks or record compliance.
            </p>

            {oldPasswords.length > 0 && (
              <div className="divide-y divide-slate-200 dark:divide-white/[0.06] rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-200 dark:border-white/[0.08]">
                {oldPasswords.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate">{item.value}</p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        Archived {item.changedAt.slice(0, 10)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setOldPasswords((prev) => prev.filter((p) => p.id !== item.id))
                      }
                      aria-label="Remove old password"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newOldPwValue}
                onChange={(e) => setNewOldPwValue(e.target.value)}
                placeholder="Manually add an old password…"
                className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.09] px-3.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/60"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={newOldPwDate}
                  onChange={(e) => setNewOldPwDate(e.target.value)}
                  className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.09] px-3 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/60"
                />
                <button
                  type="button"
                  onClick={handleAddOldPassword}
                  disabled={!newOldPwValue.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-200/80 dark:bg-white/[0.07] text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/[0.12] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Security Questions */}
          <div className="border-t border-slate-200 dark:border-white/[0.07] pt-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Security Questions ({securityQuestions.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => handleAddSecurityQuestion()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-emerald-50 dark:bg-white/[0.06] hover:bg-emerald-100 dark:hover:bg-white/[0.1] text-xs font-medium text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Question</span>
              </button>
            </div>

            {securityQuestions.length === 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-500">
                  Add recovery Q&amp;A pairs encrypted alongside this login. Quick templates:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_QUESTIONS.slice(0, 3).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleAddSecurityQuestion(q)}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200 dark:border-white/[0.07] text-xs text-slate-700 dark:text-slate-300 transition-colors cursor-pointer text-left"
                    >
                      + {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {securityQuestions.map((sq, idx) => (
                  <div
                    key={sq.id}
                    className="rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-200 dark:border-white/[0.08] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        Question {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSecurityQuestions((prev) => prev.filter((item) => item.id !== sq.id))
                        }
                        aria-label="Delete security question"
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      list="common-sec-questions"
                      value={sq.question}
                      onChange={(e) => updateSecurityQuestion(sq.id, 'question', e.target.value)}
                      placeholder="Enter security question"
                      className="w-full min-h-[42px] rounded-lg bg-white dark:bg-[#11151B] border border-slate-300 dark:border-white/[0.08] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/60"
                    />
                    <input
                      type="text"
                      value={sq.answer}
                      onChange={(e) => updateSecurityQuestion(sq.id, 'answer', e.target.value)}
                      placeholder="Encrypted answer"
                      className="w-full min-h-[42px] rounded-lg bg-white dark:bg-[#11151B] border border-slate-300 dark:border-white/[0.08] px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/60"
                    />
                  </div>
                ))}
              </div>
            )}

            <datalist id="common-sec-questions">
              {COMMON_QUESTIONS.map((q) => (
                <option key={q} value={q} />
              ))}
            </datalist>
          </div>

          <div className="border-t border-slate-200 dark:border-white/[0.07] pt-5 space-y-1.5">
            <label htmlFor="cred-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Private Notes (optional)
            </label>
            <textarea
              id="cred-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="PIN codes, backup codes, account IDs, or recovery notes…"
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-300 dark:border-white/[0.1] px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/20 resize-y"
            />
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        </form>

        <div className="shrink-0 px-5 sm:px-6 py-4 pb-safe border-t border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[#11151B] flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[48px] rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="credential-editor-form"
            disabled={saving}
            className="flex-1 min-h-[48px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {saving ? 'Encrypting…' : existing ? 'Save Changes' : 'Save Credential'}
          </button>
        </div>
      </div>
    </div>
  );
};
