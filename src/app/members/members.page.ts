import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

import { clearFlash, showFlash } from '../core/flash';
import { KittyStoreService } from '../core/kitty-store.service';
import type { Member } from '../core/models';
import { errorMessage, formatDateTime, formatKes } from '../core/utils';

@Component({
  selector: 'app-members',
  templateUrl: 'members.page.html',
  styleUrls: ['members.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, FormsModule],
})
export class MembersPage {
  readonly store = inject(KittyStoreService);

  readonly newName = signal('');
  readonly editingId = signal<string | null>(null);
  readonly editName = signal('');
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);

  readonly formatKes = formatKes;
  readonly formatDateTime = formatDateTime;

  async addMember(): Promise<void> {
    clearFlash(this.error);
    clearFlash(this.success);
    try {
      const member = await this.store.addMember(this.newName());
      this.newName.set('');
      showFlash(this.success, `${member.name} added.`);
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not add member.'));
    }
  }

  startEdit(member: Member): void {
    this.editingId.set(member.id);
    this.editName.set(member.name);
    clearFlash(this.error);
    clearFlash(this.success);
  }

  cancelEdit(): void {
    this.editingId.set(null);
    this.editName.set('');
  }

  async saveEdit(memberId: string): Promise<void> {
    clearFlash(this.error);
    clearFlash(this.success);
    try {
      await this.store.renameMember(memberId, this.editName());
      this.editingId.set(null);
      this.editName.set('');
      showFlash(this.success, 'Member updated.');
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not update member.'));
    }
  }

  async toggleActive(member: Member): Promise<void> {
    clearFlash(this.error);
    clearFlash(this.success);
    try {
      await this.store.setMemberActive(member.id, !member.active);
      showFlash(this.success, `${member.name} ${member.active ? 'deactivated' : 'reactivated'}.`);
    } catch (error) {
      showFlash(this.error, errorMessage(error, 'Could not update member.'));
    }
  }

  creditFor(memberId: string): number {
    return this.store.memberCredits().get(memberId) ?? 0;
  }
}
