import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, PLATFORM_ID, signal } from '@angular/core';
import { apiErrorMessage } from '../../shared/utils/api-error-message';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { catchError, of, take } from 'rxjs';
import { HomeService } from '../home/services/home.service';
import { LoginRequiredDialogComponent } from '../../shared/components/login-required-dialog/login-required-dialog.component';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { AuthService } from '../../shared/services/auth.service';
import { SeoService } from '../../shared/services/seo.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SITE_URL } from '../../shared/constants/site-url';
import { Post } from '../../shared/interface/home.interface';

const WEEKDAY_LETTERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export interface DayStatus {
  /** Stable key for @for track (calendar cell identity). */
  cellKey: string;
  date: number;
  isCurrentMonth: boolean;
  isActive: boolean;
  isTodayOrCurrent: boolean;
  /** True when it's today but today is not in daysWithReads (gray background). */
  isTodayNotRead: boolean;
}

/** Local calendar YYYY-MM-DD (avoid UTC `toISOString` day shifts). */
function toYmdLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Returns the previous day in YYYY-MM-DD format. */
function previousDayKey(dateKey: string): string {
  const d = new Date(dateKey + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return toYmdLocal(d);
}

/** Sunday (start) of the week containing `dateKey` (UI week: Sun–Sat). */
function sundayOfWeekContaining(dateKey: string): string {
  const d = new Date(dateKey + 'T12:00:00');
  const dow = d.getDay();
  d.setDate(d.getDate() - dow);
  return toYmdLocal(d);
}

@Component({
  selector: 'app-frequencia',
  standalone: true,
  imports: [RouterLink, CommonModule, LegalFooterComponent, NavComponent],
  templateUrl: './frequencia.page.html',
  styleUrl: './frequencia.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FrequenciaPage implements OnInit {
  private readonly homeService = inject(HomeService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly seoService = inject(SeoService);
  private readonly feedback = inject(FeedbackService);

  readonly weekDayLetters = WEEKDAY_LETTERS;
  readonly weekDayLabels = WEEKDAY_LABELS;

  /** Displayed month/year for calendar */
  readonly currentMonth = signal(new Date());

  /** Full dates (YYYY-MM-DD) that are part of the streak (light red). Only these months will show highlight. */
  readonly streakDateStrings = signal<string[]>([]);
  /** Full date (YYYY-MM-DD) of the most recent active day (solid red). */
  readonly currentStreakDateString = signal<string>('');

  /** Canonical streak from GET /user/me/frequency (Brazil calendar, 1-day grace); null if absent. */
  private readonly apiCurrentStreak = signal<number | null>(null);
  readonly readToday = signal(false);
  readonly graceActive = signal(false);
  readonly readsToday = signal(0);
  /** CTA target for Meta do dia — unread article route or `/home`. */
  readonly dailyGoalCtaLink = signal<string | any[]>('/home');
  readonly xpPerRead = signal(10);

  /** Last date (YYYY-MM-DD) of the streak — most recent in daysWithReads. Streak count ends here. */
  private readonly lastStreakDate = computed(() => {
    const dates = this.streakDateStrings();
    if (dates.length === 0) return '';
    return [...dates].sort()[dates.length - 1];
  });

  /** Set of dates (YYYY-MM-DD) that form the current consecutive streak (last day + previous consecutive). */
  private readonly consecutiveStreakDateSet = computed(() => {
    const cursor = this.lastStreakDate();
    if (!cursor) return new Set<string>();
    const streakDates = this.streakDateStrings();
    const allSet = new Set(streakDates);
    const result = new Set<string>();
    let c = cursor;
    for (; ;) {
      result.add(c);
      const prev = previousDayKey(c);
      if (!allSet.has(prev)) break;
      c = prev;
    }
    return result;
  });

  /**
   * True when the most recent read is today or yesterday (no calendar gap without a read before today).
   * If the last read was earlier, the streak is broken even if the tail block has length 1.
   */
  private readonly lastReadContiguousWithToday = computed(() => {
    const todayStr = this.currentStreakDateString();
    const last = this.lastStreakDate();
    if (!todayStr || !last) return false;
    if (last === todayStr) return true;
    return last === previousDayKey(todayStr);
  });

  /** Seven YYYY-MM-DD keys (Sun→Sat) for the week containing `today`. */
  private readonly currentWeekDateKeys = computed(() => {
    const todayStr = this.currentStreakDateString();
    if (!todayStr) return [] as string[];
    const sun = new Date(sundayOfWeekContaining(todayStr) + 'T12:00:00');
    const keys: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(sun);
      d.setDate(sun.getDate() + i);
      keys.push(toYmdLocal(d));
    }
    return keys;
  });

  /**
   * Streak shown in the summary: the backend `currentStreak` (same rule as the mission engine).
   * Fallback for older payloads: tail block ending today/yesterday (no week-boundary reset).
   */
  readonly streakDays = computed(() => {
    const fromApi = this.apiCurrentStreak();
    if (fromApi != null) return fromApi;
    return this.lastReadContiguousWithToday() ? this.consecutiveStreakDateSet().size : 0;
  });

  /** Streak still alive only thanks to yesterday's read: nudge the user to read today. */
  readonly showGraceHint = computed(
    () => this.graceActive() && !this.readToday() && this.streakDays() > 0
  );

  /** Meta do dia completed when at least one distinct read today. */
  readonly dailyGoalCompleted = computed(
    () => this.readsToday() >= 1 || this.readToday()
  );

  readonly dailyGoalMessage = computed(() => {
    if (this.dailyGoalCompleted()) {
      return '✓ Meta de leitura de hoje concluída!';
    }
    if (this.streakDays() > 0) {
      return 'Leia 1 matéria hoje para manter sua sequência';
    }
    return 'Leia 1 matéria hoje para começar sua sequência';
  });

  /** Streak number with leading zero when < 10 (e.g. 05, 09). */
  readonly streakDaysFormatted = computed(() => {
    const n = this.streakDays();
    return n < 10 ? '0' + n : String(n);
  });

  calendarDays = signal<DayStatus[]>([]);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  constructor() {
    this.buildCalendar();
  }

  ngOnInit(): void {
    this.seoService.setNoIndexPage({
      title: 'Frequência de Leitura',
      description: 'Acompanhe sua sequência de leitura diária e construa o hábito de se informar com o CityPenha.',
      url: `${SITE_URL}/frequencia`,
    });

    // Não usar auth.currentUser aqui: no carregamento direto da rota o Firebase ainda pode
    // não ter restaurado a sessão. user$ emite após o estado inicial estar definido.
    this.authService.user$
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((firebaseUser) => {
        if (!firebaseUser) {
          this.loading.set(false);
          if (isPlatformBrowser(this.platformId)) {
            this.dialog.open(LoginRequiredDialogComponent, {
              data: { action: 'frequency', noRedirect: true },
            }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
          }
          return;
        }

        this.homeService
          .getFrequency()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (data) => {
              this.streakDateStrings.set(data.daysWithReads ?? []);
              this.currentStreakDateString.set(data.today ?? '');
              this.apiCurrentStreak.set(
                typeof data.currentStreak === 'number' ? Math.max(0, data.currentStreak) : null
              );
              this.readToday.set(data.readToday === true);
              this.graceActive.set(data.graceActive === true);
              this.readsToday.set(
                typeof data.readsToday === 'number' ? Math.max(0, data.readsToday) : data.readToday ? 1 : 0
              );
              this.buildCalendar();
              this.loading.set(false);
              this.error.set(null);
              this.resolveDailyGoalCta();
            },
            error: (err: unknown) => {
              this.loading.set(false);
              this.error.set(apiErrorMessage(err, 'Não foi possível carregar a frequência.'));
            },
          });
      });
  }

  /** Pick first unread feed article for the Meta do dia CTA; fall back to `/home`. */
  private resolveDailyGoalCta(): void {
    this.homeService
      .getResourcesHome()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((feed) => {
        const unread = this.findUnreadPost(feed?.carousel ?? [], feed?.categories ?? []);
        if (unread?.categorySlug && unread?.slug) {
          this.dailyGoalCtaLink.set(['/artigos', unread.categorySlug, unread.slug]);
        } else {
          this.dailyGoalCtaLink.set('/home');
        }
        const xp = unread?.xpPerRead;
        if (typeof xp === 'number' && xp > 0) {
          this.xpPerRead.set(xp);
        }
      });

    this.homeService
      .getGamificationRules()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((rules) => {
        if (rules && typeof rules.xpPerRead === 'number' && rules.xpPerRead > 0) {
          this.xpPerRead.set(rules.xpPerRead);
        }
      });
  }

  private findUnreadPost(carousel: Post[], categories: { posts?: Post[] }[]): Post | null {
    for (const p of carousel) {
      if (p && !p.viewed && p.slug && p.categorySlug) return p;
    }
    for (const cat of categories) {
      for (const p of cat.posts ?? []) {
        if (p && !p.viewed && p.slug && p.categorySlug) return p;
      }
    }
    return null;
  }

  /** Weekday index (0–6) when today is set but not in daysWithReads; otherwise -1. */
  readonly todayNotReadWeekday = computed(() => {
    const todayStr = this.currentStreakDateString();
    if (!todayStr) return -1;
    if (this.streakDateStrings().includes(todayStr)) return -1;
    const day = new Date(todayStr + 'T12:00:00').getDay();
    return Number.isNaN(day) ? -1 : day;
  });

  isChecked(weekdayIndex: number): boolean {
    if (this.streakDays() <= 0 || !this.lastReadContiguousWithToday()) return false;
    const keys = this.currentWeekDateKeys();
    const dateStr = keys[weekdayIndex];
    if (!dateStr) return false;
    return this.consecutiveStreakDateSet().has(dateStr);
  }

  /** True when this weekday is today and today is not in daysWithReads (show gray circle). */
  isTodayNotReadCell(weekdayIndex: number): boolean {
    return this.todayNotReadWeekday() === weekdayIndex;
  }

  prevMonth(): void {
    const d = new Date(this.currentMonth());
    d.setMonth(d.getMonth() - 1);
    this.currentMonth.set(d);
    this.buildCalendar();
  }

  nextMonth(): void {
    const d = new Date(this.currentMonth());
    d.setMonth(d.getMonth() + 1);
    this.currentMonth.set(d);
    this.buildCalendar();
  }

  monthYearLabel(): string {
    const str = this.currentMonth().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const capitalized = str.charAt(0).toUpperCase() + str.slice(1);
    return capitalized.replace(/\s+de\s+/i, ' ');
  }

  private dateKey(year: number, month: number, day: number): string {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  private dayStatusForDateKey(
    dateKey: string,
    dateDisplay: number,
    isCurrentMonth: boolean,
    cellKey: string,
    streakSet: Set<string>,
    todayStr: string
  ): DayStatus {
    const isInStreak = streakSet.has(dateKey);
    const isToday = dateKey === todayStr;
    return {
      cellKey,
      date: dateDisplay,
      isCurrentMonth,
      isActive: isInStreak,
      isTodayOrCurrent: isToday && isInStreak,
      isTodayNotRead: isToday && !isInStreak,
    };
  }

  private buildCalendar(): void {
    const month = this.currentMonth();
    const year = month.getFullYear();
    const monthIndex = month.getMonth();

    const first = new Date(year, monthIndex, 1);
    const last = new Date(year, monthIndex + 1, 0);
    const startWeekday = first.getDay();
    const daysInMonth = last.getDate();

    const streakSet = new Set(this.streakDateStrings());
    const todayStr = this.currentStreakDateString();

    const days: DayStatus[] = [];

    // Leading cells (previous month) — same read/today rules as current month
    for (let i = 0; i < startWeekday; i++) {
      const prevMonth = new Date(year, monthIndex, -startWeekday + i + 1);
      const pk = this.dateKey(prevMonth.getFullYear(), prevMonth.getMonth(), prevMonth.getDate());
      days.push(
        this.dayStatusForDateKey(pk, prevMonth.getDate(), false, `cal-${pk}`, streakSet, todayStr)
      );
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = this.dateKey(year, monthIndex, d);
      days.push(
        this.dayStatusForDateKey(dateStr, d, true, dateStr, streakSet, todayStr)
      );
    }

    // Trailing cells (next month)
    const total = days.length;
    const remainder = total % 7;
    const fill = remainder === 0 ? 0 : 7 - remainder;
    for (let i = 0; i < fill; i++) {
      const nextCell = new Date(year, monthIndex, daysInMonth + i + 1);
      const nk = this.dateKey(nextCell.getFullYear(), nextCell.getMonth(), nextCell.getDate());
      days.push(
        this.dayStatusForDateKey(nk, nextCell.getDate(), false, `cal-${nk}`, streakSet, todayStr)
      );
    }

    this.calendarDays.set(days);
  }

  async share(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const url = window.location.href;
    const shareData: ShareData = {
      title: 'Frequência - CityPenha',
      text: `Estou com ${this.streakDays()} dias seguidos! O conhecimento cresce com a frequência.`,
      url,
    };

    if (navigator.share && (navigator.canShare == null || navigator.canShare(shareData))) {
      try {
        await navigator.share(shareData);
      } catch (e) {
        if (e instanceof Error && e.name !== 'AbortError') {
          await this.fallbackCopyToClipboard(url);
        }
      }
    } else {
      await this.fallbackCopyToClipboard(url);
    }
  }

  private async fallbackCopyToClipboard(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.feedback.showSuccess('Link copiado!', 2500);
    } catch {
      const el = document.createElement('input');
      el.value = url;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      this.feedback.showSuccess('Link copiado!', 2500);
    }
  }
}
