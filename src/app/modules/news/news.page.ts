import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  PLATFORM_ID,
  RESPONSE_INIT,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HomeService } from '../home/services/home.service';
import { DomSanitizer } from '@angular/platform-browser';
import { sanitizeWordpressHtml } from '../../shared/utils/sanitize-wordpress-html';
import { EMPTY, switchMap, take, takeUntil, tap } from 'rxjs';
import { PostDetail } from '../../shared/interface/home.interface';
import { Destroyable } from '../../shared/utils/destroyable';
import { apiErrorMessage } from '../../shared/utils/api-error-message';
import {
  readXpToastPoints,
  shouldShowReadXpToastAfterWrite,
} from '../../shared/utils/write-xp-feedback';
import { FeedbackService } from '../../shared/services/feedback.service';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { LoginRequiredDialogComponent } from '../../shared/components/login-required-dialog/login-required-dialog.component';
import { ReadRewardToastComponent } from '../../shared/components/read-reward-toast/read-reward-toast.component';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { DecodeHtmlEntitiesPipe } from '../../shared/pipes/decode-html-entities.pipe';
import { NewsSkeletonComponent } from '../../shared/components/news-skeleton/news-skeleton.component';
import { Auth } from '@angular/fire/auth';
import { animate, style, transition, trigger } from '@angular/animations';
import { SeoService } from '../../shared/services/seo.service';
import { plainTextFromHtml } from '../../shared/utils/decode-html-entities';
import { getOrCreateVisitorId } from '../../shared/utils/visitor-id';
import { UserStateService } from '../../core/state/user-state.service';
import { CommentsSectionComponent } from './components/comments/comments-section/comments-section.component';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { SITE_URL } from '../../shared/constants/site-url';
import {
  aspectRatioCss,
  extractPostVideoFromHtml,
  mediaOrientation as resolveMediaOrientation,
  prepareWatchPageMediaHtml,
} from '../../shared/utils/extract-post-video';
import { articleWordCount, hasEnoughContentForAds } from '../../shared/utils/article-word-count';
import { AdsenseLoaderService } from '../../shared/services/adsense-loader.service';
import { AdsenseUnitComponent } from '../../shared/components/adsense-unit/adsense-unit.component';

@Component({
  selector: 'app-news-page',
  imports: [
    RouterLink,
    CommonModule,
    LoginRequiredDialogComponent,
    MatSnackBarModule,
    ReadRewardToastComponent,
    DecodeHtmlEntitiesPipe,
    NewsSkeletonComponent,
    CommentsSectionComponent,
    LegalFooterComponent,
    AdsenseUnitComponent,
  ],
  templateUrl: './news.page.html',
  styleUrl: './news.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  animations: [
    trigger('floatingNav', [
      transition(':enter', [
        style({ opacity: 0, transform: 'translateY(10px)' }),
        animate(
          '280ms cubic-bezier(0.22, 1, 0.36, 1)',
          style({ opacity: 1, transform: 'translateY(0)' })
        ),
      ]),
      transition(':leave', [
        animate(
          '200ms cubic-bezier(0.4, 0, 1, 1)',
          style({ opacity: 0, transform: 'translateY(6px)' })
        ),
      ]),
    ]),
  ],
})
export class NewsPageComponent extends Destroyable {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly homeService = inject(HomeService);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly seoService = inject(SeoService);
  private readonly userState = inject(UserStateService);
  private readonly adsense = inject(AdsenseLoaderService);
  private readonly responseInit = inject(RESPONSE_INIT, { optional: true });

  /** Raw HTML word count — used for AdSense gate and thin-content noindex. */
  readonly contentWordCount = signal(0);
  readonly showAds = signal(false);
  /** CSS `aspect-ratio` for the watch-page player (`"W / H"`). */
  readonly mediaAspectRatio = signal<string | undefined>(undefined);
  /** Portrait/landscape class driver for the watch-page shell. */
  readonly mediaOrientation = signal<'portrait' | 'landscape' | undefined>(undefined);
  private watchVideoEl: HTMLVideoElement | null = null;
  private readonly onWatchVideoMetadata = (): void => {
    const video = this.watchVideoEl;
    if (!video?.videoWidth || !video.videoHeight) return;
    this.applyMediaAspect(video.videoWidth, video.videoHeight);
  };

