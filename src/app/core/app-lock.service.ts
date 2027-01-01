import { computed, Injectable, signal } from '@angular/core';

import { bytesToBase64Url, randomBytes } from './bytes';
import { KittyDatabase } from './database';
import type { AuthConfig, BiometricCredential } from './models';
import { hashPin, isValidNewPin, isValidPin, NEW_PIN_RULE_MESSAGE, verifyPinHash } from './pin';
import { nowIso } from './utils';
import {
  buildAssertionRequestOptions,
  buildCreationOptions,
  isPlatformAuthenticatorAvailable,
  newChallenge,
  parseRegistrationCredential,
  verifyAssertion,
} from './webauthn';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30_000;

function credentialErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
      return 'The biometric prompt was cancelled or unavailable.';
    }
    if (error.name === 'SecurityError') {
      return 'Biometric unlock is not available on this connection.';
    }
    if (error.name === 'InvalidStateError') {
      return 'This biometric credential is already registered on the device.';
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

@Injectable({ providedIn: 'root' })
export class AppLockService {
  private readonly db = new KittyDatabase();
  private initPromise?: Promise<void>;
  private failedPinAttempts = 0;
  private authInProgress = false;

  readonly config = signal<AuthConfig | null>(null);
  readonly initialized = signal(false);
  readonly locked = signal(false);
  readonly biometricAvailable = signal(false);
  readonly pinBlockedUntil = signal(0);

  readonly enabled = computed(() => this.config()?.enabled ?? false);
  readonly biometricsEnabled = computed(() => Boolean(this.config()?.biometric));

  initialize(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.load();
    }
    return this.initPromise;
  }

  private async load(): Promise<void> {
    try {
      await this.db.open();
      const stored = await this.db.auth.get('auth');
      const config = stored?.enabled ? stored : null;
      this.config.set(config);
      this.locked.set(Boolean(config));
      await this.refreshBiometricAvailability();
    } finally {
      this.initialized.set(true);
    }
  }

  async refreshBiometricAvailability(): Promise<boolean> {
    const available = await isPlatformAuthenticatorAvailable();
    this.biometricAvailable.set(available);
    return available;
  }

  async enablePin(pin: string): Promise<void> {
    if (!isValidNewPin(pin)) throw new Error(NEW_PIN_RULE_MESSAGE);
    const hashed = await hashPin(pin);
    const config: AuthConfig = {
      id: 'auth',
      enabled: true,
      pinSalt: hashed.salt,
      pinHash: hashed.hash,
      pinIterations: hashed.iterations,
    };
    await this.db.auth.put(config);
    this.config.set(config);
    this.failedPinAttempts = 0;
    this.pinBlockedUntil.set(0);
    this.locked.set(false);
  }

  async verifyPin(pin: string): Promise<boolean> {
    const config = this.config();
    if (!config?.enabled) return false;
    if (Date.now() < this.pinBlockedUntil()) return false;
    if (!isValidPin(pin)) return false;

    const matches = await verifyPinHash(pin, {
      salt: config.pinSalt,
      hash: config.pinHash,
      iterations: config.pinIterations,
    });

    if (matches) {
      this.failedPinAttempts = 0;
      this.pinBlockedUntil.set(0);
      this.locked.set(false);
      return true;
    }

    this.failedPinAttempts += 1;
    if (this.failedPinAttempts >= MAX_PIN_ATTEMPTS) {
      this.failedPinAttempts = 0;
      this.pinBlockedUntil.set(Date.now() + PIN_LOCKOUT_MS);
    }
    return false;
  }

  isPinBlocked(): boolean {
    return Date.now() < this.pinBlockedUntil();
  }

  private async requirePin(pin: string, wrongPinMessage: string): Promise<void> {
    const ok = await this.verifyPin(pin);
    if (ok) return;
    if (this.isPinBlocked()) {
      throw new Error('Too many incorrect PIN attempts. Try again in 30 seconds.');
    }
    throw new Error(wrongPinMessage);
  }

  async changePin(currentPin: string, newPin: string): Promise<void> {
    const config = this.config();
    if (!config?.enabled) throw new Error('App lock is not enabled.');
    if (!isValidNewPin(newPin)) throw new Error(NEW_PIN_RULE_MESSAGE);
    await this.requirePin(currentPin, 'Current PIN is incorrect.');
    const hashed = await hashPin(newPin);
    const updated: AuthConfig = {
      id: 'auth',
      enabled: true,
      pinSalt: hashed.salt,
      pinHash: hashed.hash,
      pinIterations: hashed.iterations,
      ...(config.biometric ? { biometric: config.biometric } : {}),
    };
    await this.db.auth.put(updated);
    this.config.set(updated);
  }

  async enableBiometrics(pin: string): Promise<void> {
    const config = this.config();
    if (!config?.enabled) throw new Error('Enable app lock before setting up biometrics.');
    await this.requirePin(pin, 'Current PIN is incorrect.');
    if (!(await this.refreshBiometricAvailability())) {
      throw new Error('Biometric unlock is not available on this device or browser.');
    }

    const challenge = newChallenge();
    const rpId = window.location.hostname;
    const origin = window.location.origin;
    const options = buildCreationOptions({
      challenge,
      rpId,
      userId: randomBytes(16),
    });

    this.authInProgress = true;
    try {
      const rawCredential = await navigator.credentials.create({ publicKey: options });
      if (!rawCredential || rawCredential.type !== 'public-key') {
        throw new Error('Biometric setup did not return a public-key credential.');
      }
      const credential = rawCredential as PublicKeyCredential;
      const parsed = await parseRegistrationCredential(credential, {
        challenge: bytesToBase64Url(challenge),
        origin,
        rpId,
        credentialId: new Uint8Array(credential.rawId),
      });
      const attestationResponse = credential.response as AuthenticatorAttestationResponse;
      const transports = attestationResponse.getTransports?.() as AuthenticatorTransport[] | undefined;
      const biometric: BiometricCredential = {
        ...parsed,
        ...(transports && transports.length > 0 ? { transports } : {}),
        createdAt: nowIso(),
      };
      const updated: AuthConfig = {
        id: 'auth',
        enabled: true,
        pinSalt: config.pinSalt,
        pinHash: config.pinHash,
        pinIterations: config.pinIterations,
        biometric,
      };
      await this.db.auth.put(updated);
      this.config.set(updated);
    } catch (error) {
      throw new Error(credentialErrorMessage(error, 'Could not set up biometric unlock.'));
    } finally {
      this.authInProgress = false;
    }
  }

  async disableBiometrics(pin: string): Promise<void> {
    const config = this.config();
    if (!config?.enabled) throw new Error('App lock is not enabled.');
    await this.requirePin(pin, 'Current PIN is incorrect.');
    const updated: AuthConfig = {
      id: 'auth',
      enabled: true,
      pinSalt: config.pinSalt,
      pinHash: config.pinHash,
      pinIterations: config.pinIterations,
    };
    await this.db.auth.put(updated);
    this.config.set(updated);
  }

  async disable(pin: string): Promise<void> {
    const config = this.config();
    if (!config?.enabled) return;
    await this.requirePin(pin, 'Current PIN is incorrect.');
    await this.db.auth.delete('auth');
    this.config.set(null);
    this.locked.set(false);
    this.failedPinAttempts = 0;
    this.pinBlockedUntil.set(0);
  }

  async unlockWithBiometrics(): Promise<void> {
    const config = this.config();
    if (!config?.enabled) throw new Error('App lock is not enabled.');
    const biometric = config.biometric;
    if (!biometric) throw new Error('Biometric unlock is not set up. Use your PIN.');

    const challenge = newChallenge();
    const rpId = window.location.hostname;
    const origin = window.location.origin;
    this.authInProgress = true;
    try {
      const options = buildAssertionRequestOptions({
        challenge,
        rpId,
        credentialId: biometric.credentialId,
        transports: biometric.transports,
      });
      const rawAssertion = await navigator.credentials.get({ publicKey: options });
      if (!rawAssertion || rawAssertion.type !== 'public-key') {
        throw new Error('Biometric unlock did not return a public-key credential.');
      }
      const result = await verifyAssertion(biometric, rawAssertion as PublicKeyCredential, {
        challenge: bytesToBase64Url(challenge),
        origin,
        rpId,
      });
      if (!result.valid) {
        throw new Error('Biometric verification failed. Use your PIN.');
      }
      if (result.signCount !== biometric.signCount) {
        const updated: AuthConfig = {
          ...config,
          biometric: { ...biometric, signCount: result.signCount },
        };
        await this.db.auth.put(updated);
        this.config.set(updated);
      }
      this.failedPinAttempts = 0;
      this.pinBlockedUntil.set(0);
      this.locked.set(false);
    } catch (error) {
      throw new Error(credentialErrorMessage(error, 'Biometric unlock failed. Use your PIN.'));
    } finally {
      this.authInProgress = false;
    }
  }

  lockNow(): void {
    if (this.enabled()) {
      this.locked.set(true);
    }
  }

  lockIfEnabled(): void {
    if (this.enabled() && !this.authInProgress) {
      this.locked.set(true);
    }
  }
}
