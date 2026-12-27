export interface AppVersionEntry {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

export const APP_VERSION = '1.5.2';
export const APP_RELEASE_DATE = '2026-12-26';

/**
 * Single source of truth for version history (newest first).
 * Bump APP_VERSION, package.json version, and public/version.json together
 * on every release so in-place upgrades clearly show what changed.
 */
export const VERSION_HISTORY: AppVersionEntry[] = [
  {
    version: '1.5.2',
    date: '2026-12-26',
    title: 'Automatic Upgrade Prompt on Open',
    highlights: [
      'Automatically checks for new versions when the app opens or returns to the foreground.',
      'Prompts you with an Accept & Upgrade dialog showing the version change and new features before upgrading in place.',
      'Shows a one-time summary notice after upgrading to confirm the new version installed.',
    ],
  },
  {
    version: '1.5.1',
    date: '2026-12-26',
    title: 'Firebase Auth Stability Fix',
    highlights: [
      'Switched Firebase Auth away from lock-prone IndexedDB persistence to localStorage with in-memory fallback to prevent DB_TIMEOUT (auth/internal-error).',
      'Added automatic retry and friendly error messaging if browser storage times out during Google Sign-In.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-26',
    title: 'In-Place Upgrades & Version History',
    highlights: [
      'Locked a single app identity so new updates upgrade the existing installed app in place instead of creating separate copies.',
      'Added an in-app update prompt with one-tap upgrade and automatic cleanup of old cached versions.',
      'Added a Version History log in Settings with Check for Updates and release notes for every version.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-26',
    title: 'Cleaner Startup & Brand Refinement',
    highlights: [
      'Removed the Sync Vault prompt and status bar from the startup/lock screen and empty home screen (sync remains in Settings).',
      'Refined the KOMMU / Cipher Vault header lockup and updated favicon and iOS/Android app icons.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-26',
    title: 'Sync Permission Fixes & Password Hint Clarity',
    highlights: [
      'Fixed Firestore security rules and write checks causing "Missing or insufficient permissions" sync errors.',
      'Added clear, human-readable sync error messages and clarified the 8-character minimum master password requirement.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-21',
    title: 'White Default Theme & Appearance Switcher',
    highlights: [
      'Changed the default app background from dark to crisp white with high-contrast light and dark modes across all screens.',
      'Added a persistent Light / Dark appearance toggle in Settings and synced mobile status bar colors.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-21',
    title: 'Cross-Device Encrypted Sync',
    highlights: [
      'Added optional zero-knowledge cross-device sync between mobile and desktop using Google Sign-In and encrypted ciphertext.',
      'Added offline write queuing, conflict-safe merging, and master password rotation sync.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-21',
    title: 'Initial Offline Encrypted Vault',
    highlights: [
      'On-device AES-256-GCM encryption with PBKDF2-SHA256 (600,000 rounds) and WebAuthn biometric unlock.',
      'Credential storage with old password history, security questions, password/passphrase generator, local snapshots, CSV/JSON backups, and printable emergency sheet.',
    ],
  },
];
