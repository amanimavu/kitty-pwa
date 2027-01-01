import { AppLockService } from './app-lock.service';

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

  it('enables a PIN, locks on next launch, verifies the PIN, and disables lock', async () => {
    await service.enablePin('1234');
    expect(service.enabled()).toBe(true);
    expect(service.locked()).toBe(false);

    service.lockNow();
    expect(service.locked()).toBe(true);

    const reopened = new AppLockService();
    extras.push(reopened);
    await reopened.initialize();
    expect(reopened.enabled()).toBe(true);
    expect(reopened.locked()).toBe(true);

    expect(await reopened.verifyPin('0000')).toBe(false);
    expect(reopened.locked()).toBe(true);
    expect(await reopened.verifyPin('1234')).toBe(true);
    expect(reopened.locked()).toBe(false);

    await reopened.disable('1234');
    expect(reopened.enabled()).toBe(false);
    expect(reopened.locked()).toBe(false);
  });

  it('validates PIN format and requires the current PIN for security changes', async () => {
    await expect(service.enablePin('12')).rejects.toThrow('4 to 6 digits');
    await expect(service.enablePin('abcd')).rejects.toThrow('4 to 6 digits');

    await service.enablePin('1234');
    await expect(service.changePin('0000', '5678')).rejects.toThrow('Current PIN is incorrect');
    await expect(service.changePin('1234', '12')).rejects.toThrow('4 to 6 digits');
    await service.changePin('1234', '5678');
    expect(await service.verifyPin('1234')).toBe(false);
    expect(await service.verifyPin('5678')).toBe(true);

    await expect(service.disable('1234')).rejects.toThrow('Current PIN is incorrect');
    expect(service.enabled()).toBe(true);
    await service.disable('5678');
    expect(service.enabled()).toBe(false);
  });

  it('throttles repeated incorrect PIN attempts', async () => {
    await service.enablePin('1234');
    service.lockNow();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(await service.verifyPin('0000')).toBe(false);
    }
    expect(service.isPinBlocked()).toBe(true);
    expect(await service.verifyPin('1234')).toBe(false);
    expect(service.locked()).toBe(true);
  });

  it('reports biometric unavailability instead of throwing unexpected errors', async () => {
    await service.enablePin('1234');
    await expect(service.enableBiometrics('1234')).rejects.toThrow('not available');
  });
});
