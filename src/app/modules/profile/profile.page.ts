import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  PLATFORM_ID,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Destroyable } from '../../shared/utils/destroyable';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { ProfilePageHeaderComponent } from '../../shared/components/profile-page-header/profile-page-header.component';
import { AuthService } from '../../shared/services/auth.service';
import { UserStateService } from '../../core/state/user-state.service';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { catchError, distinctUntilChanged, of, switchMap, takeUntil, tap } from 'rxjs';
import {
  User,
  UserStat,
  PublicUser,
  UserMePayload,
  MissionApiItem,
  BadgeApiItem,
  UserLevelProgressSnapshot,
  UserLedgerItem,
} from '../../shared/interface/home.interface';
import { HomeService } from '../home/services/home.service';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { apiErrorMessage } from '../../shared/utils/api-error-message';
import { OnboardingService } from '../../shared/services/onboarding.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { SITE_URL } from '../../shared/constants/site-url';
import {
  levelNextStepLabel,
  missionsBandPercent,
  xpBandPercent,
} from '../../shared/utils/level-progress-label';
import {
  MappedMissionCard,
  apiMissionToMissionCard,
} from '../../shared/utils/mission-display';
import { BadgeDetailDialogComponent } from './badge-detail-dialog/badge-detail-dialog.component';

type ProfileTab = 'geral' | 'missoes' | 'extrato' | 'loja';

const LEDGER_PAGE_SIZE = 20;

