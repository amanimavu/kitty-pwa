import type { WritableSignal } from '@angular/core';

const DEFAULT_DURATION_MS = 4000;
const timers = new WeakMap<object, ReturnType<typeof setTimeout>>();

/** Show a temporary message that clears itself, restarting the timer on every action. */
export function showFlash(
  target: WritableSignal<string | null>,
  message: string,
  durationMs = DEFAULT_DURATION_MS,
): void {
  clearFlash(target);
  target.set(message);
  const timer = setTimeout(() => {
    timers.delete(target);
    target.set(null);
  }, durationMs);
  timers.set(target, timer);
}

/** Clear a message and cancel its pending dismiss timer. */
export function clearFlash(target: WritableSignal<string | null>): void {
  const timer = timers.get(target);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(target);
  }
  target.set(null);
}
