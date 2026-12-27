import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { APP_VERSION, VERSION_HISTORY, type AppVersionEntry } from '../config/version';

export type UpdateCheckStatus = 'idle' | 'checking' | 'up-to-date' | 'available' | 'error';

const LAST_SEEN_VERSION_KEY = 'cipherbox_installed_version';
const DISMISSED_VERSION_KEY = 'cipherbox_dismissed_update_version';
const FOREGROUND_CHECK_COOLDOWN_MS = 60_000;

function compareVersions(a: string, b: string): number {
  const partsA = a.replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const partsB = b.replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i++) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function useAppUpdater() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [promptVisible, setPromptVisible] = useState(false);
  const [availableVersion, setAvailableVersion] = useState<AppVersionEntry | null>(null);
  const [upgradedNotice, setUpgradedNotice] = useState<AppVersionEntry | null>(null);
  const [checkStatus, setCheckStatus] = useState<UpdateCheckStatus>('idle');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const lastCheckTsRef = useRef<number>(0);

  const fetchServerVersion = useCallback(async (): Promise<AppVersionEntry | null> => {
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<AppVersionEntry>;
      if (typeof data.version !== 'string' || !data.version.trim()) return null;
      return {
        version: data.version.trim(),
        date: typeof data.date === 'string' ? data.date : '',
        title: typeof data.title === 'string' ? data.title : 'App Update',
        highlights: Array.isArray(data.highlights)
          ? data.highlights.filter((h): h is string => typeof h === 'string')
          : [],
      };
    } catch {
      return null;
    }
  }, []);

  const checkForUpdates = useCallback(
    async (options?: { interactive?: boolean }): Promise<'available' | 'up-to-date' | 'error'> => {
      const interactive = options?.interactive ?? false;
      setCheckStatus('checking');
      lastCheckTsRef.current = Date.now();

      try {
        if (registrationRef.current) {
          await registrationRef.current.update();
        }
        const remote = await fetchServerVersion();
        setLastCheckedAt(new Date().toISOString());

        const remoteIsNewer = remote !== null && compareVersions(remote.version, APP_VERSION) > 0;
        const swWaiting = Boolean(registrationRef.current?.waiting);

        if (remoteIsNewer || swWaiting) {
          if (remote) {
            setAvailableVersion(remote);
          }
          setUpdateAvailable(true);
          setCheckStatus('available');

          // Show the prompt automatically on open unless user dismissed this exact version in this session
          const dismissedVer = sessionStorage.getItem(DISMISSED_VERSION_KEY);
          const targetVer = remote?.version ?? 'waiting';
          if (interactive || dismissedVer !== targetVer) {
            setPromptVisible(true);
          }
          return 'available';
        }

        setUpdateAvailable(false);
        setPromptVisible(false);
        setCheckStatus('up-to-date');
        return 'up-to-date';
      } catch {
        setCheckStatus('error');
        return 'error';
      }
    },
    [fetchServerVersion]
  );

  // Detect if the app was just opened on a newer version than previously recorded
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LAST_SEEN_VERSION_KEY);
      if (!stored) {
        localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
      } else if (compareVersions(APP_VERSION, stored) > 0) {
        const currentEntry =
          VERSION_HISTORY.find((entry) => entry.version === APP_VERSION) ?? VERSION_HISTORY[0];
        if (currentEntry) {
          setUpgradedNotice(currentEntry);
        }
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, []);

  // Register SW and automatically check for version changes when opened or brought to foreground
  useEffect(() => {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setUpdateAvailable(true);
        setCheckStatus('available');
        void fetchServerVersion().then((remote) => {
          if (remote) {
            setAvailableVersion(remote);
          }
          const dismissedVer = sessionStorage.getItem(DISMISSED_VERSION_KEY);
          const targetVer = remote?.version ?? 'waiting';
          if (dismissedVer !== targetVer) {
            setPromptVisible(true);
          }
        });
      },
      onRegisteredSW(_swUrl, registration) {
        registrationRef.current = registration ?? null;
        if (registration?.waiting) {
          setUpdateAvailable(true);
          setCheckStatus('available');
          setPromptVisible(true);
        }
        if (navigator.onLine) {
          void checkForUpdates({ interactive: false });
        }
      },
    });
    updateSWRef.current = updateSW;

    // Also run version check right away on mount (handles cases where SW registration lags or isn't supported)
    if (navigator.onLine) {
      void checkForUpdates({ interactive: false });
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (Date.now() - lastCheckTsRef.current < FOREGROUND_CHECK_COOLDOWN_MS) return;
      void checkForUpdates({ interactive: false });
    };

    const handleOnline = () => {
      void checkForUpdates({ interactive: false });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [checkForUpdates, fetchServerVersion]);

  const applyUpgrade = useCallback(async () => {
    setUpgrading(true);
    try {
      sessionStorage.removeItem(DISMISSED_VERSION_KEY);
      if (availableVersion?.version) {
        localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
      }
      if (updateSWRef.current) {
        await updateSWRef.current(true);
      }
      // Fallback reload so the browser pulls the newest bundle even when SW was already updated
      window.setTimeout(() => {
        window.location.reload();
      }, 1200);
    } catch {
      window.location.reload();
    }
  }, [availableVersion?.version]);

  const dismissUpdate = useCallback(() => {
    try {
      sessionStorage.setItem(DISMISSED_VERSION_KEY, availableVersion?.version ?? 'waiting');
    } catch {
      // Ignore storage errors
    }
    setPromptVisible(false);
  }, [availableVersion?.version]);

  const acknowledgeUpgraded = useCallback(() => {
    try {
      localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
    } catch {
      // Ignore storage errors
    }
    setUpgradedNotice(null);
  }, []);

  return {
    currentVersion: APP_VERSION,
    updateAvailable,
    promptVisible,
    availableVersion,
    upgradedNotice,
    checkStatus,
    lastCheckedAt,
    upgrading,
    checkForUpdates: () => checkForUpdates({ interactive: true }),
    applyUpgrade,
    dismissUpdate,
    acknowledgeUpgraded,
  };
}
