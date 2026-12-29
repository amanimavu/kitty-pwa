import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';

import { KittyStoreService } from './core/kitty-store.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent {
  private readonly store = inject(KittyStoreService);
  private readonly splashStartedAt = performance.now();

  constructor() {
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    try {
      await this.store.init();
      if (navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => undefined);
      }
    } catch {
      // The app shell still renders even if local storage initialization fails.
    } finally {
      this.dismissSplash();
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