@Component({
  selector: 'app-profile',
  imports: [NavComponent, LegalFooterComponent, CommonModule, RouterLink, ProfilePageHeaderComponent],
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss', './profile.page.tabs.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProfilePage extends Destroyable implements AfterViewInit {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly userState = inject(UserStateService);
  private readonly homeService = inject(HomeService);
  private readonly missionFeedback = inject(MissionFeedbackService);
  private readonly onboarding = inject(OnboardingService);
  private readonly feedback = inject(FeedbackService);
  private readonly seo = inject(SeoService);
  private readonly dialog = inject(MatDialog);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly platformId = inject(PLATFORM_ID);
  private static readonly XP_ICON = 'assets/xp-icon.svg';
  private static readonly MISSION_ICON = 'assets/mission-icon.svg';
  private static readonly COIN_ICON = 'assets/coin-icon.svg';
  private static readonly CALENDAR_ICON = 'assets/calendar-icon.svg';

  /** Lado do viewBox SVG do anel — deve bater com o `.avatar-wrapper` em px. */
  private static readonly RING_SIZE = 160;
  /** Raio dos cantos arredondados (squircle) — deve bater com o SCSS. */
  private static readonly RING_RADIUS = 28;
  /** Inset do stroke dentro do viewBox (para evitar clipping). */
  private static readonly RING_INSET = 4;

  @ViewChild('levelBadge', { static: false })
  private levelBadgeRef?: ElementRef<HTMLElement>;
  @ViewChild('avatarWrapper', { static: false })
  private avatarWrapperRef?: ElementRef<HTMLElement>;

  /** Largura medida da tag "Nível N" relativa ao avatar (em unidades do viewBox 0–160). */
  private readonly badgeWidthVb = signal<number>(64);

  /** `d` do caminho do anel de progresso — começa na borda esquerda da tag e termina na direita. */
  readonly progressPath = computed<string>(() => {
    const size = ProfilePage.RING_SIZE;
    const r = ProfilePage.RING_RADIUS;
    const inset = ProfilePage.RING_INSET;
    const half = Math.max(8, Math.min(size / 2 - r - 2, this.badgeWidthVb() / 2));
    const startX = size / 2 - half;
    const endX = size / 2 + half;
    const bottom = size - inset;
    const top = inset;
    const left = inset;
    const right = size - inset;
    // Sentido horário a partir da borda esquerda da tag.
    return [
      `M ${startX} ${bottom}`,
      `H ${left + r}`,
      `A ${r} ${r} 0 0 1 ${left} ${bottom - r}`,
      `V ${top + r}`,
      `A ${r} ${r} 0 0 1 ${left + r} ${top}`,
      `H ${right - r}`,
      `A ${r} ${r} 0 0 1 ${right} ${top + r}`,
      `V ${bottom - r}`,
      `A ${r} ${r} 0 0 1 ${right - r} ${bottom}`,
      `H ${endX}`,
    ].join(' ');
  });

  user = signal<User>({
    name: '',
    about: '',
    level: 1,
    avatarUrl: '',
  });

  /**
   * Progresso (0–100) do nível atual até o próximo nível.
   * Starts at 0 until GET /user/me arrives (no fake placeholder).
   */
  readonly levelProgress = signal<number>(0);
  readonly levelProgressDetail = signal<UserLevelProgressSnapshot | null>(null);
  readonly activeTab = signal<ProfileTab>('geral');

  /** Extrato (P1-09): lazy-loaded on first tab activation. */
  readonly ledgerItems = signal<UserLedgerItem[]>([]);
  readonly ledgerNextCursor = signal<string | null>(null);
  readonly ledgerLoading = signal(false);
  readonly ledgerLoadingMore = signal(false);
  readonly ledgerError = signal<string | null>(null);
  readonly ledgerLoaded = signal(false);
  readonly missions = signal<MissionApiItem[]>([]);
  readonly missionCards = computed(() =>
    this.missions().map((item) => apiMissionToMissionCard(item))
  );
  readonly badges = signal<BadgeApiItem[]>([]);
  /** All badges: earned first, then locked by highest progress ratio. */
  readonly medalSlots = computed(() => {
    const list = [...this.badges()];
    list.sort((a, b) => {
      if (a.earned !== b.earned) return a.earned ? -1 : 1;
      if (a.earned && b.earned) {
        const aAt = a.earnedAt ? Date.parse(a.earnedAt) : 0;
        const bAt = b.earnedAt ? Date.parse(b.earnedAt) : 0;
        return bAt - aAt;
      }
      return this.badgeProgressRatio(b) - this.badgeProgressRatio(a);
    });
    return list;
  });

  readonly xpBarPercent = computed(() => xpBandPercent(this.levelProgressDetail()));
  readonly missionsBarPercent = computed(() => missionsBandPercent(this.levelProgressDetail()));
  readonly levelNextStep = computed(() => levelNextStepLabel(this.levelProgressDetail()));
  readonly showLevelBars = computed(() => this.levelProgressDetail()?.nextLevel != null);

  stats: UserStat[] = [];

  /** True while GET /user/me is in flight (utilizador Firebase autenticado). */
  readonly apiLoading = signal(false);
  readonly apiError = signal<string | null>(null);
  /** Shown when the user can create short posts / articles. */
  readonly canCreatePosts = signal(false);
  readonly canCreateExperiences = signal(false);
  readonly canCreateQrCodes = signal(false);

  constructor() {
    super();

    this.seo.setNoIndexPage({
      title: 'Perfil',
      description: 'Seu perfil no CityPenha.',
      url: `${SITE_URL}/profile`,
    });

    // Re-mede a largura da tag sempre que o nível (e, portanto, o texto) muda.
    effect(() => {
      // Ler o nível para criar a dependência reativa.
      void this.user().level;
      this.measureBadge();
    });

    /**
     * Perfil no backend vem de GET /user/me (Bearer). Não depender só de `userId` no
     * localStorage — após login Firebase o token já basta; signup pode falhar sem gravar id.
     */
    this.userState.user$
      .pipe(
        tap((fbUser) => {
          this.user.update((current) => ({
            ...current,
            avatarUrl: fbUser?.photoURL || current.avatarUrl,
            name: fbUser?.displayName || current.name,
          }));
        }),
        distinctUntilChanged((a, b) => a?.uid === b?.uid),
        switchMap((fbUser) => {
          if (!fbUser) {
            this.stats = [];
            this.canCreatePosts.set(false);
            this.canCreateExperiences.set(false);
            this.canCreateQrCodes.set(false);
            this.apiLoading.set(false);
            this.apiError.set(null);
            return of<UserMePayload | null>(null);
          }
          this.apiLoading.set(true);
          this.apiError.set(null);
          return this.homeService.getMe().pipe(
            catchError((err: unknown) => {
              this.apiError.set(apiErrorMessage(err, 'Não foi possível carregar os dados do perfil.'));
              return of<UserMePayload | null>(null);
            }),
            tap(() => this.apiLoading.set(false))
          );
        }),
        takeUntil(this.destroy$)
      )
      .subscribe((payload) => {
        if (!payload?.user) {
          this.cdr.markForCheck();
          return;
        }
        this.apiError.set(null);
        this.missionFeedback.seed(payload.missions);
        this.applyMePayload(payload);
        if (payload.user.id) {
          this.userState.setUserIdToStorage(payload.user.id);
        }
        this.cdr.markForCheck();
      });
  }

  private badgeProgressRatio(badge: BadgeApiItem): number {
    if (badge.threshold == null || badge.threshold <= 0) return 0;
    const progress = badge.progress ?? 0;
    return progress / badge.threshold;
  }

  private formatDateBR(date?: string | null): string {
    if (!date) return '—';
    try {
      return new Date(date).toLocaleDateString('pt-BR');
    } catch {
      return '—';
    }
  }

  private buildStats(u: PublicUser, completedMissionsCount: number): UserStat[] {
    const missionsLabel = completedMissionsCount === 1 ? 'Missão' : 'Missões';

    return [
      { value: String(completedMissionsCount), label: missionsLabel, icon: ProfilePage.MISSION_ICON, color: '#ff1500' },
      { value: String(u.xp ?? 0), label: 'Total de XP', icon: ProfilePage.XP_ICON, color: '#ff1500' },
      { value: String(u.coins ?? 0), label: 'Moedas', icon: ProfilePage.COIN_ICON, color: '#ff1500' },
      { value: this.formatDateBR(u.createdAt), label: 'Membro desde', icon: ProfilePage.CALENDAR_ICON, color: '#ff1500' }
    ];
  }

  private applyMePayload(res: UserMePayload): void {
    const u = res.user;
    this.user.update((current) => ({
      ...current,
      avatarUrl: u.photoUrl || current.avatarUrl,
      name: u.name || current.name,
      about: u.about != null ? String(u.about).trim() : '',
      level: res.level?.levelNumber ?? current.level,
    }));
    this.canCreatePosts.set(u.canCreatePosts === true);
    this.canCreateExperiences.set(u.canCreateExperiences === true);
    this.canCreateQrCodes.set(u.canCreateQrCodes === true);
    const missionsCount = Number(res.completedMissionsCount ?? 0);
    this.stats = this.buildStats(u, missionsCount);
    this.missions.set(res.missions ?? []);
    this.badges.set(res.badges ?? []);
    this.levelProgressDetail.set(res.levelProgress ?? null);
    this.levelProgress.set(this.computeLevelProgress(res));
  }

  /**
   * Calcula % (0–100) para a barra de progresso em volta da foto.
   * Usa exclusivamente `levelProgress.percentage` (novo contrato da API).
   */
  private computeLevelProgress(res: UserMePayload): number {
    const directPercentage = Number(res.levelProgress?.percentage);
    if (Number.isFinite(directPercentage)) {
      return Math.max(0, Math.min(100, Math.round(directPercentage)));
    }
    return 0;
  }

  /** Initials fallback when the user has no avatar photo URL. */
  avatarInitials(): string {
    const name = this.user().name?.trim() || '';
    if (!name) return '?';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  // helper used by template to decide if icon is an asset path
  isAssetIcon(icon?: string): boolean {
    return !!icon && (icon.startsWith('assets/') || icon.startsWith('/assets/'));
  }

  hasBadgeImage(badge: BadgeApiItem | null): badge is BadgeApiItem {
    return !!badge?.iconUrl;
  }

  badgeInitial(badge: BadgeApiItem | null): string {
    if (!badge?.title) return '?';
    return badge.title.trim().charAt(0).toUpperCase() || '?';
  }

  badgeProgressLabel(badge: BadgeApiItem): string {
    if (badge.threshold == null || badge.threshold <= 0) return '';
    return `${badge.progress ?? 0}/${badge.threshold}`;
  }

  badgeMiniPercent(badge: BadgeApiItem): number {
    if (badge.threshold == null || badge.threshold <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round(((badge.progress ?? 0) / badge.threshold) * 100)));
  }

  openBadgeDetail(badge: BadgeApiItem): void {
    this.dialog.open(BadgeDetailDialogComponent, {
      data: { badge },
      width: '360px',
      autoFocus: 'dialog',
    });
  }

  setTab(tab: ProfileTab): void {
    this.activeTab.set(tab);
    if (tab === 'extrato' && !this.ledgerLoaded() && !this.ledgerLoading()) {
      this.loadLedger();
    }
  }

  /** First page of the Extrato (also used by "Tentar novamente"). */
  loadLedger(): void {
    if (this.ledgerLoading()) return;
    this.ledgerLoading.set(true);
    this.ledgerError.set(null);
    this.homeService
      .getMyLedger({ limit: LEDGER_PAGE_SIZE })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (page) => {
          this.ledgerItems.set(page?.items ?? []);
          this.ledgerNextCursor.set(page?.nextCursor ?? null);
          this.ledgerLoaded.set(true);
          this.ledgerLoading.set(false);
          this.cdr.markForCheck();
        },
        error: (err: unknown) => {
          this.ledgerError.set(apiErrorMessage(err, 'Não foi possível carregar o extrato.'));
          this.ledgerLoading.set(false);
          this.cdr.markForCheck();
        },
      });
  }

  /** "Carregar mais" — appends the next cursor page. */
  loadMoreLedger(): void {
    const cursor = this.ledgerNextCursor();
    if (!cursor || this.ledgerLoadingMore()) return;
    this.ledgerLoadingMore.set(true);
    this.ledgerError.set(null);
    this.homeService
      .getMyLedger({ limit: LEDGER_PAGE_SIZE, cursor })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (page) => {
          this.ledgerItems.update((items) => [...items, ...(page?.items ?? [])]);
          this.ledgerNextCursor.set(page?.nextCursor ?? null);
          this.ledgerLoadingMore.set(false);
          this.cdr.markForCheck();
        },
        error: (err: unknown) => {
          this.ledgerError.set(apiErrorMessage(err, 'Não foi possível carregar o extrato.'));
          this.ledgerLoadingMore.set(false);
          this.cdr.markForCheck();
        },
      });
  }

  /** Retry the failed request: next page when the list is already populated, else the first page. */
  retryLedger(): void {
    if (this.ledgerLoaded() && this.ledgerNextCursor()) {
      this.loadMoreLedger();
    } else {
      this.loadLedger();
    }
  }

  ledgerDeltaLabels(item: UserLedgerItem): string[] {
    const labels: string[] = [];
    const fmt = (n: number): string => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
    if (item.xpDelta) labels.push(`${fmt(item.xpDelta)} XP`);
    if (item.coinsDelta) {
      labels.push(`${fmt(item.coinsDelta)} ${Math.abs(item.coinsDelta) === 1 ? 'moeda' : 'moedas'}`);
    }
    return labels;
  }

  ledgerIsNegative(item: UserLedgerItem): boolean {
    return item.reason === 'revoked' || item.xpDelta < 0 || item.coinsDelta < 0;
  }

  ledgerDate(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  progressPercent(mission: MissionApiItem | MappedMissionCard): number {
    if (!mission.target) {
      return 0;
    }
    return Math.max(0, Math.min(100, Math.round((mission.progress / mission.target) * 100)));
  }

  ngAfterViewInit(): void {
    this.measureBadge();
  }

  @HostListener('window:resize')
  onResize(): void {
    this.measureBadge();
  }

  /**
   * Mede a largura da tag "Nível" relativa ao avatar e projeta para o viewBox 0–160
   * do SVG, de modo que os extremos da barra fiquem exatamente nas bordas da tag
   * independente do número do nível (1, 10, 99...).
   */
  private measureBadge(): void {
    queueMicrotask(() => {
      const badge = this.levelBadgeRef?.nativeElement;
      const wrapper = this.avatarWrapperRef?.nativeElement;
      if (!badge || !wrapper) return;
      const badgeW = badge.offsetWidth;
      const wrapperW = wrapper.offsetWidth || ProfilePage.RING_SIZE;
      if (!badgeW || !wrapperW) return;
      const vbWidth = (badgeW / wrapperW) * ProfilePage.RING_SIZE;
      this.badgeWidthVb.set(vbWidth);
      this.cdr.markForCheck();
    });
  }

  // teardown handled by Destroyable

  /** Reabre o tour de onboarding a partir do perfil ("Como funciona"). */
  replayTour(): void {
    this.onboarding.start();
  }

  async onShareClick(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const url = `${SITE_URL}/profile`;
    const title = this.user().name
      ? `Perfil de ${this.user().name} no CityPenha`
      : 'Meu perfil no CityPenha';
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, url, text: title });
        return;
      }
    } catch {
      // Cancelled or unsupported — fall through to clipboard.
    }
    try {
      await navigator.clipboard.writeText(url);
      this.feedback.showSuccess('Link copiado!');
    } catch {
      this.feedback.showError('Não foi possível compartilhar o perfil.');
    }
  }

  onSettingsClick(): void {
    this.feedback.showComingSoon('Configurações');
  }

  onEditBadgesClick(): void {
    this.feedback.showComingSoon('Editar medalhas');
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/home']);
  }
}
