import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';

import { AppLockService } from './core/app-lock.service';
import { KittyStoreService } from './core/kitty-store.service';
import { LockScreenComponent } from './lock/lock-screen.component';

const AUTO_LOCK_AFTER_MS = 30_000;

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, LockScreenComponent],
})
export class AppComponent {
  readonly auth = inject(AppLockService);
  private readonly store = inject(KittyStoreService);
  private readonly splashStartedAt = performance.now();
  private hiddenAt: number | null = null;

  constructor() {
    document.addEventListener('visibilitychange', () => this.onVisibilityChange());
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    try {
      await this.store.init();
      await this.auth.initialize();
      if (navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => undefined);
      }
    } catch {
      // The app shell still renders even if local storage initialization fails.
    } finally {
      this.dismissSplash();
      if (this.auth.enabled()) {
        this.auth.lockIfEnabled();
      }
    }
  }

  private onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      if (this.auth.enabled() && !this.auth.locked()) {
        this.hiddenAt = Date.now();
      }
      return;
    }
    const hiddenAt = this.hiddenAt;
    this.hiddenAt = null;
    if (hiddenAt !== null && Date.now() - hiddenAt >= AUTO_LOCK_AFTER_MS) {
      this.auth.lockIfEnabled();
    }
  }

  private dismissSplash(): void {
    const splash = document.getElementById('app-splash');
    if (!splash) return;

    const remaining = Math.max(0, 600 - (performance.now() - this.splashStartedAt));
    window.setTimeout(() => {
      splash.classList.add('is-hidden');
      window.setTimeout(() => splash.remove(), 400);
    }, remaining);
  }
}
