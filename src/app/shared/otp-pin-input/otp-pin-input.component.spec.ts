import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';

import { OtpPinInputComponent } from './otp-pin-input.component';

describe('OtpPinInputComponent', () => {
  let fixture: ComponentFixture<OtpPinInputComponent>;
  let component: OtpPinInputComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OtpPinInputComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(OtpPinInputComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('inputId', 'newPin');
    fixture.componentRef.setInput('inputName', 'newPin');
    fixture.componentRef.setInput('ariaLabel', 'New 6-digit PIN');
    fixture.detectChanges();
  });

  it('renders six masked digit boxes backed by a numeric input', () => {
    fixture.componentRef.setInput('value', '123456');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const input = element.querySelector('input') as HTMLInputElement;

    expect(element.querySelectorAll('.otp-box')).toHaveLength(6);
    expect(element.querySelectorAll('.otp-dot')).toHaveLength(6);
    expect(input.id).toBe('newPin');
    expect(input.name).toBe('newPin');
    expect(input.type).toBe('text');
    expect(input.inputMode).toBe('numeric');
    expect(input.maxLength).toBe(6);
    expect(input.getAttribute('aria-label')).toBe('New 6-digit PIN');
    expect(input.autocomplete).toBe('off');
    expect(input.getAttribute('data-lpignore')).toBe('true');
    expect(input.getAttribute('data-1p-ignore')).toBe('true');
    expect(input.getAttribute('data-bwignore')).toBe('true');
  });

  it('sanitizes typed or pasted input to six digits', () => {
    const element: HTMLElement = fixture.nativeElement;
    const input = element.querySelector('input') as HTMLInputElement;
    const emitted: string[] = [];
    component.valueChange.subscribe((value) => emitted.push(value));

    input.value = '12a34567';
    input.dispatchEvent(new Event('input'));

    expect(input.value).toBe('123456');
    expect(emitted).toEqual(['123456']);
  });
});
