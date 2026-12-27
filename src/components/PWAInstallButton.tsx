import React, { useState } from 'react';
import { Download, Share, PlusSquare, X, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/30 transition-colors cursor-pointer ${
          compact ? 'min-h-[40px] px-3 text-xs font-semibold' : 'min-h-[44px] px-4 text-sm font-semibold'
        } ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS || !compact) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-slate-100 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/[0.09] border border-slate-200 dark:border-white/[0.09] transition-colors cursor-pointer ${
            compact ? 'min-h-[40px] px-3 text-xs font-medium' : 'min-h-[44px] px-4 text-sm font-medium'
          } ${className}`}
        >
          <Smartphone className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{isIOS ? 'Install on iOS' : 'Add to Home Screen'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 dark:bg-black/70 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#11151B] border border-slate-200 dark:border-white/[0.1] p-6 shadow-xl animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 bg-slate-300 dark:bg-white/15 rounded-full mx-auto mb-5 sm:hidden" />
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Install CipherBox on your device
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Run standalone like a native app with complete offline access on iOS and Android.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-5 space-y-4">
                <div className="border-t border-slate-200 dark:border-white/[0.07] pt-4">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    iPhone &amp; iPad (Safari)
                  </p>
                  <ol className="mt-2 space-y-2 text-sm text-slate-700 dark:text-slate-300">
                    <li className="flex items-center gap-2.5">
                      <Share className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Tap the Share button in Safari&apos;s toolbar.</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <PlusSquare className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Scroll down and select &ldquo;Add to Home Screen&rdquo;.</span>
                    </li>
                  </ol>
                </div>

                <div className="border-t border-slate-200 dark:border-white/[0.07] pt-4">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Android (Chrome / Edge)
                  </p>
                  <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
                    Open the browser menu and tap &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[46px] rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#05110C] font-semibold text-sm hover:bg-emerald-700 dark:hover:bg-emerald-400 transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