  readonly currentUserId = computed(() => this.userState.getUserIdFromStorage());
  /** Coalesces scroll events to at most one DOM update per animation frame. */
  private scrollRafId = 0;
  private scrollHandler?: () => void;
  private readSentForPost = new Set<number>();
  // Tracks posts that currently have an in-flight "read" request
  private readPendingForPost = new Set<number>();
  // Tracks posts for which we've already attempted to mark-as-read (prevents repeated attempts)
  private readAttemptedForPost = new Set<number>();

  news = signal<PostDetail | null>(null);
  following = signal<boolean>(false);
  bookmarked = signal<boolean>(false);
  liked = signal<boolean>(false);
  likesCount = signal<number>(0);
  viewsCount = signal<number>(0);
  readingTime = signal<number>(0);
  // no local modal flag — use Material dialog
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly feedback = inject(FeedbackService);
  private readonly missionFeedback = inject(MissionFeedbackService);
  private readonly auth = inject(Auth);
  private dialogOpen = false;
  private firstRenderAt = 0;
  readonly likePending = signal(false);
  readonly savePending = signal(false);
  readonly loadingPost = signal(true);
  readonly loadError = signal<string | null>(null);
  /** Compact back/share bar when the hero header is off-screen. */
  readonly floatingNavVisible = signal(false);
  /** True once the reader has scrolled past the hero into article content. */
  readonly articleContentStarted = signal(false);
  /** Brief "thank you" line after the user likes (auto-dismiss). */
  readonly likeFeedbackThankYou = signal(false);
  /** Browser `setTimeout` id (number); avoids Node `Timeout` vs DOM mismatch in typings. */
  private likeThankYouClearTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();

    afterNextRender(() => {
      this.scrollHandler = () => {
        if (this.scrollRafId) {
          return;
        }
        this.scrollRafId = requestAnimationFrame(() => {
          this.scrollRafId = 0;
          this.updateReadingProgress();
        });
      };

      window.addEventListener('scroll', this.scrollHandler, { passive: true });
      this.updateReadingProgress();
    });

