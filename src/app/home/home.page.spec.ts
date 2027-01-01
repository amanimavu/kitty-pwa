import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { addMonths } from '../core/utils';

import { HomePage } from './home.page';

describe('HomePage', () => {
  let component: HomePage;
  let fixture: ComponentFixture<HomePage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(HomePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the balance and empty states before data is added', () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Kitty balance');
    expect(element.textContent).toContain('No active members yet');
    expect(element.textContent).toContain('No overdue debts');
  });

  it('renders a swipeable metrics carousel with dots', () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('.metric-slide')).toHaveLength(3);
    expect(element.querySelectorAll('.metric-dot')).toHaveLength(3);
    expect(element.querySelector('.metric-carousel')?.classList.contains('metric-carousel')).toBe(true);
  });

  it('blocks moving before the earliest selectable month and allows moving forward', () => {
    const element: HTMLElement = fixture.nativeElement;
    const previous = element.querySelector<HTMLButtonElement>('button[aria-label="Previous month"]');
    const initialMonth = component.selectedMonth();

    expect(previous?.disabled).toBe(true);
    component.shiftMonth(-1);
    expect(component.selectedMonth()).toBe(initialMonth);

    component.shiftMonth(1);
    fixture.detectChanges();
    expect(component.selectedMonth()).toBe(addMonths(initialMonth, 1));
    expect(previous?.disabled).toBe(false);

    component.shiftMonth(-1);
    expect(component.selectedMonth()).toBe(initialMonth);
  });
});
