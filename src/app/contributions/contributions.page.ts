import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

import { KittyStoreService, MONTHLY_MINIMUM_MINOR } from '../core/kitty-store.service';
import {
  errorMessage,
  formatDateTime,
  formatKes,
  formatMonthShort,
  parseDateTimeInput,
  parseKesToMinor,
  toDateTimeLocalInput,
} from '../core/utils';

@Component({
  selector: 'app-contributions',
  templateUrl: 'contributions.page.html',
  styleUrls: ['contributions.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, FormsModule],
})
export class ContributionsPage {
  readonly store = inject(KittyStoreService);

  readonly memberId = signal('');
  readonly amountInput = signal('');
  readonly targetMonth = signal('');
  readonly receivedAtInput = signal(toDateTimeLocalInput(new Date()));
  readonly note = signal('');
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);

  readonly amountMinor = computed(() => parseKesToMinor(this.amountInput()));
  readonly preview = computed(() => {
    const memberId = this.memberId();
    const amountMinor = this.amountMinor();
    if (!memberId || !amountMinor) return [];
    return this.store.previewContribution(memberId, amountMinor, this.targetMonth() || undefined);
  });

  readonly formatKes = formatKes;
  readonly formatDateTime = formatDateTime;
  readonly formatMonthShort = formatMonthShort;
  readonly minimumMinor = MONTHLY_MINIMUM_MINOR;

  async recordContribution(): Promise<void> {
    this.error.set(null);
    this.success.set(null);
    const memberId = this.memberId();
    const amountMinor = this.amountMinor();
    const receivedAt = parseDateTimeInput(this.receivedAtInput());

    if (!memberId) {
      this.error.set('Select a member.');
      return;
    }
    if (!amountMinor) {
      this.error.set('Enter an amount greater than zero.');
      return;
    }
    if (!receivedAt) {
      this.error.set('Enter a valid contribution date and time.');
      return;
    }

    try {
      await this.store.recordContribution({
        memberId,
        amountMinor,
        receivedAt,
        targetMonth: this.targetMonth() || undefined,
        note: this.note(),
      });
      this.amountInput.set('');
      this.targetMonth.set('');
      this.note.set('');
      this.receivedAtInput.set(toDateTimeLocalInput(new Date()));
      this.success.set('Contribution recorded.');
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not record contribution.'));
    }
  }
}
