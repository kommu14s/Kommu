import React from 'react';
import { ArrowUpCircle, CheckCircle2, X } from 'lucide-react';
import type { AppVersionEntry } from '../config/version';

interface UpdatePromptBannerProps {
  visible: boolean;
  currentVersion: string;
  availableVersion: AppVersionEntry | null;
  upgradedNotice: AppVersionEntry | null;
  upgrading: boolean;
  onUpgrade: () => Promise<void>;
  onDismiss: () => void;
  onAcknowledgeUpgraded: () => void;
}

export const UpdatePromptBanner: React.FC<UpdatePromptBannerProps> = ({
  visible,
  currentVersion,
  availableVersion,
  upgradedNotice,
  upgrading,
  onUpgrade,
  onDismiss,
  onAcknowledgeUpgraded,
}) => {
  if (visible) {
    const targetVersion = availableVersion?.version ? `v${availableVersion.version}` : 'new version';

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-dialog-title"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      >
        <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.1] p-6 shadow-2xl space-y-5 animate-sheet-up">
          <div className="w-10 h-1 bg-slate-300 dark:bg-white/15 rounded-full mx-auto -mt-1 sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 flex items-center justify-center shrink-0">
                <ArrowUpCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="min-w-0">
                <h2
                  id="upgrade-dialog-title"
                  className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  New version available
                </h2>
                <p className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  v{currentVersion} &rarr; {targetVersion}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Upgrade later"
              className="min-h-[40px] min-w-[40px] -mt-2 -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Accept to upgrade your existing installed app in place. No separate app will be installed and your encrypted vault remains safe.
          </p>

          {availableVersion && availableVersion.highlights.length > 0 && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B0E13] border border-slate-200 dark:border-white/[0.08] p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                What&apos;s new in {targetVersion}
                {availableVersion.title ? ` · ${availableVersion.title}` : ''}
              </p>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4 leading-relaxed">
                {availableVersion.highlights.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled={upgrading}
              onClick={onDismiss}
              className="sm:flex-1 min-h-[46px] px-4 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-white/[0.1] disabled:opacity-50 cursor-pointer"
            >
              Not Now
            </button>
            <button
              type="button"
              disabled={upgrading}
              onClick={() => void onUpgrade()}
              className="sm:flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <ArrowUpCircle className="w-4 h-4" />
              <span>{upgrading ? 'Upgrading…' : 'Accept & Upgrade'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (upgradedNotice) {
    return (
      <div
        role="status"
        className="fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-40 rounded-2xl bg-white dark:bg-[#11151B] border border-emerald-200 dark:border-emerald-500/35 shadow-xl p-4 space-y-2.5 animate-sheet-up"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Upgraded to v{upgradedNotice.version}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {upgradedNotice.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onAcknowledgeUpgraded}
            aria-label="Close upgraded notice"
            className="min-h-[36px] min-w-[36px] -mt-1 -mr-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {upgradedNotice.highlights.length > 0 && (
          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed">
            {upgradedNotice.highlights.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onAcknowledgeUpgraded}
            className="min-h-[34px] px-3.5 rounded-lg bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-xs font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    );
  }

  return null;
};
