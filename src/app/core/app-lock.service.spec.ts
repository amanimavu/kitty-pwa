import { AppLockService } from './app-lock.service';
import { KittyDatabase } from './database';
import type { AuthConfig } from './models';
import { hashPin } from './pin';

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

describe('AppLockService', () => {
  let service: AppLockService;
  const extras: AppLockService[] = [];

  beforeEach(async () => {
    await deleteDatabase('kitty-pwa');
    service = new AppLockService();
    await service.initialize();
  });

  afterEach(async () => {
    const close = (target: AppLockService) => {
      const db = (target as unknown as { db: { close: () => void } }).db;
      db.close();
    };
    close(service);
    for (const extra of extras) close(extra);
    extras.length = 0;
    await deleteDatabase('kitty-pwa');
  });

  it('enables a 6-digit PIN, locks on next launch, verifies the PIN, and disables lock', async () => {
    await service.enablePin('123456');
    expect(service.enabled()).toBe(true);
    expect(service.locked()).toBe(false);

    service.lockNow();
    expect(service.locked()).toBe(true);

    const reopened = new AppLockService();
    extras.push(reopened);
    await reopened.initialize();
    expect(reopened.enabled()).toBe(true);
    expect(reopened.locked()).toBe(true);

    expect(await reopened.verifyPin('000000')).toBe(false);
    expect(reopened.locked()).toBe(true);
    expect(await reopened.verifyPin('123456')).toBe(true);
    expect(reopened.locked()).toBe(false);

    await reopened.disable('123456');
    expect(reopened.enabled()).toBe(false);
    expect(reopened.locked()).toBe(false);
  });

  it('requires new PINs to be 6 digits and current PIN verification for security changes', async () => {
    await expect(service.enablePin('12')).rejects.toThrow('New PIN must be 6 digits.');
    await expect(service.enablePin('1234')).rejects.toThrow('New PIN must be 6 digits.');
    await expect(service.enablePin('abcdef')).rejects.toThrow('New PIN must be 6 digits.');

    await service.enablePin('123456');
    await expect(service.changePin('000000', '654321')).rejects.toThrow('Current PIN is incorrect');
    await expect(service.changePin('123456', '1234')).rejects.toThrow('New PIN must be 6 digits.');
    await service.changePin('123456', '654321');
    expect(await service.verifyPin('123456')).toBe(false);
    expect(await service.verifyPin('654321')).toBe(true);

    await expect(service.disable('123456')).rejects.toThrow('Current PIN is incorrect');
    expect(service.enabled()).toBe(true);
    await service.disable('654321');
    expect(service.enabled()).toBe(false);
  });

  it('continues to verify PINs created with the earlier 4-digit format', async () => {
    const hashed = await hashPin('1234');
    const seeded = new KittyDatabase();
    await seeded.open();
    const legacyConfig: AuthConfig = {
      id: 'auth',
      enabled: true,
      pinSalt: hashed.salt,
      pinHash: hashed.hash,
      pinIterations: hashed.iterations,
    };
    await seeded.auth.put(legacyConfig);
    seeded.close();

    const reopened = new AppLockService();
    extras.push(reopened);
    await reopened.initialize();
    expect(reopened.enabled()).toBe(true);
    expect(reopened.locked()).toBe(true);
    expect(await reopened.verifyPin('1234')).toBe(true);
    expect(reopened.locked()).toBe(false);
  });

  it('throttles repeated incorrect PIN attempts', async () => {
    await service.enablePin('123456');
    service.lockNow();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(await service.verifyPin('000000')).toBe(false);
    }
    expect(service.isPinBlocked()).toBe(true);
    expect(await service.verifyPin('123456')).toBe(false);
    expect(service.locked()).toBe(true);
  });

  it('reports biometric unavailability instead of throwing unexpected errors', async () => {
    await service.enablePin('123456');
    await expect(service.enableBiometrics('123456')).rejects.toThrow('not available');
  });
});
