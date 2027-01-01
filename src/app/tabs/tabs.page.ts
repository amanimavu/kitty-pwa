import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cashOutline, homeOutline, peopleOutline, receiptOutline, settingsOutline } from 'ionicons/icons';

export const SWIPE_TABS = ['home', 'members', 'contributions', 'debts', 'more'] as const;
export type SwipeTab = (typeof SWIPE_TABS)[number];

const SWIPE_MIN_DISTANCE = 60;
const SWIPE_MAX_DURATION_MS = 800;
const SWIPE_HORIZONTAL_RATIO = 1.5;
const IGNORED_SWIPE_SELECTOR =
  'ion-modal, ion-popover, ion-alert, ion-action-sheet, ion-toast, ion-tab-bar, input, select, textarea, ion-input, ion-select, ion-textarea, [data-no-tab-swipe]';

export function resolveSwipeTab(
  currentUrl: string,
  deltaX: number,
  deltaY: number,
  elapsedMs: number,
): SwipeTab | null {
  if (elapsedMs < 0 || elapsedMs > SWIPE_MAX_DURATION_MS) return null;
  if (Math.abs(deltaX) < SWIPE_MIN_DISTANCE) return null;
  if (Math.abs(deltaX) < Math.abs(deltaY) * SWIPE_HORIZONTAL_RATIO) return null;

  const path = currentUrl.split(/[?#]/, 1)[0]?.replace(/\/+$/, '') ?? '';
  const prefix = '/tabs/';
  if (!path.startsWith(prefix)) return null;

  const currentTab = path.slice(prefix.length);
  const currentIndex = (SWIPE_TABS as readonly string[]).indexOf(currentTab);
  if (currentIndex < 0) return null;

  const direction = deltaX < 0 ? 1 : -1;
  const targetIndex = currentIndex + direction;
  if (targetIndex < 0 || targetIndex >= SWIPE_TABS.length) return null;

  return SWIPE_TABS[targetIndex] ?? null;
}

export function shouldIgnoreSwipeTarget(target: EventTarget | null): boolean {
  let element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!element) return false;
  if (element.closest(IGNORED_SWIPE_SELECTOR)) return true;

  while (element && element.tagName !== 'ION-TABS') {
    if (element.classList.contains('metric-carousel')) return true;
    const style = getComputedStyle(element);
    if (/(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1) {
      return true;
    }
    element = element.parentElement;
  }
  return false;
}

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel],
})
export class TabsPage {
  private readonly router = inject(Router);
  private touchStartX: number | null = null;
  private touchStartY = 0;
  private touchStartTime = 0;

  constructor() {
    addIcons({
      homeOutline,
      peopleOutline,
      cashOutline,
      receiptOutline,
      settingsOutline,
    });
  }

  onTouchStart(event: TouchEvent): void {
    this.resetGesture();
    const touch = event.touches[0];
    if (event.touches.length !== 1 || !touch) return;
    if (shouldIgnoreSwipeTarget(event.target)) return;
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    this.touchStartTime = Date.now();
  }

  onTouchMove(event: TouchEvent): void {
    if (event.touches.length > 1) this.resetGesture();
  }

  onTouchEnd(event: TouchEvent): void {
    if (this.touchStartX === null) return;
    const touch = event.changedTouches[0];
    const startX = this.touchStartX;
    const startY = this.touchStartY;
    const elapsedMs = Date.now() - this.touchStartTime;
    this.resetGesture();
    if (!touch) return;

    const targetTab = resolveSwipeTab(this.router.url, touch.clientX - startX, touch.clientY - startY, elapsedMs);
    if (!targetTab) return;
    void this.router.navigate(['/tabs', targetTab], { replaceUrl: true });
  }

  onTouchCancel(): void {
    this.resetGesture();
  }

  private resetGesture(): void {
    this.touchStartX = null;
    this.touchStartY = 0;
    this.touchStartTime = 0;
  }
}
