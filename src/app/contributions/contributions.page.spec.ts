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

  it('moves between years and keeps the selected month number', () => {
    const initialMonth = component.selectedMonth().slice(5);
    const initialYear = component.selectedYear();

    component.shiftYear(-1);
    fixture.detectChanges();

    expect(component.selectedYear()).toBe(initialYear - 1);
    expect(component.selectedMonth()).toBe(`${initialYear - 1}-${initialMonth}`);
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
