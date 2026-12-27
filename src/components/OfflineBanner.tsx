import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-5 left-4 right-4 lg:right-auto z-40 inline-flex items-center justify-center lg:justify-start gap-2 rounded-xl bg-amber-50 dark:bg-[#1A2029] border border-amber-300 dark:border-amber-500/30 px-3.5 py-2 text-xs font-medium text-amber-800 dark:text-amber-300 shadow-lg shadow-slate-900/10 dark:shadow-black/40 no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode · Local vault ready on device</span>
    </div>
  );
};
