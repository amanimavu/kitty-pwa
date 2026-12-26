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

  constructor() {
    void this.store
      .init()
      .then(() => {
        if (navigator.storage?.persist) {
          void navigator.storage.persist().catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }
}
