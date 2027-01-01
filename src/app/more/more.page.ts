import { Component, effect, inject, signal, type WritableSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

import { AppLockService } from '../core/app-lock.service';
import { clearFlash, showFlash } from '../core/flash';
import { KittyStoreService } from '../core/kitty-store.service';
import type { ImportPreview } from '../core/models';
import { isValidNewPin, isValidPin, NEW_PIN_RULE_MESSAGE } from '../core/pin';
import { errorMessage, formatKes, formatMinorAsInput, parseKesToMinor, todayDateKey } from '../core/utils';
import { OtpPinInputComponent } from '../shared/otp-pin-input/otp-pin-input.component';

function parseIntegerInput(value: string | number | null | undefined): number | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isInteger(parsed) ? parsed : null;
}

@Component({
  selector: 'app-more',
  templateUrl: 'more.page.html',
  styleUrls: ['more.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, FormsModule, OtpPinInputComponent],
})
export class MorePage {
  readonly store = inject(KittyStoreService);
  readonly auth = inject(AppLockService);

  readonly startMonthInput = signal(this.store.settings().startMonth);
  readonly monthlyMinimumInput = signal<string | number>(formatMinorAsInput(this.store.settings().monthlyMinimumMinor));
  readonly fixedInterestPercentInput = signal<string | number>(String(this.store.settings().fixedInterestPercent));
  readonly preview = signal<ImportPreview | null>(null);
  readonly status = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  readonly setupPinInput = signal('');
  readonly setupPinConfirmInput = signal('');
  readonly enableBiometricsInput = signal(false);
  readonly biometricPinInput = signal('');
  readonly currentPinInput = signal('');
  readonly newPinInput = signal('');
  readonly newPinConfirmInput = signal('');
  readonly disablePinInput = signal('');

  readonly formatKes = formatKes;

  constructor() {
    effect(() => {
      const settings = this.store.settings();
      this.startMonthInput.set(settings.startMonth);
      this.monthlyMinimumInput.set(formatMinorAsInput(settings.monthlyMinimumMinor));
      this.fixedInterestPercentInput.set(String(settings.fixedInterestPercent));
    });
  }

  async exportBackup(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    this.busy.set(true);
    try {
      const csv = await this.store.exportBackupCsv();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `kitty-pwa-backup-${todayDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showFlash(this.status, 'Backup exported.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not export backup.'));
    } finally {
      this.busy.set(false);
    }
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    clearFlash(this.status);
    clearFlash(this.error);
    this.preview.set(null);
    this.busy.set(true);
    try {
      const text = await file.text();
      const parsed = this.store.parseBackup(text);
      this.preview.set(parsed);
      showFlash(this.status, 'Backup file validated. Review the summary and confirm import.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Invalid backup file.'));
    } finally {
      this.busy.set(false);
      input.value = '';
    }
  }

  async confirmImport(): Promise<void> {
    const preview = this.preview();
    if (!preview) return;
    clearFlash(this.status);
    clearFlash(this.error);
    this.busy.set(true);
    try {
      await this.store.importBackup(preview);
      this.preview.set(null);
      showFlash(this.status, 'Backup restored. All local data was replaced.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not import backup. Local data was not changed.'));
    } finally {
      this.busy.set(false);
    }
  }

  cancelImport(): void {
    this.preview.set(null);
    clearFlash(this.status);
  }

  async saveSettings(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    const monthlyMinimumMinor = parseKesToMinor(this.monthlyMinimumInput());
    const fixedInterestPercent = parseIntegerInput(this.fixedInterestPercentInput());

    if (!monthlyMinimumMinor) {
      showFlash(this.error, 'Enter a valid monthly minimum.');
      return;
    }
    if (fixedInterestPercent === null || fixedInterestPercent < 0) {
      showFlash(this.error, 'Enter a whole number for fixed interest.');
      return;
    }

    this.busy.set(true);
    try {
      await this.store.updateSettings({ monthlyMinimumMinor, fixedInterestPercent });
      showFlash(this.status, 'Settings updated.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not update settings.'));
    } finally {
      this.busy.set(false);
    }
  }

  async saveStartMonth(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    this.busy.set(true);
    try {
      await this.store.setStartMonth(this.startMonthInput());
      showFlash(this.status, 'Contribution start month updated.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not update start month.'));
    } finally {
      this.busy.set(false);
    }
  }

  onPinChange(target: WritableSignal<string>, value: string | null | undefined): void {
    target.set(
      String(value ?? '')
        .replace(/\D/g, '')
        .slice(0, 6),
    );
  }

  private validateNewPin(pin: string, confirm: string): string | null {
    if (!isValidNewPin(pin)) return NEW_PIN_RULE_MESSAGE;
    if (pin !== confirm) return 'PINs do not match.';
    return null;
  }

  async enableAppLock(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    const pin = this.setupPinInput();
    const validation = this.validateNewPin(pin, this.setupPinConfirmInput());
    if (validation) {
      showFlash(this.error, validation);
      return;
    }

    this.busy.set(true);
    let biometricWarning: string | null = null;
    try {
      await this.auth.enablePin(pin);
      if (this.enableBiometricsInput() && this.auth.biometricAvailable()) {
        try {
          await this.auth.enableBiometrics(pin);
        } catch (error) {
          biometricWarning = errorMessage(error, 'Biometric setup failed.');
        }
      }
      this.setupPinInput.set('');
      this.setupPinConfirmInput.set('');
      this.enableBiometricsInput.set(false);
      if (biometricWarning) {
        showFlash(this.error, `App lock is on, but biometrics could not be enabled: ${biometricWarning}`);
      } else {
        showFlash(
          this.status,
          this.auth.biometricsEnabled() ? 'App lock and biometric unlock enabled.' : 'App lock enabled.',
        );
      }
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not enable app lock.'));
    } finally {
      this.busy.set(false);
    }
  }

  async enableBiometrics(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    const pin = this.biometricPinInput();
    if (!isValidPin(pin)) {
      showFlash(this.error, 'Enter your current PIN.');
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.enableBiometrics(pin);
      this.biometricPinInput.set('');
      showFlash(this.status, 'Biometric unlock enabled.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not enable biometric unlock.'));
    } finally {
      this.busy.set(false);
    }
  }

  async disableBiometrics(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    const pin = this.biometricPinInput();
    if (!isValidPin(pin)) {
      showFlash(this.error, 'Enter your current PIN.');
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.disableBiometrics(pin);
      this.biometricPinInput.set('');
      showFlash(this.status, 'Biometric unlock disabled.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not disable biometric unlock.'));
    } finally {
      this.busy.set(false);
    }
  }

  async changePin(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    const currentPin = this.currentPinInput();
    const newPin = this.newPinInput();
    if (!isValidPin(currentPin)) {
      showFlash(this.error, 'Enter your current PIN.');
      return;
    }
    const validation = this.validateNewPin(newPin, this.newPinConfirmInput());
    if (validation) {
      showFlash(this.error, validation);
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.changePin(currentPin, newPin);
      this.currentPinInput.set('');
      this.newPinInput.set('');
      this.newPinConfirmInput.set('');
      showFlash(this.status, 'PIN changed.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not change PIN.'));
    } finally {
      this.busy.set(false);
    }
  }

  async disableAppLock(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    const pin = this.disablePinInput();
    if (!isValidPin(pin)) {
      showFlash(this.error, 'Enter your current PIN.');
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.disable(pin);
      this.disablePinInput.set('');
      this.biometricPinInput.set('');
      this.currentPinInput.set('');
      this.newPinInput.set('');
      this.newPinConfirmInput.set('');
      this.enableBiometricsInput.set(false);
      showFlash(this.status, 'App lock turned off.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not turn off app lock.'));
    } finally {
      this.busy.set(false);
    }
  }

  lockNow(): void {
    clearFlash(this.status);
    clearFlash(this.error);
    this.auth.lockNow();
  }
}
