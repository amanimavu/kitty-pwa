import { signal } from '@angular/core';

import { clearFlash, showFlash } from './flash';

describe('flash messages', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('clears a message after the default duration', () => {
    const message = signal<string | null>(null);
    showFlash(message, 'Saved.');
    expect(message()).toBe('Saved.');
    vi.advanceTimersByTime(3999);
    expect(message()).toBe('Saved.');
    vi.advanceTimersByTime(1);
    expect(message()).toBeNull();
  });

  it('restarts the timer when another action shows the same message', () => {
    const message = signal<string | null>(null);
    showFlash(message, 'Saved.');
    vi.advanceTimersByTime(3000);
    showFlash(message, 'Saved.');
    vi.advanceTimersByTime(2000);
    expect(message()).toBe('Saved.');
    vi.advanceTimersByTime(2000);
    expect(message()).toBeNull();
  });

  it('cancels a pending dismissal when cleared', () => {
    const message = signal<string | null>(null);
    showFlash(message, 'Saved.');
    clearFlash(message);
    vi.advanceTimersByTime(5000);
    expect(message()).toBeNull();
  });
});
