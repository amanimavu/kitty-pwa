import { resolveSwipeTab, shouldIgnoreSwipeTarget } from './tabs.page';

describe('tab swipe helpers', () => {
  it('resolves the next or previous tab for horizontal swipes', () => {
    expect(resolveSwipeTab('/tabs/home', -120, 10, 300)).toBe('members');
    expect(resolveSwipeTab('/tabs/members', 120, 10, 300)).toBe('home');
    expect(resolveSwipeTab('/tabs/contributions?year=2027', -120, 10, 300)).toBe('debts');
    expect(resolveSwipeTab('/tabs/more', 120, 10, 300)).toBe('debts');
  });

  it('does not wrap past the first or last tab', () => {
    expect(resolveSwipeTab('/tabs/home', 120, 10, 300)).toBeNull();
    expect(resolveSwipeTab('/tabs/more', -120, 10, 300)).toBeNull();
  });

  it('ignores vertical, short, slow, and nested-route gestures', () => {
    expect(resolveSwipeTab('/tabs/home', -120, 120, 300)).toBeNull();
    expect(resolveSwipeTab('/tabs/home', -30, 0, 300)).toBeNull();
    expect(resolveSwipeTab('/tabs/home', -120, 0, 1200)).toBeNull();
    expect(resolveSwipeTab('/tabs/debts/debt_123', -120, 0, 300)).toBeNull();
    expect(resolveSwipeTab('/tabs/debts/debt_123/pay?from=list', 120, 0, 300)).toBeNull();
  });

  it('ignores touches starting inside controls, modals, the tab bar, or horizontal scrollers', () => {
    const tabs = document.createElement('ion-tabs');
    const content = document.createElement('div');
    const contentChild = document.createElement('p');
    const carousel = document.createElement('div');
    carousel.className = 'metric-carousel';
    const carouselChild = document.createElement('div');
    const input = document.createElement('input');
    const tabBar = document.createElement('div');
    tabBar.className = 'tab-bar';
    tabBar.setAttribute('data-no-tab-swipe', '');

    carousel.append(carouselChild);
    content.append(contentChild, carousel, input, tabBar);
    tabs.append(content);
    document.body.append(tabs);

    expect(shouldIgnoreSwipeTarget(contentChild)).toBe(false);
    expect(shouldIgnoreSwipeTarget(carouselChild)).toBe(true);
    expect(shouldIgnoreSwipeTarget(input)).toBe(true);
    expect(shouldIgnoreSwipeTarget(tabBar)).toBe(true);

    tabs.remove();
  });
});
