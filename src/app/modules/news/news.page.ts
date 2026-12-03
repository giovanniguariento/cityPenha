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
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { LoginRequiredDialogComponent } from '../../shared/components/login-required-dialog/login-required-dialog.component';
import { CelebrationService } from '../../shared/services/celebration.service';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { AuthService } from '../../shared/services/auth.service';
import { GamificationStateService } from '../../shared/services/gamification-state.service';
import { NearMissNudge, pickNearMissNudge } from '../../shared/utils/near-miss-nudge';
import {
  clearAnonymousMissedXp,
  dismissArticleCoachMark,
  hasDismissedArticleCoachMark,
  hasShownAnonymousLoginModalThisSession,
  markAnonymousLoginModalShown,
  recordAnonymousArticleFinished,
} from '../../shared/utils/anonymous-missed-xp';
import { computeCurrentStreakFromDays } from '../../shared/utils/streak-from-days';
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
import {
  classifyPostContent,
  ensureYoutubeEmbedJsApi,
  type PostContentType,
} from '../../shared/utils/classify-post-content';
import { VideoWatchTracker } from '../../shared/utils/video-watch-tracker';
import { AdsenseLoaderService } from '../../shared/services/adsense-loader.service';
import { AdsenseUnitComponent } from '../../shared/components/adsense-unit/adsense-unit.component';

