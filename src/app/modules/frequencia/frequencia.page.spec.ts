import { Component, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { FrequencyData } from '../../shared/interface/home.interface';
import { AuthService } from '../../shared/services/auth.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { HomeService } from '../home/services/home.service';
import { FrequenciaPage } from './frequencia.page';

@Component({ selector: 'app-nav', standalone: true, template: '<nav data-testid="app-nav"></nav>' })
class NavStub {}

describe('FrequenciaPage (P0-08 canonical streak)', () => {
  let fixture: ComponentFixture<FrequenciaPage>;
  let component: FrequenciaPage;
  let getFrequency: jasmine.Spy;

  async function render(data: FrequencyData): Promise<HTMLElement> {
    getFrequency.and.returnValue(of(data));
    fixture = TestBed.createComponent(FrequenciaPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function streakText(el: HTMLElement): string {
    return el.querySelector('[data-testid="frequency-streak-number"]')?.textContent?.trim() ?? '';
  }

  function checkedWeekdays(el: HTMLElement): number[] {
    return Array.from(el.querySelectorAll('.week-days .day-circle'))
      .map((c, i) => (c.classList.contains('checked') ? i : -1))
      .filter((i) => i >= 0);
  }

  beforeEach(async () => {
    getFrequency = jasmine.createSpy('getFrequency');
    await TestBed.configureTestingModule({
      imports: [FrequenciaPage],
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: HomeService,
          useValue: {
            getFrequency,
            getResourcesHome: () =>
              of({
                categories: [],
                carousel: [
                  {
                    id: 9,
                    slug: 'unread',
                    title: 'Unread',
                    author: { name: 'A', avatarUrl: '' },
                    tags: [],
                    readingTime: 2,
                    image: '',
                    categories: [1],
                    categoryName: 'Geral',
                    categorySlug: 'geral',
                    viewed: false,
                    xpPerRead: 10,
                  },
                ],
              }),
            getGamificationRules: () => of({ xpPerRead: 10, xpPerComment: 1, xpPerExperienceComment: 1 }),
          },
        },
        { provide: AuthService, useValue: { user$: of({ uid: 'firebase-user-1' }) } },
        { provide: MatDialog, useValue: jasmine.createSpyObj<MatDialog>('MatDialog', ['open']) },
        {
          provide: SeoService,
          useValue: jasmine.createSpyObj<SeoService>('SeoService', ['setNoIndexPage']),
        },
        {
          provide: FeedbackService,
          useValue: jasmine.createSpyObj<FeedbackService>('FeedbackService', ['showSuccess', 'showError']),
        },
      ],
    })
      .overrideComponent(FrequenciaPage, {
        remove: { imports: [NavComponent] },
        add: { imports: [NavStub] },
      })
      .compileComponents();
  });

  it('renders bottom nav and Meta do dia pending CTA to an unread article', async () => {
    const el = await render({
      daysWithReads: ['2026-11-28'],
      today: '2026-11-29',
      readsToday: 0,
      currentStreak: 3,
      readToday: false,
      graceActive: true,
    });

    expect(el.querySelector('[data-testid="app-nav"]')).not.toBeNull();
    expect(el.querySelector('.frequencia-page app-nav')).toBeNull();
    const goal = el.querySelector('[data-testid="frequency-daily-goal"]');
    expect(goal?.textContent).toContain('Leia 1 matéria hoje para manter sua sequência');
    const cta = el.querySelector('[data-testid="frequency-daily-goal-cta"]') as HTMLAnchorElement | null;
    expect(cta).not.toBeNull();
    expect(cta?.getAttribute('href') || component.dailyGoalCtaLink()).toContain('unread');
  });

  it('shows Meta do dia completed when readsToday >= 1', async () => {
    const el = await render({
      daysWithReads: ['2026-11-29'],
      today: '2026-11-29',
      readsToday: 1,
      currentStreak: 1,
      readToday: true,
      graceActive: false,
    });

    expect(el.querySelector('[data-testid="frequency-daily-goal"]')?.textContent).toContain(
      'Meta de leitura de hoje concluída'
    );
    expect(el.querySelector('[data-testid="frequency-daily-goal-cta"]')).toBeNull();
  });

  it('Sunday morning after a Thu–Sat streak shows the API streak and the grace hint (never "00")', async () => {
    const el = await render({
      daysWithReads: ['2026-11-26', '2026-11-27', '2026-11-28'],
      today: '2026-11-29',
      currentStreak: 3,
      readToday: false,
      graceActive: true,
    });

    expect(streakText(el)).toBe('03');
    expect(component.streakDays()).toBe(3);
    const hint = el.querySelector('[data-testid="frequency-grace-hint"]');
    expect(hint?.textContent?.trim()).toBe('Leia hoje para manter sua sequência ativa.');
    expect(hint?.getAttribute('role')).toBe('status');
    // New week row (Sun→Sat): only Sunday exists so far and it is unread.
    expect(checkedWeekdays(el)).toEqual([]);
    expect(el.querySelectorAll('.week-days .day-circle')[0].classList).toContain('today-not-read');
  });

  it('after reading on Sunday the hint disappears and the streak keeps growing across the week boundary', async () => {
    const el = await render({
      daysWithReads: ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'],
      today: '2026-11-29',
      currentStreak: 4,
      readToday: true,
      graceActive: false,
    });

    expect(streakText(el)).toBe('04');
    expect(el.querySelector('[data-testid="frequency-grace-hint"]')).toBeNull();
    expect(checkedWeekdays(el)).toEqual([0]);
  });

  it('renders the API value even when it differs from what the client would derive', async () => {
    const el = await render({
      daysWithReads: ['2026-11-28'],
      today: '2026-11-29',
      currentStreak: 12,
      readToday: false,
      graceActive: true,
    });

    expect(streakText(el)).toBe('12');
  });

  it('broken streak shows 00, no hint and no checked weekdays', async () => {
    const el = await render({
      daysWithReads: ['2026-11-26'],
      today: '2026-11-30',
      currentStreak: 0,
      readToday: false,
      graceActive: false,
    });

    expect(streakText(el)).toBe('00');
    expect(el.querySelector('[data-testid="frequency-grace-hint"]')).toBeNull();
    expect(checkedWeekdays(el)).toEqual([]);
  });

  it('hint is never shown with a zero streak even if graceActive is inconsistently true', async () => {
    const el = await render({
      daysWithReads: [],
      today: '2026-11-29',
      currentStreak: 0,
      readToday: false,
      graceActive: true,
    });

    expect(el.querySelector('[data-testid="frequency-grace-hint"]')).toBeNull();
  });

  it('falls back to the contiguous tail without a week reset when currentStreak is absent', async () => {
    const el = await render({
      daysWithReads: ['2026-11-27', '2026-11-28'],
      today: '2026-11-29',
    });

    expect(streakText(el)).toBe('02');
    expect(el.querySelector('[data-testid="frequency-grace-hint"]')).toBeNull();
  });

  it('share text uses the canonical streak', async () => {
    await render({
      daysWithReads: ['2026-11-26', '2026-11-27', '2026-11-28'],
      today: '2026-11-29',
      currentStreak: 3,
      readToday: false,
      graceActive: true,
    });
    const shareSpy = jasmine.createSpy('share').and.resolveTo(undefined);
    const nav = navigator as Navigator & { share?: unknown; canShare?: unknown };
    const originalShare = Object.getOwnPropertyDescriptor(nav, 'share');
    const originalCanShare = Object.getOwnPropertyDescriptor(nav, 'canShare');
    Object.defineProperty(nav, 'share', { value: shareSpy, configurable: true });
    Object.defineProperty(nav, 'canShare', { value: () => true, configurable: true });
    try {
      await component.share();
      expect(shareSpy).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          text: 'Estou com 3 dias seguidos! O conhecimento cresce com a frequência.',
        })
      );
    } finally {
      if (originalShare) Object.defineProperty(nav, 'share', originalShare);
      else delete (nav as { share?: unknown }).share;
      if (originalCanShare) Object.defineProperty(nav, 'canShare', originalCanShare);
      else delete (nav as { canShare?: unknown }).canShare;
    }
  });
});
