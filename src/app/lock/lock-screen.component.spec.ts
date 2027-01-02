import { signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';

import { AppLockService } from '../core/app-lock.service';

import { LockScreenComponent } from './lock-screen.component';

describe('LockScreenComponent', () => {
  let fixture: ComponentFixture<LockScreenComponent>;
  let component: LockScreenComponent;
  const verifyPin = vi.fn<() => Promise<boolean>>();
  const unlockWithBiometrics = vi.fn<() => Promise<void>>();
  const biometricsEnabled = signal(false);

  beforeEach(async () => {
    verifyPin.mockReset();
    unlockWithBiometrics.mockReset();
    biometricsEnabled.set(false);
    await TestBed.configureTestingModule({
      imports: [LockScreenComponent],
      providers: [
        {
          provide: AppLockService,
          useValue: {
            biometricsEnabled,
            verifyPin,
            unlockWithBiometrics,
            isPinBlocked: () => false,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LockScreenComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows an error when the PIN is incorrect and clears the field', async () => {
    verifyPin.mockResolvedValue(false);
    component.pin.set('0000');
    await component.submitPin();
    fixture.detectChanges();

    expect(verifyPin).toHaveBeenCalledWith('0000');
    expect(component.error()).toBe('Incorrect PIN. Try again.');
    expect(component.pin()).toBe('');
  });

  it('unlocks with a correct PIN and shows biometrics when enabled', async () => {
    verifyPin.mockResolvedValue(true);
    component.pin.set('1234');
    await component.submitPin();
    fixture.detectChanges();
    expect(component.error()).toBeNull();

    biometricsEnabled.set(true);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Unlock with biometrics');
    expect(element.textContent).toContain('or enter your PIN');

    await component.unlockBiometric();
    expect(unlockWithBiometrics).toHaveBeenCalled();
  });

  it('uses biometrics automatically as the default when enabled', async () => {
    unlockWithBiometrics.mockResolvedValue(undefined);
    biometricsEnabled.set(true);
    fixture.destroy();
    fixture = TestBed.createComponent(LockScreenComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    expect(unlockWithBiometrics).toHaveBeenCalledTimes(1);
  });
});
