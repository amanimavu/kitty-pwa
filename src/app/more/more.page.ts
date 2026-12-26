import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

import { KittyStoreService, MONTHLY_MINIMUM_MINOR } from '../core/kitty-store.service';
import type { ImportPreview } from '../core/models';
import { errorMessage, formatKes, todayDateKey } from '../core/utils';

@Component({
  selector: 'app-more',
  templateUrl: 'more.page.html',
  styleUrls: ['more.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, FormsModule],
})
export class MorePage {
  readonly store = inject(KittyStoreService);

  readonly startMonthInput = signal(this.store.settings().startMonth);
  readonly preview = signal<ImportPreview | null>(null);
  readonly status = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  readonly formatKes = formatKes;
  readonly minimumMinor = MONTHLY_MINIMUM_MINOR;

  constructor() {
    effect(() => {
      this.startMonthInput.set(this.store.settings().startMonth);
    });
  }

  async exportBackup(): Promise<void> {
    this.status.set(null);
    this.error.set(null);
    this.busy.set(true);
    try {
      const csv = await this.store.exportBackupCsv();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `kitty-pwa-backup-${todayDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.status.set('Backup exported.');
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not export backup.'));
    } finally {
      this.busy.set(false);
    }
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.status.set(null);
    this.error.set(null);
    this.preview.set(null);
    this.busy.set(true);
    try {
      const text = await file.text();
      const parsed = this.store.parseBackup(text);
      this.preview.set(parsed);
      this.status.set('Backup file validated. Review the summary and confirm import.');
    } catch (error) {
      this.error.set(errorMessage(error, 'Invalid backup file.'));
    } finally {
      this.busy.set(false);
      input.value = '';
    }
  }

  async confirmImport(): Promise<void> {
    const preview = this.preview();
    if (!preview) return;
    this.status.set(null);
    this.error.set(null);
    this.busy.set(true);
    try {
      await this.store.importBackup(preview);
      this.preview.set(null);
      this.status.set('Backup restored. All local data was replaced.');
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not import backup. Local data was not changed.'));
    } finally {
      this.busy.set(false);
    }
  }

  cancelImport(): void {
    this.preview.set(null);
    this.status.set(null);
  }

  async saveStartMonth(): Promise<void> {
    this.status.set(null);
    this.error.set(null);
    this.busy.set(true);
    try {
      await this.store.setStartMonth(this.startMonthInput());
      this.status.set('Contribution start month updated.');
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not update start month.'));
    } finally {
      this.busy.set(false);
    }
  }
}
