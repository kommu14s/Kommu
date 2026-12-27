export type CredentialCategory =
  | 'Logins'
  | 'Banking'
  | 'Work'
  | 'Identity'
  | 'Wi-Fi & Devices'
  | 'Other';

export const CREDENTIAL_CATEGORIES: CredentialCategory[] = [
  'Logins',
  'Banking',
  'Work',
  'Identity',
  'Wi-Fi & Devices',
  'Other',
];

export interface OldPasswordRecord {
  id: string;
  value: string;
  changedAt: string;
}

export interface SecurityQuestion {
  id: string;
  question: string;
  answer: string;
}

export interface CredentialEntry {
  id: string;
  title: string;
  category: CredentialCategory;
  username: string;
  password: string;
  url?: string;
  notes?: string;
  favorite: boolean;
  oldPasswords: OldPasswordRecord[];
  securityQuestions: SecurityQuestion[];
  createdAt: string;
  updatedAt: string;
  passwordChangedAt: string;
}

export interface VaultSettings {
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  biometricsEnabled: boolean;
  autoSnapshotEnabled: boolean;
  lastBackupAt?: string;
}

export const DEFAULT_VAULT_SETTINGS: VaultSettings = {
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  biometricsEnabled: false,
  autoSnapshotEnabled: true,
};

export interface VaultPayload {
  vaultId: string;
  entries: CredentialEntry[];
  settings: VaultSettings;
  createdAt: string;
  updatedAt: string;
}

export interface VaultEnvelope {
  format: 'cipherbox-vault';
  version: 1;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
  updatedAt: string;
}

export interface LocalBackupSnapshot {
  id: string;
  label: string;
  createdAt: string;
  reason: 'manual' | 'auto-edit' | 'pre-import' | 'password-change';
  envelope: VaultEnvelope;
  sizeBytes: number;
}

export interface BiometricRecord {
  credentialId: string; // base64
  prfEnabled: boolean;
  prfSalt: string; // base64
  wrappedVaultKeyIv: string; // base64
  wrappedVaultKeyCipher: string; // base64
  wrappingKey?: CryptoKey; // non-extractable AES-GCM CryptoKey stored in IndexedDB when PRF is unavailable
  createdAt: string;
  deviceLabel: string;
}

export type AppView = 'vault' | 'generator' | 'backups' | 'settings';
export type VaultFilter = 'all' | 'favorites' | 'weak' | 'reused' | 'old' | CredentialCategory;
