import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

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
});