@Component({
  selector: 'app-news-page',
  imports: [
    RouterLink,
    CommonModule,
    LoginRequiredDialogComponent,
    MatSnackBarModule,
    DecodeHtmlEntitiesPipe,
    NewsSkeletonComponent,
    CommentsSectionComponent,
    LegalFooterComponent,
    AdsenseUnitComponent,
  ],
  templateUrl: './news.page.html',
  styleUrls: ['./news.page.scss', './news.page.cards.scss'],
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
  private readonly celebration = inject(CelebrationService);
  private readonly authIntent = inject(AuthIntentService);
  private readonly auth = inject(Auth);
  private readonly authService = inject(AuthService);
  private readonly gamification = inject(GamificationStateService);
  private dialogOpen = false;
  private firstRenderAt = 0;
  private articleEndObserver: IntersectionObserver | null = null;
  private dwellTimer: ReturnType<typeof setTimeout> | null = null;
  private articleEndReachedForPost = new Set<number>();
  private videoWatchTracker: VideoWatchTracker | null = null;
  /**
   * Read-XP content shape for the loaded post.
   * `article` keeps sentinel + dwell; `video` requires watch threshold;
   * `mixed` accepts whichever completes first.
   */
  readonly postContentType = signal<PostContentType>('article');
  readonly likePending = signal(false);
  readonly savePending = signal(false);
  readonly loadingPost = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly showAlreadyReadChip = computed(
    () => Boolean(this.news()?.viewed) && Boolean(this.auth.currentUser)
  );
  /** Compact back/share bar when the hero header is off-screen. */
  readonly floatingNavVisible = signal(false);
  /** True once the reader has scrolled past the hero into article content. */
  readonly articleContentStarted = signal(false);
  /** Brief "thank you" line after the user likes (auto-dismiss). */
  readonly likeFeedbackThankYou = signal(false);

  /** P1-10: coach-mark dismissed (persisted in localStorage; browser-only). */
  private readonly coachMarkDismissed = signal(
    !isPlatformBrowser(this.platformId) || hasDismissedArticleCoachMark()
  );
  /** True once the end-of-article sentinel fired for the current post. */
  readonly articleFinished = signal(false);
  readonly coachMarkVisible = computed(
    () =>
      isPlatformBrowser(this.platformId) &&
      !this.coachMarkDismissed() &&
      !this.articleFinished() &&
      Boolean(this.news()) &&
      !this.news()?.viewed
  );
  readonly xpPerRead = computed(() => this.news()?.xpPerRead ?? 10);

  /** P1-11: unique anonymous XP missed on the Brazil civil day. */
  readonly missedXpToday = signal(0);
  /** True when the current anonymous finish opened the once-per-session login modal. */
  readonly showLoginModalOnce = signal(false);
  private readonly anonymousFinished = signal(false);
  /** Inline "XP perdido" card — only after the session modal was already used. */
  readonly showMissedXpCard = computed(
    () =>
      this.anonymousFinished() &&
      !this.showLoginModalOnce() &&
      this.missedXpToday() > 0
  );

  /** P1-04: near-miss card after an authenticated read. */
  readonly nearMissNudge = signal<NearMissNudge | null>(null);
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

    // Once authenticated, the anonymous "XP perdido" counter no longer applies.
    this.authService.user$.pipe(takeUntil(this.destroy$)).subscribe((u) => {
      if (u) {
        clearAnonymousMissedXp();
        this.missedXpToday.set(0);
        this.anonymousFinished.set(false);
        this.showLoginModalOnce.set(false);
      }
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
          this.articleFinished.set(false);
          this.anonymousFinished.set(false);
          this.showLoginModalOnce.set(false);
          this.nearMissNudge.set(null);
          this.viewsCount.set(0);
          this.contentWordCount.set(0);
          this.showAds.set(false);
          this.postContentType.set('article');
          this.teardownVideoWatchTracking();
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

          const ytOrigin =
            isPlatformBrowser(this.platformId) && typeof window !== 'undefined'
              ? window.location.origin
              : undefined;
          const contentForRender = ensureYoutubeEmbedJsApi(
            preparedContent || rawContent,
            ytOrigin
          );

          const classification = classifyPostContent(contentForRender || preparedContent || rawContent);
          this.postContentType.set(classification.type);

          const words = articleWordCount(contentForRender || preparedContent || rawContent);
          this.contentWordCount.set(words);
          const enoughForAds = hasEnoughContentForAds(
            contentForRender || preparedContent || rawContent
          );
          this.showAds.set(enoughForAds);

          const resumeHtml = typeof post.resume === 'string' ? post.resume : '';
          const sanitizedPost: PostDetail = {
            ...post,
            content: contentForRender
              ? this.sanitizer.bypassSecurityTrustHtml(sanitizeWordpressHtml(contentForRender))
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
              this.setupArticleEndTracking();
              this.setupVideoWatchTracking();
              this.maybeReplayPendingAction(sanitizedPost);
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
    this.teardownArticleEndTracking();
    this.teardownVideoWatchTracking();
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
   * Progress bar is scoped to `.article-body` (not comments/footer).
   * Mark-as-read is driven by the article-end sentinel / dwell fallback.
   */
  private updateReadingProgress(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const winScroll = (window.pageYOffset ?? document.documentElement.scrollTop ?? document.body.scrollTop ?? 0) as number;
    const post = this.news();

    const body = this.host.nativeElement.querySelector('.article-body') as HTMLElement | null;
    let scrolled = this.readingTime();
    if (body) {
      const rect = body.getBoundingClientRect();
      const bodyTop = winScroll + rect.top;
      const bodyHeight = Math.max(body.offsetHeight, 1);
      const viewportBottom = winScroll + window.innerHeight;
      const progressed = Math.max(0, viewportBottom - bodyTop);
      scrolled = Math.min(100, Math.max(0, (progressed / bodyHeight) * 100));
    } else if (post?.onlyVideo) {
      // Watch pages: keep a coarse progress from viewport scroll until sentinel fires.
      const doc = document.documentElement;
      const height = doc.scrollHeight - doc.clientHeight;
      scrolled = height <= 0 ? 100 : Math.min(100, Math.max(0, (winScroll / height) * 100));
    }

    // Never drop below 100 once the article-end sentinel has fired.
    if (post && this.articleEndReachedForPost.has(post.id)) {
      scrolled = 100;
    }
    this.readingTime.set(Math.min(100, Math.max(0, scrolled)));

    const scrollThreshold = post?.onlyVideo
      ? 100
      : Math.max(120, Math.round(window.innerHeight * 0.47));
    this.floatingNavVisible.set(Boolean(post) && winScroll >= scrollThreshold);
    this.articleContentStarted.set(Boolean(post) && winScroll >= scrollThreshold);
  }

  private setupArticleEndTracking(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.teardownArticleEndTracking();

    const contentType = this.postContentType();
    const sentinel = this.host.nativeElement.querySelector(
      '[data-article-end-sentinel]'
    ) as HTMLElement | null;

    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      this.articleEndObserver = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          // Video-only posts must not complete via scroll / sentinel — watch threshold only.
          if (this.postContentType() === 'video') {
            this.readingTime.set(100);
            return;
          }
          this.onArticleEndReached();
        },
        { threshold: 0, rootMargin: '0px' }
      );
      this.articleEndObserver.observe(sentinel);
    }

    // Already-read: keep IO for progress UI, skip dwell that only exists to mark a first read.
    if (this.news()?.viewed) {
      return;
    }

    // Video-only: no 1.5s no-scroll dwell shortcut — XP comes from VideoWatchTracker.
    if (contentType === 'video') {
      return;
    }

    // Short / no-scroll posts: one-shot dwell fallback (~1.5s).
    this.dwellTimer = setTimeout(() => {
      this.dwellTimer = null;
      if (this.postContentType() === 'video') {
        return;
      }
      const el = this.host.nativeElement.querySelector(
        '[data-article-end-sentinel]'
      ) as HTMLElement | null;
      if (!el) {
        this.onArticleEndReached();
        return;
      }
      const rect = el.getBoundingClientRect();
      const visible = rect.top < window.innerHeight && rect.bottom > 0;
      if (visible) {
        this.onArticleEndReached();
      }
    }, 1500);
  }

  private teardownArticleEndTracking(): void {
    if (this.articleEndObserver) {
      this.articleEndObserver.disconnect();
      this.articleEndObserver = null;
    }
    if (this.dwellTimer) {
      clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }
  }

  /**
   * Starts anti-scrub watch tracking for `video` / `mixed` posts.
   * YouTube iframe_api is loaded only when a YouTube embed is present.
   */
  private setupVideoWatchTracking(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.teardownVideoWatchTracking();

    const contentType = this.postContentType();
    if (contentType === 'article') return;
    if (this.news()?.viewed) return;

    const root = this.host.nativeElement as HTMLElement;
    this.videoWatchTracker = new VideoWatchTracker({
      container: root,
      onThresholdMet: () => this.onVideoWatchThresholdMet(),
    });
    this.videoWatchTracker.start();
  }

  private teardownVideoWatchTracking(): void {
    if (this.videoWatchTracker) {
      this.videoWatchTracker.destroy();
      this.videoWatchTracker = null;
    }
  }

  /** VideoWatchTracker callback — same single-shot read path as the article sentinel. */
  onVideoWatchThresholdMet(): void {
    this.onArticleEndReached();
  }

  /** Called when the article-end sentinel is visible (IO or dwell fallback), or video threshold. */
  onArticleEndReached(): void {
    const post = this.news();
    if (!post || typeof post.id !== 'number') return;
    if (this.articleEndReachedForPost.has(post.id)) return;
    this.articleEndReachedForPost.add(post.id);
    this.readingTime.set(100);
    this.articleFinished.set(true);
    this.teardownVideoWatchTracking();
    // Reopen of an already-read article must not POST /user/read (no frequency / XP write).
    if (post.viewed) {
      return;
    }
    if (!this.readAttemptedForPost.has(post.id)) {
      this.readAttemptedForPost.add(post.id);
      this.tryMarkAsRead();
    }
  }

  private maybeReplayPendingAction(post: PostDetail): void {
    if (!this.auth.currentUser || typeof post.id !== 'number') return;
    const pending = this.authIntent.peekPendingAction();
    if (!pending) return;
    if (pending.type !== 'like' && pending.type !== 'save') return;
    if (pending.postId !== post.id) return;
    this.authIntent.consumePendingAction();
    if (pending.type === 'like' && !this.liked()) {
      this.onLikeClick();
    } else if (pending.type === 'save' && !this.bookmarked()) {
      this.onSaveClick();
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

    // Already marked as read (session or server-hydrated viewed flag)
    if (post.viewed || this.readSentForPost.has(post.id)) {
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
      if (latest.viewed || this.readSentForPost.has(latest.id) || this.readPendingForPost.has(latest.id)) {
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
    if (post.viewed || this.readSentForPost.has(post.id) || this.readPendingForPost.has(post.id)) {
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

          const streakDays = computeCurrentStreakFromDays(res.daysWithReads);
          const points = readXpToastPoints(res, post.id);
          const grantXp = shouldShowReadXpToastAfterWrite({
            hadNewMission: false,
            res,
            postId: post.id,
            postViewed: post.viewed,
          });
          if (!res.alreadyRead && !res.already) {
            this.gamification.markReadToday();
          }

          // Unified queue: XP toast first, then mission/revocation/peaks (no MatSnackBar collisions).
          this.celebration.celebrateWrite({
            missions: res.missions,
            rewards: res.rewards,
            level: res.level,
            user: res.user,
            badges: res.badges,
            levelProgress: res.levelProgress,
            daysWithReads: res.daysWithReads,
            xpToast: grantXp ? { points, streakDays: streakDays > 0 ? streakDays : undefined } : null,
          });

          this.nearMissNudge.set(
            pickNearMissNudge({
              missions: res.missions,
              badges: res.badges,
              levelProgress: res.levelProgress ?? null,
            })
          );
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
          this.onAnonymousReadFinished(post);
        },
        error: (err: unknown) => {
          // Never nudge to log in on a failed view — nothing was "missed".
          this.readPendingForPost.delete(post.id);
          this.handleAnonymousViewError(err);
        }
      });
  }

  /** Successful anonymous finish: count unique missed XP, then modal once per session or inline card. */
  private onAnonymousReadFinished(post: PostDetail): void {
    const xp = post.xpPerRead ?? 10;
    const state = recordAnonymousArticleFinished(post.id, xp);
    this.missedXpToday.set(state.missedXp);
    this.anonymousFinished.set(true);
    this.showLoginModalOnce.set(this.maybeShowEarnPointsModal(post));
  }

  /** CTA on the inline missed-XP card. */
  onMissedXpLoginClick(): void {
    const post = this.news();
    if (!post || typeof post.id !== 'number') return;
    this.openLoginDialogWithAction(post, 'read', post.xpPerRead ?? 10);
  }

  dismissCoachMark(): void {
    dismissArticleCoachMark();
    this.coachMarkDismissed.set(true);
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

  /** Opens the login modal at most once per browser session. Returns whether it opened. */
  private maybeShowEarnPointsModal(post: PostDetail): boolean {
    if (hasShownAnonymousLoginModalThisSession()) {
      return false;
    }
    // Guard: avoid opening multiple dialogs at once.
    if (this.dialogOpen) {
      return false;
    }
    markAnonymousLoginModalShown();
    this.dialogOpen = true;
    const dialogRef = this.dialog.open(LoginRequiredDialogComponent, {
      data: {
        action: 'read',
        xpAmount: post.xpPerRead ?? 10,
        returnUrl: this.router.url,
      },
    });
    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.dialogOpen = false;
    });
    return true;
  }

  private openLoginDialogWithAction(
    post: PostDetail,
    action: 'like' | 'save' | 'read' | 'comment',
    xpAmount?: number,
    pendingAction?: { type: 'like' | 'save'; postId: number }
  ) {
    if (this.dialogOpen) {
      return;
    }
    this.dialogOpen = true;
    const dialogRef = this.dialog.open(LoginRequiredDialogComponent, {
      data: {
        action,
        ...(typeof xpAmount === 'number' ? { xpAmount } : {}),
        returnUrl: this.router.url,
        ...(pendingAction ? { pendingAction } : {}),
      },
    });
    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.dialogOpen = false;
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
    // Follow-author is not persisted yet — keep the control as an honest teaser.
    this.following.set(false);
    this.feedback.showComingSoon('Seguir autores');
  }

  onListenClick() {
    this.feedback.showComingSoon('Ouvir matéria');
  }

  onSaveClick() {
    const firebaseUser = this.auth.currentUser;
    const post = this.news();
    if (!firebaseUser) {
      if (post && typeof post.id === 'number') {
        this.openLoginDialogWithAction(post, 'save', undefined, {
          type: 'save',
          postId: post.id,
        });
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
          this.celebration.celebrateWrite({
            missions: res.missions,
            rewards: res.rewards,
            level: res.level,
            user: res.user,
          });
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
            this.celebration.celebrateWrite({
              missions: res.missions,
              rewards: res.rewards,
              level: res.level,
              user: res.user,
            });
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
    } else if (post && typeof post.id === 'number') {
      this.openLoginDialogWithAction(post, 'like', undefined, {
        type: 'like',
        postId: post.id,
      });
    }
  }

  onMoreClick() {
    void this.shareArticle();
  }

  private async shareArticle(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const post = this.news();
    const url =
      typeof window !== 'undefined'
        ? window.location.href
        : post?.slug
          ? `${SITE_URL}/artigos/${post.categorySlug}/${post.slug}`
          : SITE_URL;
    const title = post?.title ? plainTextFromHtml(post.title) : 'CityPenha';
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, url, text: title });
        return;
      }
    } catch {
      // User cancelled or share failed — fall through to clipboard.
    }
    try {
      await navigator.clipboard.writeText(url);
      this.feedback.showSuccess('Link copiado!');
    } catch {
      this.feedback.showComingSoon('Compartilhar matéria');
    }
  }
}
