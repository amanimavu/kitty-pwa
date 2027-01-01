import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';

import { ContributionsPage } from './contributions.page';

describe('ContributionsPage', () => {
  let component: ContributionsPage;
  let fixture: ComponentFixture<ContributionsPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContributionsPage],
    }).compileComponents();

    fixture = TestBed.createComponent(ContributionsPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders the year selector and 12 month tiles', () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.year-label')?.textContent?.trim()).toBe(String(new Date().getFullYear()));
    expect(element.querySelectorAll('.month-tile')).toHaveLength(12);
  });

  it('moves to later years and keeps the selected month number', () => {
    const initialMonth = component.selectedMonth().slice(5);
    const initialYear = component.selectedYear();

    component.shiftYear(1);
    fixture.detectChanges();

    expect(component.selectedYear()).toBe(initialYear + 1);
    expect(component.selectedMonth()).toBe(`${initialYear + 1}-${initialMonth}`);
  });

  it('restricts selection to the earliest selectable month and year', () => {
    const year = new Date().getFullYear();
    const startMonth = `${year}-06`;
    component.store.settings.set({ ...component.store.settings(), startMonth });
    component.store.allocations.set([]);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    const previousYear = element.querySelector<HTMLButtonElement>('button[aria-label="Previous year"]');
    const tiles = Array.from(element.querySelectorAll<HTMLButtonElement>('.month-tile'));

    expect(previousYear?.disabled).toBe(true);
    component.shiftYear(-1);
    expect(component.selectedYear()).toBe(year);

    expect(tiles.slice(0, 5).every((tile) => tile.disabled)).toBe(true);
    expect(tiles[5].disabled).toBe(false);

    component.selectMonth(`${year}-01`);
    expect(component.selectedMonth() >= startMonth).toBe(true);

    component.selectMonth(`${year}-07`);
    expect(component.selectedMonth()).toBe(`${year}-07`);
  });

  it('opens the contribution form in a modal', () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(component.formOpen()).toBe(false);

    const button = element.querySelector<HTMLButtonElement>('.record-btn');
    button?.click();
    fixture.detectChanges();

    expect(component.formOpen()).toBe(true);
  });
});
