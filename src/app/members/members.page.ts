import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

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
    this.error.set(null);
    this.success.set(null);
    try {
      const member = await this.store.addMember(this.newName());
      this.newName.set('');
      this.success.set(`${member.name} added.`);
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not add member.'));
    }
  }

  startEdit(member: Member): void {
    this.editingId.set(member.id);
    this.editName.set(member.name);
    this.error.set(null);
    this.success.set(null);
  }

  cancelEdit(): void {
    this.editingId.set(null);
    this.editName.set('');
  }

  async saveEdit(memberId: string): Promise<void> {
    this.error.set(null);
    this.success.set(null);
    try {
      await this.store.renameMember(memberId, this.editName());
      this.editingId.set(null);
      this.editName.set('');
      this.success.set('Member updated.');
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not update member.'));
    }
  }

  async toggleActive(member: Member): Promise<void> {
    this.error.set(null);
    this.success.set(null);
    try {
      await this.store.setMemberActive(member.id, !member.active);
      this.success.set(`${member.name} ${member.active ? 'deactivated' : 'reactivated'}.`);
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not update member.'));
    }
  }

  creditFor(memberId: string): number {
    return this.store.memberCredits().get(memberId) ?? 0;
  }
}
