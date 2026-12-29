import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

import { clearFlash, showFlash } from '../core/flash';
import { KittyStoreService } from '../core/kitty-store.service';
import type { ImportPreview } from '../core/models';
import { errorMessage, formatKes, formatMinorAsInput, parseKesToMinor, todayDateKey } from '../core/utils';

function parseIntegerInput(value: string | number | null | undefined): number | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isInteger(parsed) ? parsed : null;
}

@Component({
  selector: 'app-more',
  templateUrl: 'more.page.html',
  styleUrls: ['more.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, FormsModule],
})
export class MorePage {
  readonly store = inject(KittyStoreService);

  readonly startMonthInput = signal(this.store.settings().startMonth);
  readonly monthlyMinimumInput = signal<string | number>(formatMinorAsInput(this.store.settings().monthlyMinimumMinor));
  readonly fixedInterestPercentInput = signal<string | number>(String(this.store.settings().fixedInterestPercent));
  readonly preview = signal<ImportPreview | null>(null);
  readonly status = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  readonly formatKes = formatKes;

  constructor() {
    effect(() => {
      const settings = this.store.settings();
      this.startMonthInput.set(settings.startMonth);
      this.monthlyMinimumInput.set(formatMinorAsInput(settings.monthlyMinimumMinor));
      this.fixedInterestPercentInput.set(String(settings.fixedInterestPercent));
    });
  }

  async exportBackup(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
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
      showFlash(this.status, 'Backup exported.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not export backup.'));
    } finally {
      this.busy.set(false);
    }
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    clearFlash(this.status);
    clearFlash(this.error);
    this.preview.set(null);
    this.busy.set(true);
    try {
      const text = await file.text();
      const parsed = this.store.parseBackup(text);
      this.preview.set(parsed);
      showFlash(this.status, 'Backup file validated. Review the summary and confirm import.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Invalid backup file.'));
    } finally {
      this.busy.set(false);
      input.value = '';
    }
  }

  async confirmImport(): Promise<void> {
    const preview = this.preview();
    if (!preview) return;
    clearFlash(this.status);
    clearFlash(this.error);
    this.busy.set(true);
    try {
      await this.store.importBackup(preview);
      this.preview.set(null);
      showFlash(this.status, 'Backup restored. All local data was replaced.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not import backup. Local data was not changed.'));
    } finally {
      this.busy.set(false);
    }
  }

  cancelImport(): void {
    this.preview.set(null);
    clearFlash(this.status);
  }

  async saveSettings(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    const monthlyMinimumMinor = parseKesToMinor(this.monthlyMinimumInput());
    const fixedInterestPercent = parseIntegerInput(this.fixedInterestPercentInput());

    if (!monthlyMinimumMinor) {
      showFlash(this.error, 'Enter a valid monthly minimum.');
      return;
    }
    if (fixedInterestPercent === null || fixedInterestPercent < 0) {
      showFlash(this.error, 'Enter a whole number for fixed interest.');
      return;
    }

    this.busy.set(true);
    try {
      await this.store.updateSettings({ monthlyMinimumMinor, fixedInterestPercent });
      showFlash(this.status, 'Settings updated.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not update settings.'));
    } finally {
      this.busy.set(false);
    }
  }

  async saveStartMonth(): Promise<void> {
    clearFlash(this.status);
    clearFlash(this.error);
    this.busy.set(true);
    try {
      await this.store.setStartMonth(this.startMonthInput());
      showFlash(this.status, 'Contribution start month updated.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not update start month.'));
    } finally {
      this.busy.set(false);
    }
  }
}
