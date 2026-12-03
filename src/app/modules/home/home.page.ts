import { ChangeDetectionStrategy, Component, computed, CUSTOM_ELEMENTS_SCHEMA, inject, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Destroyable } from '../../shared/utils/destroyable';
import { NavComponent } from '../../shared/components/nav/nav.component'
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component'
import { HeaderComponent } from '../../shared/components/header/header.component'
import { CardNoticiaComponent } from '../home/components/card-noticia/card-noticia.component'
import { CardExpComponent } from '../home/components/card-exp/card-exp.component'
import { TabsComponent } from '../home/components/tabs/tabs.component'
import { HomeSkeletonComponent } from '../../shared/components/home-skeleton/home-skeleton.component';
import { StateViewComponent } from '../../shared/components/state-view/state-view.component';
import { HomeService } from './services/home.service';
import { Category, Post } from '../../shared/interface/home.interface';
import { catchError, of, takeUntil } from 'rxjs';
import { apiErrorMessage } from '../../shared/utils/api-error-message';
import { SeoService } from '../../shared/services/seo.service';
import { OnboardingService } from '../../shared/services/onboarding.service';
import { AdsenseLoaderService } from '../../shared/services/adsense-loader.service';
import { AuthService } from '../../shared/services/auth.service';
import { GamificationStateService } from '../../shared/services/gamification-state.service';
import { SITE_URL } from '../../shared/constants/site-url';
import { toSignal } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-home',
  imports: [NavComponent, LegalFooterComponent, HeaderComponent, CardNoticiaComponent, CardExpComponent, TabsComponent, HomeSkeletonComponent, StateViewComponent, RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HomePage extends Destroyable {
  private readonly homeService = inject(HomeService);
  private readonly seoService = inject(SeoService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly onboarding = inject(OnboardingService);
  private readonly adsense = inject(AdsenseLoaderService);
  private readonly auth = inject(AuthService);
  private readonly gamification = inject(GamificationStateService);

  tabs = signal<Category[]>([]);
  posts = signal<Post[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly xpPerRead = signal(10);

  private readonly authUser = toSignal(this.auth.user$, { initialValue: null });

  readonly showDailyGoalStrip = computed(() => {
    return Boolean(this.authUser()) && this.gamification.initialized();
  });

  readonly dailyGoalDone = computed(
    () => this.gamification.readToday() || this.gamification.readsToday() >= 1
  );

  readonly dailyGoalStreak = computed(() => this.gamification.currentStreak());

  readonly dailyGoalStripText = computed(() => {
    if (this.dailyGoalDone()) {
      return '✓ Meta do dia concluída';
    }
    return `Meta do dia: leia 1 matéria hoje (+${this.xpPerRead()} XP)`;
  });

  readonly firstUnreadLink = computed(() => {
    const unread = this.findUnreadPost(this.posts(), this.tabs());
    if (unread?.categorySlug && unread?.slug) {
      return ['/artigos', unread.categorySlug, unread.slug] as string[];
    }
    return null;
  });

  constructor() {
    super();
    this.seoService.setPage({
      title: 'CityPenha Digital - Conteúdo, Conexão e Interatividade Gamificada',
      description:
        'Mais que informação, um espaço vivo de interação, conhecimento e benefícios. Explore conteúdos, conecte-se com a região e ganhe recompensas participando!',
      url: `${SITE_URL}/home`,
      type: 'website',
    });
    this.seoService.setHomeStructuredData();
    this.load();
  }

  /** Carrega o feed da home. Reutilizado pelo botão "Tentar novamente". */
  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.homeService
      .getResourcesHome()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.tabs.set(response.categories);
          this.posts.set(response.carousel);
          this.loading.set(false);
          this.error.set(null);
          this.maybeStartOnboarding();
          this.loadXpPerRead();
          if (this.hasFeedContent()) {
            this.adsense.enable();
          }
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.error.set(apiErrorMessage(err, 'Não foi possível carregar o início.'));
        },
      });
  }

  private loadXpPerRead(): void {
    this.homeService
      .getGamificationRules()
      .pipe(
        catchError(() => of(null)),
        takeUntil(this.destroy$)
      )
      .subscribe((rules) => {
        if (rules && typeof rules.xpPerRead === 'number' && rules.xpPerRead > 0) {
          this.xpPerRead.set(rules.xpPerRead);
          return;
        }
        const fromFeed =
          this.posts().find((p) => typeof p.xpPerRead === 'number')?.xpPerRead ??
          this.tabs()
            .flatMap((t) => t.posts ?? [])
            .find((p) => typeof p.xpPerRead === 'number')?.xpPerRead;
        if (typeof fromFeed === 'number' && fromFeed > 0) {
          this.xpPerRead.set(fromFeed);
        }
      });
  }

  private findUnreadPost(carousel: Post[], categories: Category[]): Post | null {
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

  /** Tenta recarregar o feed após um erro. */
  reload(): void {
    this.load();
  }

  hasFeedContent(): boolean {
    if (this.posts().length > 0) {
      return true;
    }
    return this.tabs().some((t) => (t.posts?.length ?? 0) > 0);
  }

  trackByPostId(_index: number, post: Post): number | string {
    return post.id || post.slug;
  }

  trackByTabId(_index: number, tab: Category): number {
    return tab.id;
  }

  /** Dispara o onboarding na primeira visita, já com o feed carregado no DOM. */
  private maybeStartOnboarding(): void {
    if (!isPlatformBrowser(this.platformId) || this.onboarding.hasCompleted()) {
      return;
    }
    const firstPost = this.firstArticleContext();
    // setTimeout(0) garante que os alvos [data-tour] já renderizaram.
    setTimeout(() => this.onboarding.start({ firstPost }), 0);
  }

  /** Primeiro post do feed com slug e categoria, usado no passo do artigo. */
  private firstArticleContext(): { slug: string; categorySlug: string } | undefined {
    const candidates: Post[] = [
      ...this.posts(),
      ...this.tabs().flatMap((t) => t.posts ?? []),
    ];
    const post = candidates.find((p) => p?.slug && p?.categorySlug);
    return post ? { slug: post.slug, categorySlug: post.categorySlug } : undefined;
  }
}
