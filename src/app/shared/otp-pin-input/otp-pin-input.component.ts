import { Component, computed, type ElementRef, input, output, signal, viewChild } from '@angular/core';

export const OTP_PIN_LENGTH = 6;

@Component({
  selector: 'app-otp-pin-input',
  templateUrl: './otp-pin-input.component.html',
  styleUrls: ['./otp-pin-input.component.scss'],
})
export class OtpPinInputComponent {
  readonly value = input('');
  readonly inputId = input.required<string>();
  readonly inputName = input.required<string>();
  readonly ariaLabel = input.required<string>();
  readonly autocomplete = input('new-password');
  readonly disabled = input(false);
  readonly valueChange = output<string>();

  readonly focused = signal(false);
  readonly boxes = Array.from({ length: OTP_PIN_LENGTH }, (_, index) => index);
  readonly digits = computed(() => this.value().replace(/\D/g, '').slice(0, OTP_PIN_LENGTH));
  readonly activeIndex = computed(() => Math.min(this.digits().length, OTP_PIN_LENGTH - 1));

  private readonly otpInput = viewChild<ElementRef<HTMLInputElement>>('otpInput');

  focus(): void {
    this.otpInput()?.nativeElement.focus({ preventScroll: true });
  }

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '').slice(0, OTP_PIN_LENGTH);
    input.value = digits;
    this.valueChange.emit(digits);
  }

  onInputClick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }
}
