import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Check, RefreshCw, KeyRound } from 'lucide-react';
import {
  DEFAULT_GENERATOR_OPTIONS,
  generatePassword,
  type GeneratorOptions,
} from '../utils/passwordGenerator';
import { StrengthMeter } from './StrengthMeter';

interface PasswordGeneratorViewProps {
  onCopySecret: (value: string, label: string) => void;
  onUsePassword?: (password: string) => void;
  embedded?: boolean;
}

const SEPARATORS: Array<{ value: GeneratorOptions['separator']; label: string }> = [
  { value: '-', label: 'Hyphen (-)' },
  { value: '.', label: 'Dot (.)' },
  { value: '_', label: 'Underscore (_)' },
  { value: ' ', label: 'Space' },
];

export const PasswordGeneratorView: React.FC<PasswordGeneratorViewProps> = ({
  onCopySecret,
  onUsePassword,
  embedded = false,
}) => {
  const [options, setOptions] = useState<GeneratorOptions>(DEFAULT_GENERATOR_OPTIONS);
  const [generated, setGenerated] = useState(() => generatePassword(DEFAULT_GENERATOR_OPTIONS));
  const [copied, setCopied] = useState(false);
  const [sessionHistory, setSessionHistory] = useState<string[]>([]);

  const regenerate = useCallback((nextOpts: GeneratorOptions) => {
    const next = generatePassword(nextOpts);
    setGenerated((prev) => {
      if (prev && prev !== next) {
        setSessionHistory((h) => [prev, ...h.filter((x) => x !== prev)].slice(0, 6));
      }
      return next;
    });
    setCopied(false);
  }, []);

  useEffect(() => {
    regenerate(options);
    // Only re-run when generator settings change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    options.mode,
    options.length,
    options.uppercase,
    options.lowercase,
    options.numbers,
    options.symbols,
    options.excludeAmbiguous,
    options.wordCount,
    options.separator,
    options.capitalizeWords,
    options.includeNumberInPhrase,
  ]);

  const updateOption = <K extends keyof GeneratorOptions>(key: K, value: GeneratorOptions[K]) => {
    setOptions((prev) => {
      const next = { ...prev, [key]: value };
      if (
        next.mode === 'password' &&
        !next.uppercase &&
        !next.lowercase &&
        !next.numbers &&
        !next.symbols
      ) {
        return prev;
      }
      return next;
    });
  };

  const handleCopy = () => {
    onCopySecret(generated, 'Password');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className={embedded ? 'space-y-5' : 'max-w-2xl mx-auto space-y-6'}>
      {!embedded && (
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Password Generator
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Generated locally using your device&apos;s cryptographic random generator. Nothing leaves your screen.
          </p>
        </div>
      )}

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => updateOption('mode', 'password')}
          className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            options.mode === 'password'
              ? 'bg-white dark:bg-[#1D2430] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Random Password
        </button>
        <button
          type="button"
          onClick={() => updateOption('mode', 'passphrase')}
          className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            options.mode === 'passphrase'
              ? 'bg-white dark:bg-[#1D2430] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Passphrase
        </button>
      </div>

      {/* Output Card */}
      <div className="rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="font-mono text-lg sm:text-xl font-medium text-slate-900 dark:text-slate-100 break-all leading-relaxed select-all">
            {generated}
          </div>
          <button
            type="button"
            onClick={() => regenerate(options)}
            aria-label="Generate new password"
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.1] hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        <StrengthMeter password={generated} />

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 min-w-[130px] min-h-[46px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {onUsePassword && (
            <button
              type="button"
              onClick={() => onUsePassword(generated)}
              className="flex-1 min-w-[130px] min-h-[46px] rounded-xl bg-white dark:bg-white/[0.07] text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-white/[0.12] border border-slate-300 dark:border-white/[0.1] transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Use Password</span>
            </button>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-5">
        {options.mode === 'password' ? (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="pw-length" className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Length
                </label>
                <span className="font-mono tabular-nums text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  {options.length} characters
                </span>
              </div>
              <input
                id="pw-length"
                type="range"
                min={8}
                max={64}
                value={options.length}
                onChange={(e) => updateOption('length', Number(e.target.value))}
                className="vault-slider w-full"
              />
              <div className="flex justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                <span>8</span>
                <span>24</span>
                <span>40</span>
                <span>64</span>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-white/[0.06] border-t border-slate-200 dark:border-white/[0.06]">
              {[
                { key: 'uppercase' as const, label: 'Uppercase letters', sample: 'A–Z' },
                { key: 'lowercase' as const, label: 'Lowercase letters', sample: 'a–z' },
                { key: 'numbers' as const, label: 'Numbers', sample: '0–9' },
                { key: 'symbols' as const, label: 'Symbols', sample: '!@#$%…' },
                {
                  key: 'excludeAmbiguous' as const,
                  label: 'Avoid ambiguous characters',
                  sample: '0, O, 1, l, I',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-4 py-3.5 cursor-pointer select-none min-h-[48px]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
                    <span className="text-sm text-slate-800 dark:text-slate-200">{item.label}</span>
                    <span className="text-xs font-mono text-slate-500">{item.sample}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={options[item.key]}
                    onChange={(e) => updateOption(item.key, e.target.checked)}
                    className="h-5 w-5 rounded accent-emerald-600 dark:accent-emerald-500 shrink-0 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="phrase-words" className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Word count
                </label>
                <span className="font-mono tabular-nums text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  {options.wordCount} words
                </span>
              </div>
              <input
                id="phrase-words"
                type="range"
                min={3}
                max={8}
                value={options.wordCount}
                onChange={(e) => updateOption('wordCount', Number(e.target.value))}
                className="vault-slider w-full"
              />
            </div>

            <div className="space-y-2 border-t border-slate-200 dark:border-white/[0.06] pt-4">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">Separator</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SEPARATORS.map((sep) => (
                  <button
                    key={sep.value}
                    type="button"
                    onClick={() => updateOption('separator', sep.value)}
                    className={`min-h-[42px] rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap px-2 ${
                      options.separator === sep.value
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-white dark:bg-[#0B0E13] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {sep.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-white/[0.06] border-t border-slate-200 dark:border-white/[0.06]">
              <label className="flex items-center justify-between py-3.5 cursor-pointer select-none min-h-[48px]">
                <span className="text-sm text-slate-800 dark:text-slate-200">Capitalize each word</span>
                <input
                  type="checkbox"
                  checked={options.capitalizeWords}
                  onChange={(e) => updateOption('capitalizeWords', e.target.checked)}
                  className="h-5 w-5 rounded accent-emerald-600 dark:accent-emerald-500 shrink-0 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between py-3.5 cursor-pointer select-none min-h-[48px]">
                <span className="text-sm text-slate-800 dark:text-slate-200">Include a random number</span>
                <input
                  type="checkbox"
                  checked={options.includeNumberInPhrase}
                  onChange={(e) => updateOption('includeNumberInPhrase', e.target.checked)}
                  className="h-5 w-5 rounded accent-emerald-600 dark:accent-emerald-500 shrink-0 cursor-pointer"
                />
              </label>
            </div>
          </>
        )}
      </div>

      {/* In-Memory Session History */}
      {!embedded && sessionHistory.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
            Generated this session (cleared when locked)
          </h3>
          <div className="rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.06]">
            {sessionHistory.map((item, idx) => (
              <div key={`${idx}-${item}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300 truncate">{item}</span>
                <button
                  type="button"
                  onClick={() => onCopySecret(item, 'Password')}
                  className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-transparent text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.1] shrink-0 cursor-pointer"
                >
                  Copy
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
