import {
  deriveKeyFromPrfOutput,
  fromBase64,
  toBase64,
  unwrapVaultKey,
  wrapVaultKey,
} from './vaultCrypto';
import type { BiometricRecord } from '../types/vault';

export interface BiometricAvailability {
  supported: boolean;
  label: string;
  reason?: string;
}

export function detectDeviceBiometricLabel(): string {
  if (typeof navigator === 'undefined') return 'Device Biometrics';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'Face ID / Touch ID';
  if (/android/.test(ua)) return 'Fingerprint / Face Unlock';
  if (/macintosh|mac os x/.test(ua)) return 'Touch ID';
  if (/windows/.test(ua)) return 'Windows Hello';
  return 'Device Biometrics';
}

export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  const label = detectDeviceBiometricLabel();

  if (
    typeof window === 'undefined' ||
    typeof PublicKeyCredential === 'undefined' ||
    typeof navigator.credentials === 'undefined'
  ) {
    return {
      supported: false,
      label,
      reason: 'This browser does not support device biometrics (WebAuthn).',
    };
  }

  try {
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        label,
        reason: 'No built-in biometric sensor or screen lock authenticator was detected on this device.',
      };
    }
    return { supported: true, label };
  } catch {
    return {
      supported: false,
      label,
      reason: 'Biometrics are unavailable in this browsing context.',
    };
  }
}

interface PrfExtensionResults {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
}

/**
 * Registers a local platform passkey (Face ID / Touch ID / Android Fingerprint)
 * and wraps the active in-memory Vault AES-256-GCM key.
 */
export async function enableBiometricUnlock(
  vaultKey: CryptoKey,
  vaultId: string
): Promise<BiometricRecord> {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const prfSalt = crypto.getRandomValues(new Uint8Array(32));
  const userId = new TextEncoder().encode(vaultId.slice(0, 32));

  const creationOptions = {
    challenge,
    rp: {
      name: 'CipherBox Vault',
    },
    user: {
      id: userId,
      name: 'local-vault-owner',
      displayName: 'CipherBox Owner',
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' as const },
      { alg: -257, type: 'public-key' as const },
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform' as const,
      userVerification: 'required' as const,
      residentKey: 'preferred' as const,
    },
    timeout: 60000,
    attestation: 'none' as const,
    extensions: {
      prf: {
        eval: {
          first: prfSalt,
        },
      },
    },
  } as unknown as PublicKeyCredentialCreationOptions;

  const credential = (await navigator.credentials.create({
    publicKey: creationOptions,
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric registration was cancelled.');
  }

  const extResults = (credential.getClientExtensionResults?.() ?? {}) as PrfExtensionResults;
  const prfOutput = extResults.prf?.results?.first;

  let wrapped: { iv: string; cipher: string };
  let prfEnabled = false;
  let storedWrappingKey: CryptoKey | undefined;

  if (prfOutput && prfOutput.byteLength >= 16) {
    // Hardware-backed WebAuthn PRF secret derives the wrapping key directly
    const prfKey = await deriveKeyFromPrfOutput(prfOutput);
    wrapped = await wrapVaultKey(vaultKey, prfKey);
    prfEnabled = true;
  } else {
    // Non-extractable device-local AES-GCM wrapping key gated by mandatory WebAuthn verification
    const localWrappingKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // Non-extractable: raw key bytes cannot be read via JS
      ['encrypt', 'decrypt']
    );
    wrapped = await wrapVaultKey(vaultKey, localWrappingKey);
    storedWrappingKey = localWrappingKey;
  }

  return {
    credentialId: toBase64(new Uint8Array(credential.rawId)),
    prfEnabled,
    prfSalt: toBase64(prfSalt),
    wrappedVaultKeyIv: wrapped.iv,
    wrappedVaultKeyCipher: wrapped.cipher,
    wrappingKey: storedWrappingKey,
    createdAt: new Date().toISOString(),
    deviceLabel: detectDeviceBiometricLabel(),
  };
}

/**
 * Triggers the native device biometric prompt and returns the unwrapped Vault AES-256-GCM key.
 */
export async function unlockWithBiometrics(record: BiometricRecord): Promise<CryptoKey> {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const credId = fromBase64(record.credentialId);
  const prfSalt = fromBase64(record.prfSalt);

  const requestOptions = {
    challenge,
    allowCredentials: [
      {
        id: credId as BufferSource,
        type: 'public-key' as const,
        transports: ['internal' as const],
      },
    ],
    userVerification: 'required' as const,
    timeout: 60000,
    ...(record.prfEnabled
      ? {
          extensions: {
            prf: {
              eval: {
                first: prfSalt,
              },
            },
          },
        }
      : {}),
  } as unknown as PublicKeyCredentialRequestOptions;

  const assertion = (await navigator.credentials.get({
    publicKey: requestOptions,
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Biometric verification was cancelled.');
  }

  if (record.prfEnabled) {
    const extResults = (assertion.getClientExtensionResults?.() ?? {}) as PrfExtensionResults;
    const prfOutput = extResults.prf?.results?.first;
    if (!prfOutput || prfOutput.byteLength < 16) {
      throw new Error('Device did not return the hardware key secret. Please unlock with your master password.');
    }
    const prfKey = await deriveKeyFromPrfOutput(prfOutput);
    return unwrapVaultKey(record.wrappedVaultKeyIv, record.wrappedVaultKeyCipher, prfKey);
  }

  if (!record.wrappingKey) {
    throw new Error('Biometric key is no longer available. Please unlock with your master password.');
  }

  return unwrapVaultKey(record.wrappedVaultKeyIv, record.wrappedVaultKeyCipher, record.wrappingKey);
}
