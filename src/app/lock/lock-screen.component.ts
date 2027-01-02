import { afterNextRender, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AppLockService } from '../core/app-lock.service';
import { isValidPin } from '../core/pin';
import { errorMessage } from '../core/utils';
import { OtpPinInputComponent } from '../shared/otp-pin-input/otp-pin-input.component';

@Component({
  selector: 'app-lock-screen',
  templateUrl: './lock-screen.component.html',
  styleUrls: ['./lock-screen.component.scss'],
  imports: [FormsModule, OtpPinInputComponent],
})
export class LockScreenComponent {
  readonly auth = inject(AppLockService);
  readonly pin = signal('');
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  private readonly pinInput = viewChild<OtpPinInputComponent>('pinInput');

  constructor() {
    afterNextRender(() => {
      if (this.auth.biometricsEnabled()) {
        void this.unlockBiometric(true);
      } else {
        this.pinInput()?.focus();
      }
    });
  }

  onPinInput(pin: string): void {
    this.pin.set(pin);
    this.error.set(null);
  }

  async submitPin(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    const pin = this.pin();
    if (!isValidPin(pin)) {
      this.error.set('Enter your 4 to 6 digit PIN.');
      return;
    }
    if (this.auth.isPinBlocked()) {
      this.error.set('Too many incorrect attempts. Try again in 30 seconds.');
      return;
    }

    this.busy.set(true);
    try {
      const ok = await this.auth.verifyPin(pin);
      if (!ok) {
        this.pin.set('');
        this.error.set(
          this.auth.isPinBlocked()
            ? 'Too many incorrect attempts. Try again in 30 seconds.'
            : 'Incorrect PIN. Try again.',
        );
      }
    } catch {
      this.error.set('Could not verify PIN. Try again.');
    } finally {
      this.busy.set(false);
    }
  }

  async unlockBiometric(autoAttempt = false): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      await this.auth.unlockWithBiometrics();
    } catch (error) {
      if (!autoAttempt) {
        this.error.set(errorMessage(error, 'Biometric unlock failed. Use your PIN.'));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