    this.activatedRoute.params
      .pipe(
        tap(() => {
          this.loadingPost.set(true);
          this.loadError.set(null);
          this.news.set(null);
          this.floatingNavVisible.set(false);
          this.articleContentStarted.set(false);
          this.clearLikeThankYouTimer();
          this.likeFeedbackThankYou.set(false);
          this.viewsCount.set(0);
          this.contentWordCount.set(0);
          this.showAds.set(false);
          this.resetWatchMediaAspect();
        }),
        switchMap((params) =>
          this.homeService.getPost(params['slug']).pipe(
            tap({
              next: (post) => {
                const routeCategory = params['categorySlug'] as string | undefined;
                const realCategory = post.categorySlug || 'geral';
                if (routeCategory && routeCategory !== realCategory) {
                  void this.router.navigate(['/artigos', realCategory, post.slug], {
                    replaceUrl: true,
                  });
                }
              },
            })
          )
        ),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: (post) => {
          const rawContent = typeof post.content === 'string' ? post.content : '';
          const videoMeta = post.onlyVideo
            ? post.video ?? extractPostVideoFromHtml(rawContent, post.image)
            : undefined;
          const preparedContent =
            post.onlyVideo && rawContent
              ? prepareWatchPageMediaHtml(rawContent, videoMeta?.thumbnailUrl)
              : rawContent;

          const words = articleWordCount(preparedContent || rawContent);
          this.contentWordCount.set(words);
          const enoughForAds = hasEnoughContentForAds(preparedContent || rawContent);
          this.showAds.set(enoughForAds);

          const resumeHtml = typeof post.resume === 'string' ? post.resume : '';
          const sanitizedPost: PostDetail = {
            ...post,
            content: preparedContent
              ? this.sanitizer.bypassSecurityTrustHtml(sanitizeWordpressHtml(preparedContent))
              : post.content,
            resume: resumeHtml
              ? this.sanitizer.bypassSecurityTrustHtml(sanitizeWordpressHtml(resumeHtml))
              : resumeHtml,
            ...(videoMeta ? { video: videoMeta } : {}),
          };
          this.loadingPost.set(false);
          this.loadError.set(null);
          this.news.set(sanitizedPost);
          this.applyLikeStateFromGetPost(sanitizedPost);
          this.applyViewsCountFromGetPost(sanitizedPost);
          this.applyBookmarkStateFromGetPost(sanitizedPost);
          this.likePending.set(false);
          this.savePending.set(false);
          this.firstRenderAt = Date.now();

          if (post.onlyVideo) {
            this.applyMediaAspect(videoMeta?.width, videoMeta?.height);
          } else {
            this.resetWatchMediaAspect();
          }

          const articleUrl = `${SITE_URL}/artigos/${post.categorySlug}/${post.slug}`;

          // Always indexable for Search — AdSense is gated separately by word count.
          this.seoService.setArticle({
            title: post.title,
            description: plainTextFromHtml(resumeHtml) || post.title,
            image: post.image,
            url: articleUrl,
            publishedAt: post.date,
            authorName: post.author?.name,
            category: post.categoryName,
            video: videoMeta,
            contentHtml: preparedContent,
          });
          if (enoughForAds) {
            this.adsense.enable();
          }

          if (isPlatformBrowser(this.platformId)) {
            setTimeout(() => {
              this.updateReadingProgress();
              if (post.onlyVideo) {
                this.bindWatchVideoAspectListener();
              }
            }, 0);
          }
        },
        error: (err: unknown) => {
          this.loadingPost.set(false);
          this.loadError.set(apiErrorMessage(err, 'Não foi possível carregar a notícia.'));
          this.showAds.set(false);
          if (this.responseInit) {
            this.responseInit.status = 404;
            this.responseInit.statusText = 'Not Found';
          }
          this.seoService.setNoIndexPage({
            title: 'Artigo não encontrado',
            description: 'O artigo solicitado não existe ou foi removido.',
            url: `${SITE_URL}/404`,
          });
        },
      });
  }

  override ngOnDestroy(): void {
    if (isPlatformBrowser(this.platformId)) {
      if (this.scrollRafId) {
        cancelAnimationFrame(this.scrollRafId);
        this.scrollRafId = 0;
      }
      if (this.scrollHandler) {
        window.removeEventListener('scroll', this.scrollHandler);
      }
    }
    this.unbindWatchVideoAspectListener();
    this.clearLikeThankYouTimer();
    this.seoService.resetToDefault();
    super.ngOnDestroy();
  }

  private applyMediaAspect(width?: number | null, height?: number | null): void {
    const ratio = aspectRatioCss(width, height);
    if (ratio) {
      this.mediaAspectRatio.set(ratio);
    }
    const orientation = resolveMediaOrientation(width, height);
    if (orientation) {
      this.mediaOrientation.set(orientation);
    }
  }

  private resetWatchMediaAspect(): void {
    this.unbindWatchVideoAspectListener();
    this.mediaAspectRatio.set(undefined);
    this.mediaOrientation.set(undefined);
  }

  private bindWatchVideoAspectListener(): void {
    this.unbindWatchVideoAspectListener();
    const video = this.host.nativeElement.querySelector(
      '.only-video video'
    ) as HTMLVideoElement | null;
    if (!video) return;

    this.watchVideoEl = video;
    video.addEventListener('loadedmetadata', this.onWatchVideoMetadata);
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      this.applyMediaAspect(video.videoWidth, video.videoHeight);
    }
  }

  private unbindWatchVideoAspectListener(): void {
    if (this.watchVideoEl) {
      this.watchVideoEl.removeEventListener('loadedmetadata', this.onWatchVideoMetadata);
      this.watchVideoEl = null;
    }
  }

  private clearLikeThankYouTimer(): void {
    if (this.likeThankYouClearTimer != null) {
      clearTimeout(this.likeThankYouClearTimer);
      this.likeThankYouClearTimer = null;
    }
  }

  /** Shows "Obrigado pelo feedback!" for a few seconds after a successful like gesture. */
  private scheduleLikeThankYou(durationMs = 4000): void {
    this.clearLikeThankYouTimer();
    this.likeFeedbackThankYou.set(true);
    this.likeThankYouClearTimer = setTimeout(() => {
      this.likeFeedbackThankYou.set(false);
      this.likeThankYouClearTimer = null;
    }, durationMs);
  }

  /**
   * Compute reading progress based on document scroll position and height.
   * Called on scroll and after content is rendered to ensure an accurate initial value.
   */
  private updateReadingProgress(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const winScroll = (window.pageYOffset ?? document.documentElement.scrollTop ?? document.body.scrollTop ?? 0) as number;
    const doc = document.documentElement;
    const height = doc.scrollHeight - doc.clientHeight;

    let scrolled = 0;
    // If there's no overflow (content fits viewport) consider it fully read.
    if (height <= 0) {
      scrolled = 100;
    } else {
      scrolled = (winScroll / height) * 100;
      if (height - winScroll <= 60) {
        scrolled = 100;
      }
    }

    this.readingTime.set(Math.min(100, Math.max(0, scrolled)));

    const post = this.news();
    const scrollThreshold = post?.onlyVideo
      ? 100
      : Math.max(120, Math.round(window.innerHeight * 0.47));
    this.floatingNavVisible.set(Boolean(post) && winScroll >= scrollThreshold);
    this.articleContentStarted.set(Boolean(post) && winScroll >= scrollThreshold);

    if (this.readingTime() >= 100) {
      if (post && !this.readAttemptedForPost.has(post.id)) {
        // avoid immediately triggering on initial render when content fits viewport
        const winScroll = (window.pageYOffset ?? document.documentElement.scrollTop ?? document.body.scrollTop ?? 0) as number;
        const TIME_THRESHOLD_MS = 700;
        const sinceRender = Date.now() - (this.firstRenderAt || 0);
        // require either the user has scrolled, or a brief time has passed since render
        if (winScroll > 0 || sinceRender > TIME_THRESHOLD_MS) {
          this.readAttemptedForPost.add(post.id);
          this.tryMarkAsRead();
        }
      }
    }
  }

  async share(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const post = this.news();
    const url = window.location.href;
    const resumeText =
      typeof post?.resume === 'string' ? plainTextFromHtml(post.resume) : '';
    const shareData: ShareData = {
      title: post?.title ?? 'CityPenha',
      text: resumeText || 'Confira essa notícia no CityPenha',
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
      this.snackBar.open('Link copiado!', '', { duration: 2500, verticalPosition: 'bottom' });
    } catch {
      // Last resort for HTTP contexts or older browsers
      const el = document.createElement('input');
      el.value = url;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      this.snackBar.open('Link copiado!', '', { duration: 2500, verticalPosition: 'bottom' });
    }
  }

  private tryMarkAsRead(): void {
    const post = this.news();
    if (!post || typeof post.id !== 'number') {
      return;
    }

    // Already marked as read
    if (this.readSentForPost.has(post.id)) {
      return;
    }

    // Already sending a request for this post (or waiting on authStateReady)
    if (this.readPendingForPost.has(post.id)) {
      return;
    }

    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    // Wait for Firebase to finish restoring the session before choosing
    // anonymous vs authenticated read. Otherwise SSR/hydration + fast scroll
    // can record an anonymous view and permanently skip XP/mission toasts.
    this.readPendingForPost.add(post.id);
    void this.auth.authStateReady().then(() => {
      this.readPendingForPost.delete(post.id);

      const latest = this.news();
      if (!latest || latest.id !== post.id) {
        return;
      }
      if (this.readSentForPost.has(latest.id) || this.readPendingForPost.has(latest.id)) {
        return;
      }

      if (!this.auth.currentUser) {
        this.recordAnonymousView(latest);
        return;
      }

      this.markAuthenticatedRead(latest);
    }).catch(() => {
      this.readPendingForPost.delete(post.id);
    });
  }

  private markAuthenticatedRead(post: PostDetail): void {
    if (this.readSentForPost.has(post.id) || this.readPendingForPost.has(post.id)) {
      return;
    }

    this.readPendingForPost.add(post.id);
    this.missionFeedback.invalidatePendingSeed();
    this.homeService
      .markPostRead(post.id, post.slug)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.readSentForPost.add(post.id);
          this.readPendingForPost.delete(post.id);

          this.homeService.invalidateHomeFeedCache();

          this.news.update((n) =>
            n && n.id === post.id
              ? { ...n, viewed: true, viewsCount: res.viewsCount ?? n.viewsCount }
              : n
          );
          if (typeof res.viewsCount === 'number') {
            this.applyViewsCount(res.viewsCount);
          }

          const hadNewMission = this.missionFeedback.handleMissionsUpdate(res.missions, res.rewards);

          if (
            !shouldShowReadXpToastAfterWrite({
              hadNewMission,
              res,
              postId: post.id,
              postViewed: post.viewed,
            })
          ) {
            return;
          }

          const points = readXpToastPoints(res, post.id);
          try {
            this.snackBar.openFromComponent(ReadRewardToastComponent, {
              data: { points },
              duration: 4000,
              horizontalPosition: 'right',
              verticalPosition: 'bottom',
              panelClass: ['read-reward-snackbar'],
            });
          } catch {
            this.snackBar.open(`Você recebeu ${points} pontos! 🎉`, 'Fechar', {
              duration: 4000,
              panelClass: ['read-reward-snackbar'],
              verticalPosition: 'bottom',
            });
          }
        },
        error: (err: unknown) => {
          this.readPendingForPost.delete(post.id);
          this.feedback.showError(apiErrorMessage(err, 'Não foi possível registrar a leitura.'));
        },
      });
  }

  private recordAnonymousView(post: PostDetail): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const visitorId = getOrCreateVisitorId();
    if (!visitorId) {
      return;
    }

    this.readPendingForPost.add(post.id);
    this.homeService
      .markAnonymousView(post.id, visitorId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.readSentForPost.add(post.id);
          this.readPendingForPost.delete(post.id);
          this.applyViewsCount(res.viewsCount);
          this.homeService.invalidateHomeFeedCache();
          this.maybeShowEarnPointsModal(post);
        },
        error: (err: unknown) => {
          this.readPendingForPost.delete(post.id);
          this.handleAnonymousViewError(err);
          this.maybeShowEarnPointsModal(post);
        }
      });
  }

  /** Erros de view anônima não devem quebrar a UX (§8). */
  private handleAnonymousViewError(err: unknown): void {
    if (err && typeof err === 'object' && 'status' in err) {
      const status = (err as { status: number }).status;
      if (status === 404 || status === 429 || status === 400) {
        return;
      }
    }
  }

  private applyViewsCount(count: number): void {
    const post = this.news();
    this.viewsCount.set(count);
    if (post) {
      this.news.update((n) => (n && n.id === post.id ? { ...n, viewsCount: count } : n));
    }
  }

  private applyViewsCountFromGetPost(post: PostDetail): void {
    const count = typeof post.viewsCount === 'number' ? post.viewsCount : 0;
    this.viewsCount.set(count);
  }

  private maybeShowEarnPointsModal(post: PostDetail) {
    // Guard: avoid opening multiple dialogs at once.
    if (this.dialogOpen) {
      return;
    }
    this.dialogOpen = true;
    const dialogRef = this.dialog.open(LoginRequiredDialogComponent, {
      data: { postId: post.id, points: 10 }
    });
    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.dialogOpen = false;
    });
  }


  private openLoginDialogWithAction(post: PostDetail, actionLabel: string, points = 10) {
    if (this.dialogOpen) {
      return;
    }
    this.dialogOpen = true;
    const dialogRef = this.dialog.open(LoginRequiredDialogComponent, {
      data: { postId: post.id, points, actionLabel }
    });
    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false;
      if (result === 'login') {
        // user chose to login; navigation is handled by the dialog
      }
    });
  }

  /** Estado de curtida vindo do GET /post/:slug (Bearer opcional). */
  private applyLikeStateFromGetPost(post: PostDetail): void {
    const liked = Boolean(post.liked);
    const likesCount = typeof post.likesCount === 'number' ? post.likesCount : 0;
    this.liked.set(liked);
    this.likesCount.set(likesCount);
    this.news.update((n) =>
      n && n.id === post.id ? { ...n, liked, likesCount } : n
    );
  }

  /** Salvo na pasta "Salvos" quando `savedFolderIds` inclui a pasta default_saved. */
  private applyBookmarkStateFromGetPost(post: PostDetail): void {
    const ids = post.savedFolderIds;
    if (!ids?.length) {
      this.bookmarked.set(false);
      return;
    }
    this.homeService
      .getDefaultSavedFolderId()
      .pipe(takeUntil(this.destroy$))
      .subscribe((folderId) => {
        this.bookmarked.set(folderId ? ids.includes(folderId) : false);
      });
  }

  onFollowClick() {
    const firebaseUser = this.auth.currentUser;
    const post = this.news();
    if (firebaseUser) {
      this.following.set(!this.following());
    } else if (post) {
      this.openLoginDialogWithAction(post, 'seguir este autor', 5);
    }
  }

  onListenClick() {
    const firebaseUser = this.auth.currentUser;
    const post = this.news();
    if (firebaseUser) {
      // If you have audio player integration, trigger it here.
      // fallback: do nothing
    } else if (post) {
      this.openLoginDialogWithAction(post, 'ouvir o conteúdo', 2);
    }
  }

  onSaveClick() {
    const firebaseUser = this.auth.currentUser;
    const post = this.news();
    if (!firebaseUser) {
      if (post) {
        this.openLoginDialogWithAction(post, 'salvar esta notícia', 10);
      }
      return;
    }

    if (!post || typeof post.id !== 'number') {
      return;
    }
    if (this.savePending()) {
      return;
    }

    const wordpressPostId = post.id;
    const willBookmark = !this.bookmarked();

    const previousBookmarked = this.bookmarked();
    this.bookmarked.set(willBookmark);
    this.savePending.set(true);

    this.homeService
      .getDefaultSavedFolderId()
      .pipe(
        take(1),
        switchMap((folderId) => {
          if (!folderId) {
            this.savePending.set(false);
            this.bookmarked.set(previousBookmarked);
            this.feedback.showError('Não foi possível encontrar a pasta de salvos.');
            return EMPTY;
          }
          return willBookmark
            ? this.homeService.addPostToFolder(folderId, wordpressPostId)
            : this.homeService.removePostFromFolder(folderId, wordpressPostId);
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: (res) => {
          this.savePending.set(false);
          this.missionFeedback.handleMissionsUpdate(res.missions, res.rewards);
        },
        error: (err: unknown) => {
          this.savePending.set(false);
          if (this.news()?.id === post.id) {
            this.bookmarked.set(previousBookmarked);
          }
          this.feedback.showError(apiErrorMessage(err, 'Não foi possível atualizar os salvos.'));
        },
      });
  }

  onLikeClick() {
    const firebaseUser = this.auth.currentUser;
    const post = this.news();
    if (firebaseUser) {
      if (!post) {
        return;
      }
      if (this.likePending()) {
        return;
      }

      const targetPostId = post.id;
      const previousLiked = this.liked();
      const previousLikesCount = this.likesCount();
      const willLike = !previousLiked;
      // Instant heart toggle (same UX as before); server response confirms/adjusts.
      this.liked.set(willLike);
      this.likesCount.set(Math.max(0, previousLikesCount + (previousLiked ? -1 : 1)));
      if (willLike) {
        this.scheduleLikeThankYou();
      } else {
        this.clearLikeThankYouTimer();
        this.likeFeedbackThankYou.set(false);
      }

      this.likePending.set(true);
      this.homeService
        .togglePostLike(post.id)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (res) => {
            this.likePending.set(false);
            if (this.news()?.id !== targetPostId) {
              return;
            }
            if (res == null || typeof res.liked !== 'boolean') {
              this.liked.set(previousLiked);
              this.likesCount.set(previousLikesCount);
              this.clearLikeThankYouTimer();
              this.likeFeedbackThankYou.set(false);
              return;
            }
            const liked = Boolean(res.liked);
            const likesCount = res.likesCount;
            this.liked.set(liked);
            this.likesCount.set(likesCount);
            if (!liked) {
              this.clearLikeThankYouTimer();
              this.likeFeedbackThankYou.set(false);
            }
            this.news.update((n) =>
              n && n.id === targetPostId ? { ...n, liked, likesCount } : n
            );
            const slug = post.slug;
            if (slug) {
              this.homeService.invalidatePostCache(slug);
            }
            this.missionFeedback.handleMissionsUpdate(res.missions, res.rewards);
          },
          error: (err: unknown) => {
            this.likePending.set(false);
            if (this.news()?.id !== targetPostId) {
              return;
            }
            this.liked.set(previousLiked);
            this.likesCount.set(previousLikesCount);
            this.clearLikeThankYouTimer();
            this.likeFeedbackThankYou.set(false);
            this.feedback.showError(apiErrorMessage(err, 'Não foi possível atualizar a curtida.'));
          }
        });
    } else if (post) {
      this.openLoginDialogWithAction(post, 'curtir esta notícia', 5);
    }
  }

  onMoreClick() {
    this.openMoreMenu();
  }

  private openMoreMenu() {
    // TODO: wire this to the actual "more" menu/action sheet in the app.
    // For now, it's a no-op placeholder to preserve existing behavior.
    // Example: this.actionSheetCtrl.create(...).then(sheet => sheet.present());
  }


}
