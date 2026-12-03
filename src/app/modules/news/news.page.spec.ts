import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { UserStateService } from '../../core/state/user-state.service';
import {
  MissionApiItem,
  PostDetail,
  PostLikePayload,
  ReadPostResult,
} from '../../shared/interface/home.interface';
import { AdsenseLoaderService } from '../../shared/services/adsense-loader.service';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { AuthService } from '../../shared/services/auth.service';
import { GamificationStateService } from '../../shared/services/gamification-state.service';
import { LoginRequiredDialogComponent } from '../../shared/components/login-required-dialog/login-required-dialog.component';
import { CelebrationService } from '../../shared/services/celebration.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { HomeService } from '../home/services/home.service';
import { NewsPageComponent } from './news.page';

function mockPost(overrides: Partial<PostDetail> = {}): PostDetail {
  return {
    id: 42,
    slug: 'noticia-teste',
    title: 'Notícia teste',
    author: { name: 'Autor', avatarUrl: '' },
    tags: [],
    readingTime: 3,
    image: 'https://cdn.example/img.jpg',
    categories: [1],
    categoryName: 'Geral',
    categorySlug: 'geral',
    content: '<p>Conteúdo da notícia com texto suficiente para testes.</p>',
    resume: '<p>Resumo</p>',
    liked: false,
    likesCount: 3,
    viewed: false,
    viewsCount: 10,
    ...overrides,
  };
}

function mockMission(
  partial: Partial<MissionApiItem> & Pick<MissionApiItem, 'id' | 'title'>
): MissionApiItem {
  return {
    key: partial.key ?? partial.id,
    description: null,
    target: 1,
    coinReward: 10,
    xpReward: 5,
    progress: 1,
    completed: true,
    completedAt: new Date().toISOString(),
    ...partial,
  };
}

const COACH_KEY = 'cp_article_coach_dismissed';
const MISSED_KEY = 'cp_anon_missed_xp';
const SESSION_MODAL_KEY = 'cp_anon_login_modal_shown';

function clearUx5Storage(): void {
  localStorage.removeItem(COACH_KEY);
  localStorage.removeItem(MISSED_KEY);
  sessionStorage.removeItem(SESSION_MODAL_KEY);
}

describe('NewsPageComponent', () => {
  let component: NewsPageComponent;
  let fixture: ComponentFixture<NewsPageComponent>;
  let homeService: jasmine.SpyObj<HomeService>;
  let missionFeedback: jasmine.SpyObj<MissionFeedbackService>;
  let celebration: jasmine.SpyObj<CelebrationService>;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let snackBar: { openFromComponent: jasmine.Spy; open: jasmine.Spy };
  let authCurrentUser: { uid: string } | null;
  let routeParams: BehaviorSubject<Record<string, string>>;
  let authUser$: BehaviorSubject<{ uid: string } | null>;
  let gamification: jasmine.SpyObj<Pick<GamificationStateService, 'markReadToday'>>;

  beforeEach(async () => {
    clearUx5Storage();
    authUser$ = new BehaviorSubject<{ uid: string } | null>(null);
    gamification = jasmine.createSpyObj('GamificationStateService', ['markReadToday']);
    routeParams = new BehaviorSubject<Record<string, string>>({
      slug: 'noticia-teste',
      categorySlug: 'geral',
    });
    authCurrentUser = { uid: 'firebase-user-1' };

    homeService = jasmine.createSpyObj<HomeService>('HomeService', [
      'getPost',
      'markPostRead',
      'togglePostLike',
      'getDefaultSavedFolderId',
      'invalidateHomeFeedCache',
      'invalidatePostCache',
      'addPostToFolder',
      'removePostFromFolder',
      'markAnonymousView',
    ]);
    missionFeedback = jasmine.createSpyObj<MissionFeedbackService>('MissionFeedbackService', [
      'handleMissionsUpdate',
      'invalidatePendingSeed',
    ]);
    celebration = jasmine.createSpyObj<CelebrationService>('CelebrationService', [
      'celebrateWrite',
      'enqueueXpToast',
    ]);
    celebration.celebrateWrite.and.returnValue(false);
    feedback = jasmine.createSpyObj<FeedbackService>('FeedbackService', [
      'showError',
      'showSuccess',
      'showComingSoon',
    ]);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    snackBar = {
      openFromComponent: jasmine.createSpy('openFromComponent'),
      open: jasmine.createSpy('open'),
    };

    homeService.getPost.and.returnValue(of(mockPost()));
    homeService.getDefaultSavedFolderId.and.returnValue(of(null));
    homeService.markPostRead.and.returnValue(of({ alreadyRead: true }));
    missionFeedback.handleMissionsUpdate.and.returnValue(false);

    const authMock = {
      get currentUser() {
        return authCurrentUser;
      },
      authStateReady: () => Promise.resolve(),
    };
    const seoMock = {
      setArticle: jasmine.createSpy('setArticle'),
      setNoIndexPage: jasmine.createSpy('setNoIndexPage'),
      resetToDefault: jasmine.createSpy('resetToDefault'),
    };

    // Component-level providers beat MatSnackBarModule / root Material injectables.
    await TestBed.configureTestingModule({
      imports: [NewsPageComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        AuthIntentService,
      ],
    })
      .overrideComponent(NewsPageComponent, {
        add: {
          providers: [
            { provide: ActivatedRoute, useValue: { params: routeParams.asObservable() } },
            { provide: HomeService, useValue: homeService },
            { provide: MissionFeedbackService, useValue: missionFeedback },
            { provide: CelebrationService, useValue: celebration },
            { provide: FeedbackService, useValue: feedback },
            { provide: MatSnackBar, useValue: snackBar },
            { provide: MatDialog, useValue: dialog },
            { provide: Auth, useValue: authMock },
            { provide: AuthService, useValue: { user$: authUser$.asObservable() } },
            { provide: GamificationStateService, useValue: gamification },
            { provide: SeoService, useValue: seoMock },
            { provide: UserStateService, useValue: { getUserIdFromStorage: () => 'user-db-1' } },
            {
              provide: AdsenseLoaderService,
              useValue: { enable: jasmine.createSpy('enable') },
            },
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(NewsPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => clearUx5Storage());

  /** Clears idempotency guards so orchestration tests are not poisoned by scroll auto-read. */
  function clearReadGuards(): void {
    const c = component as unknown as {
      readSentForPost: Set<number>;
      readPendingForPost: Set<number>;
      readAttemptedForPost: Set<number>;
      dialogOpen: boolean;
    };
    c.readSentForPost.clear();
    c.readPendingForPost.clear();
    c.readAttemptedForPost.clear();
    c.dialogOpen = false;
  }

  function markAuthenticatedRead(post: PostDetail): void {
    clearReadGuards();
    (
      component as unknown as { markAuthenticatedRead: (p: PostDetail) => void }
    ).markAuthenticatedRead(post);
  }

  it('loads the post from the route slug', () => {
    expect(homeService.getPost).toHaveBeenCalledWith('noticia-teste');
    expect(component.news()?.id).toBe(42);
    expect(component.liked()).toBe(false);
    expect(component.likesCount()).toBe(3);
    expect(component.loadingPost()).toBe(false);
  });

  it('applies watch-page media aspect from onlyVideo metadata', () => {
    homeService.getPost.and.returnValue(
      of(
        mockPost({
          onlyVideo: true,
          content:
            '<figure class="wp-block-video"><video src="https://cdn.example/v.mp4" width="1080" height="1920"></video></figure>',
          video: {
            contentUrl: 'https://cdn.example/v.mp4',
            width: 1080,
            height: 1920,
          },
        })
      )
    );
    routeParams.next({ slug: 'video-retrato', categorySlug: 'comportamento' });
    fixture.detectChanges();

    expect(component.mediaAspectRatio()).toBe('1080 / 1920');
    expect(component.mediaOrientation()).toBe('portrait');

    const shell = fixture.nativeElement.querySelector('.only-video') as HTMLElement | null;
    expect(shell).toBeTruthy();
    expect(shell?.classList.contains('only-video--portrait')).toBe(true);
    expect(shell?.style.getPropertyValue('--media-ar').trim()).toBe('1080 / 1920');
  });

  it('shows read XP toast on first granted READ_XP when no mission completed', () => {
    const post = mockPost({ viewed: false });
    component.news.set(post);

    const res: ReadPostResult = {
      viewsCount: 11,
      rewards: [{ source: 'READ_XP:42', reason: 'granted', coinsDelta: 0, xpDelta: 15 }],
      missions: [],
    };
    homeService.markPostRead.and.returnValue(of(res));
    celebration.celebrateWrite.and.returnValue(false);
    homeService.markPostRead.calls.reset();
    celebration.celebrateWrite.calls.reset();

    markAuthenticatedRead(post);

    expect(missionFeedback.invalidatePendingSeed).toHaveBeenCalled();
    expect(homeService.markPostRead).toHaveBeenCalledWith(42, 'noticia-teste');
    expect(celebration.celebrateWrite).toHaveBeenCalledWith(
      jasmine.objectContaining({
        missions: [],
        rewards: res.rewards,
        xpToast: jasmine.objectContaining({ points: 15 }),
      })
    );
  });

  it('does not show read XP toast when alreadyRead', () => {
    const post = mockPost({ viewed: false });
    component.news.set(post);

    homeService.markPostRead.and.returnValue(
      of({
        alreadyRead: true,
        rewards: [{ source: 'READ_XP:42', reason: 'granted', coinsDelta: 0, xpDelta: 10 }],
      })
    );
    celebration.celebrateWrite.and.returnValue(false);
    homeService.markPostRead.calls.reset();
    celebration.celebrateWrite.calls.reset();

    markAuthenticatedRead(post);

    expect(homeService.markPostRead).toHaveBeenCalledWith(42, 'noticia-teste');
    expect(celebration.celebrateWrite).toHaveBeenCalledWith(
      jasmine.objectContaining({
        xpToast: null,
      })
    );
  });

  it('queues XP + mission together through CelebrationService (no toast collision)', () => {
    const post = mockPost({ viewed: false });
    component.news.set(post);
    const missions = [mockMission({ id: 'm1', title: 'Ler 1' })];
    const rewards: ReadPostResult['rewards'] = [
      { source: 'READ_XP:42', reason: 'granted', coinsDelta: 0, xpDelta: 10 },
    ];

    homeService.markPostRead.and.returnValue(of({ rewards, missions }));
    celebration.celebrateWrite.and.returnValue(true);
    homeService.markPostRead.calls.reset();
    celebration.celebrateWrite.calls.reset();

    markAuthenticatedRead(post);

    expect(celebration.celebrateWrite).toHaveBeenCalledWith(
      jasmine.objectContaining({
        missions,
        rewards,
        xpToast: jasmine.objectContaining({ points: 10 }),
      })
    );
  });

  it('optimistically toggles like and rolls back on API error', () => {
    const post = mockPost({ liked: false, likesCount: 3 });
    component.news.set(post);
    component.liked.set(false);
    component.likesCount.set(3);
    component.likeFeedbackThankYou.set(false);

    const like$ = new Subject<PostLikePayload>();
    homeService.togglePostLike.and.returnValue(like$.asObservable());

    component.onLikeClick();

    expect(homeService.togglePostLike).toHaveBeenCalledWith(42);
    expect(component.liked()).toBe(true);
    expect(component.likesCount()).toBe(4);
    expect(component.likePending()).toBe(true);
    expect(component.likeFeedbackThankYou()).toBe(true);

    like$.error({ status: 500, message: 'fail' });

    expect(component.liked()).toBe(false);
    expect(component.likesCount()).toBe(3);
    expect(component.likePending()).toBe(false);
    expect(component.likeFeedbackThankYou()).toBe(false);
    expect(feedback.showError).toHaveBeenCalled();
    const errMsg = feedback.showError.calls.mostRecent().args[0] as string;
    expect(errMsg.length).toBeGreaterThan(0);
  });

  it('keeps server-confirmed like state on success', () => {
    const post = mockPost({ liked: false, likesCount: 3 });
    component.news.set(post);
    component.liked.set(false);
    component.likesCount.set(3);

    homeService.togglePostLike.and.returnValue(
      of({ liked: true, likesCount: 9, missions: [] })
    );
    celebration.celebrateWrite.and.returnValue(false);

    component.onLikeClick();

    expect(component.liked()).toBe(true);
    expect(component.likesCount()).toBe(9);
    expect(component.likePending()).toBe(false);
    expect(homeService.invalidatePostCache).toHaveBeenCalledWith('noticia-teste');
    expect(celebration.celebrateWrite).toHaveBeenCalledWith(
      jasmine.objectContaining({ missions: [] })
    );
  });

  it('forwards unlike revocation rewards so the reverted mission is announced', () => {
    const post = mockPost({ liked: true, likesCount: 10 });
    component.news.set(post);
    component.liked.set(true);
    component.likesCount.set(10);

    const missions = [
      mockMission({ id: 'm-like', title: 'Curtir 10 publicações', completed: false, progress: 9, target: 10 }),
    ];
    const rewards: PostLikePayload['rewards'] = [
      { source: 'MISSION:m-like', reason: 'revoked', coinsDelta: -50, xpDelta: -20 },
    ];
    homeService.togglePostLike.and.returnValue(of({ liked: false, likesCount: 9, missions, rewards }));
    celebration.celebrateWrite.and.returnValue(false);

    component.onLikeClick();

    expect(component.liked()).toBe(false);
    expect(component.likesCount()).toBe(9);
    expect(celebration.celebrateWrite).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ missions, rewards })
    );
  });

  it('opens login dialog instead of liking when logged out', () => {
    authCurrentUser = null;
    clearReadGuards();
    const post = mockPost();
    component.news.set(post);
    component.liked.set(false);
    component.likesCount.set(3);
    dialog.open.calls.reset();
    homeService.togglePostLike.calls.reset();

    component.onLikeClick();

    expect(homeService.togglePostLike).not.toHaveBeenCalled();
    expect(component.liked()).toBe(false);
    expect(component.likesCount()).toBe(3);
    expect(dialog.open).toHaveBeenCalled();
    const dialogData = dialog.open.calls.mostRecent().args[1] as {
      data: {
        action?: string;
        xpAmount?: number;
        returnUrl: string;
        pendingAction?: { type: string; postId: number };
      };
    };
    expect(dialogData.data.action).toBe('like');
    // No hardcoded XP promise for likes; the like is replayed after login instead.
    expect(dialogData.data.xpAmount).toBeUndefined();
    expect(dialogData.data.pendingAction).toEqual({ type: 'like', postId: 42 });
    expect(dialogData.data.returnUrl).toEqual(jasmine.any(String));
  });

  it('does not fake-toggle Seguindo and shows coming-soon for Seguir', () => {
    authCurrentUser = { uid: 'firebase-user-1' };
    component.news.set(mockPost());
    component.following.set(false);
    feedback.showComingSoon.calls.reset();

    component.onFollowClick();

    expect(component.following()).toBe(false);
    expect(feedback.showComingSoon).toHaveBeenCalledWith('Seguir autores');
  });

  it('gives coming-soon feedback for Ouvir instead of a silent no-op', () => {
    authCurrentUser = { uid: 'firebase-user-1' };
    component.news.set(mockPost());
    feedback.showComingSoon.calls.reset();

    component.onListenClick();

    expect(feedback.showComingSoon).toHaveBeenCalledWith('Ouvir matéria');
  });

  it('keeps the article sheet above sticky hero chrome so Em breve teasers are not covered by back/share', () => {
    component.news.set(mockPost());
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const hero = root.querySelector('.news-page') as HTMLElement | null;
    const sheet = root.querySelector('.content') as HTMLElement | null;
    expect(hero).toBeTruthy();
    expect(sheet).toBeTruthy();

    const heroZ = Number.parseInt(getComputedStyle(hero!).zIndex, 10);
    const sheetZ = Number.parseInt(getComputedStyle(sheet!).zIndex, 10);
    expect(Number.isFinite(sheetZ)).toBe(true);
    expect(Number.isFinite(heroZ) ? sheetZ > heroZ : sheetZ > 0).toBe(true);
    expect(getComputedStyle(sheet!).position).toBe('relative');
  });

  it('shows feedback error when markPostRead fails', () => {
    const post = mockPost();
    component.news.set(post);
    homeService.markPostRead.and.returnValue(throwError(() => ({ status: 500 })));
    feedback.showError.calls.reset();

    markAuthenticatedRead(post);

    expect(feedback.showError).toHaveBeenCalled();
  });

  describe('article-end read tracking', () => {
    function resetEndTracking(): void {
      clearReadGuards();
      (
        component as unknown as { articleEndReachedForPost: Set<number> }
      ).articleEndReachedForPost.clear();
      homeService.markPostRead.calls.reset();
      homeService.markAnonymousView.calls.reset();
    }

    function setupEndTracking(): void {
      (component as unknown as { setupArticleEndTracking: () => void }).setupArticleEndTracking();
    }

    function teardownEndTracking(): void {
      (
        component as unknown as { teardownArticleEndTracking: () => void }
      ).teardownArticleEndTracking();
    }

    /** Lets the `authStateReady().then(...)` continuation in tryMarkAsRead run. */
    async function flushAuthReady(): Promise<void> {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }

    // Drop the real IO/dwell timer armed by the page's own post-load setTimeout.
    beforeEach(() => teardownEndTracking());
    afterEach(() => teardownEndTracking());

    it('onArticleEndReached marks an authenticated read without any scroll', async () => {
      resetEndTracking();
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      component.onArticleEndReached();
      await flushAuthReady();

      expect(homeService.markPostRead).toHaveBeenCalledOnceWith(42, 'noticia-teste');
      expect(homeService.markAnonymousView).not.toHaveBeenCalled();
      expect(component.readingTime()).toBe(100);
      expect(component.news()?.viewed).toBe(true);
    });

    it('onArticleEndReached skips markPostRead and celebrateWrite when already viewed', async () => {
      resetEndTracking();
      component.news.set(mockPost({ viewed: true }));
      homeService.markPostRead.calls.reset();
      celebration.celebrateWrite.calls.reset();

      component.onArticleEndReached();
      await flushAuthReady();

      expect(homeService.markPostRead).not.toHaveBeenCalled();
      expect(celebration.celebrateWrite).not.toHaveBeenCalled();
      expect(component.readingTime()).toBe(100);
      expect(component.news()?.viewed).toBe(true);
    });

    it('onArticleEndReached is idempotent per post (no duplicate read requests)', async () => {
      resetEndTracking();
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      component.onArticleEndReached();
      component.onArticleEndReached();
      await flushAuthReady();
      component.onArticleEndReached();
      await flushAuthReady();

      expect(homeService.markPostRead).toHaveBeenCalledTimes(1);
    });

    it('onArticleEndReached records an anonymous view when logged out', async () => {
      authCurrentUser = null;
      resetEndTracking();
      homeService.markAnonymousView.and.returnValue(
        of({ wordpressPostId: 42, viewsCount: 11, alreadyViewed: false })
      );

      component.onArticleEndReached();
      await flushAuthReady();

      expect(homeService.markPostRead).not.toHaveBeenCalled();
      expect(homeService.markAnonymousView).toHaveBeenCalledTimes(1);
      expect(homeService.markAnonymousView.calls.mostRecent().args[0]).toBe(42);
    });

    it('dwell fallback fires onArticleEndReached after 1.5s when the sentinel is already visible', fakeAsync(() => {
      resetEndTracking();
      const sentinel = fixture.nativeElement.querySelector(
        '[data-article-end-sentinel]'
      ) as HTMLElement;
      expect(sentinel).not.toBeNull();
      spyOn(sentinel, 'getBoundingClientRect').and.returnValue({
        top: 10,
        bottom: 11,
        left: 0,
        right: 10,
        width: 10,
        height: 1,
        x: 0,
        y: 10,
        toJSON: () => ({}),
      } as DOMRect);
      const endSpy = spyOn(component, 'onArticleEndReached').and.callThrough();
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      setupEndTracking();
      tick(1499);
      expect(endSpy).not.toHaveBeenCalled();

      tick(1);
      expect(endSpy).toHaveBeenCalledTimes(1);

      tick();
      expect(homeService.markPostRead).toHaveBeenCalledOnceWith(42, 'noticia-teste');
      teardownEndTracking();
    }));

    it('dwell fallback does nothing when the sentinel is far below the viewport', fakeAsync(() => {
      resetEndTracking();
      const sentinel = fixture.nativeElement.querySelector(
        '[data-article-end-sentinel]'
      ) as HTMLElement;
      spyOn(sentinel, 'getBoundingClientRect').and.returnValue({
        top: window.innerHeight + 500,
        bottom: window.innerHeight + 501,
        left: 0,
        right: 10,
        width: 10,
        height: 1,
        x: 0,
        y: window.innerHeight + 500,
        toJSON: () => ({}),
      } as DOMRect);
      const endSpy = spyOn(component, 'onArticleEndReached').and.callThrough();

      setupEndTracking();
      tick(1500);
      tick();

      expect(endSpy).not.toHaveBeenCalled();
      expect(homeService.markPostRead).not.toHaveBeenCalled();
      teardownEndTracking();
    }));
  });

  describe('already-read state', () => {
    function render(): HTMLElement {
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    function xpTagText(el: HTMLElement): string {
      return (el.querySelector('.tag-xp')?.textContent ?? '').replace(/\s+/g, ' ').trim();
    }

    it('shows the already-read chip and "✓ Lido · XP ganho" when viewed and signed in', () => {
      component.news.set(mockPost({ viewed: true }));
      const el = render();

      expect(component.showAlreadyReadChip()).toBe(true);
      const chip = el.querySelector('[data-testid="already-read-chip"]');
      expect(chip?.textContent).toContain('Você já ganhou o XP desta matéria');
      expect(xpTagText(el)).toBe('✓ Lido · XP ganho');
      expect(xpTagText(el)).not.toContain('+10 XP');
    });

    it('hides the chip when the post is viewed but the user is signed out', () => {
      authCurrentUser = null;
      component.news.set(mockPost({ viewed: true }));
      const el = render();

      expect(component.showAlreadyReadChip()).toBe(false);
      expect(el.querySelector('[data-testid="already-read-chip"]')).toBeNull();
    });

    it('hides the chip and shows the default +10 XP tag when not viewed', () => {
      component.news.set(mockPost({ viewed: false }));
      const el = render();

      expect(component.showAlreadyReadChip()).toBe(false);
      expect(el.querySelector('[data-testid="already-read-chip"]')).toBeNull();
      expect(xpTagText(el)).toBe('+10 XP');
    });

    it('uses the post xpPerRead in the XP tag when not viewed', () => {
      component.news.set(mockPost({ viewed: false, xpPerRead: 30 }));
      const el = render();

      expect(xpTagText(el)).toBe('+30 XP');
    });

    it('flips the tag to "✓ Lido · XP ganho" after a successful authenticated read', () => {
      const post = mockPost({ viewed: false, xpPerRead: 30 });
      component.news.set(post);
      expect(xpTagText(render())).toBe('+30 XP');

      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));
      markAuthenticatedRead(post);
      const el = render();

      expect(xpTagText(el)).toBe('✓ Lido · XP ganho');
      expect(el.querySelector('[data-testid="already-read-chip"]')).not.toBeNull();
    });
  });

  describe('UX-5 coach-mark (P1-10)', () => {
    function render(): HTMLElement {
      (component as unknown as { teardownArticleEndTracking: () => void }).teardownArticleEndTracking();
      component.articleFinished.set(false);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('shows the XP coach-mark near the top for an unread post', () => {
      component.news.set(mockPost({ viewed: false, xpPerRead: 25 }));
      const mark = render().querySelector('[data-testid="article-coach-mark"]');

      expect(mark?.textContent).toContain('Role até o fim da matéria para ganhar +25 XP');
      expect((mark?.textContent ?? '').toLowerCase()).not.toContain('pontos');
    });

    it('defaults the coach-mark XP to 10 when the post has no xpPerRead', () => {
      component.news.set(mockPost({ viewed: false }));
      expect(render().querySelector('[data-testid="article-coach-mark"]')?.textContent).toContain(
        '+10 XP'
      );
    });

    it('dismiss hides it, persists the flag, and it does not return for a new page instance', () => {
      component.news.set(mockPost({ viewed: false }));
      const el = render();
      (el.querySelector('[data-testid="coach-mark-dismiss"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(el.querySelector('[data-testid="article-coach-mark"]')).toBeNull();
      expect(localStorage.getItem(COACH_KEY)).toBe('1');

      const second = TestBed.createComponent(NewsPageComponent);
      second.componentInstance.news.set(mockPost({ viewed: false }));
      second.detectChanges();
      expect(
        (second.nativeElement as HTMLElement).querySelector('[data-testid="article-coach-mark"]')
      ).toBeNull();
      expect(second.componentInstance.coachMarkVisible()).toBe(false);
    });

    it('is hidden when the post was already viewed', () => {
      component.news.set(mockPost({ viewed: true }));
      expect(render().querySelector('[data-testid="article-coach-mark"]')).toBeNull();
      expect(localStorage.getItem(COACH_KEY)).toBeNull();
    });

    it('is hidden once the end of the article is reached', () => {
      component.news.set(mockPost({ viewed: false }));
      expect(render().querySelector('[data-testid="article-coach-mark"]')).not.toBeNull();

      component.articleFinished.set(true);
      fixture.detectChanges();
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="article-coach-mark"]')
      ).toBeNull();
    });
  });

  describe('UX-5 anonymous missed XP (P1-11)', () => {
    function recordAnonymous(post: PostDetail): void {
      clearReadGuards();
      (
        component as unknown as { recordAnonymousView: (p: PostDetail) => void }
      ).recordAnonymousView(post);
    }

    function render(): HTMLElement {
      (component as unknown as { teardownArticleEndTracking: () => void }).teardownArticleEndTracking();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    beforeEach(() => {
      authCurrentUser = null;
      homeService.markAnonymousView.and.returnValue(
        of({ wordpressPostId: 42, viewsCount: 11, alreadyViewed: false })
      );
      dialog.open.calls.reset();
    });

    it('opens the login modal once per session on the first successful anonymous finish', () => {
      const post = mockPost({ id: 42, xpPerRead: 10 });
      component.news.set(post);

      recordAnonymous(post);

      expect(dialog.open).toHaveBeenCalledTimes(1);
      const [cmp, cfg] = dialog.open.calls.mostRecent().args as [unknown, { data: Record<string, unknown> }];
      expect(cmp).toBe(LoginRequiredDialogComponent);
      expect(cfg.data['action']).toBe('read');
      expect(cfg.data['xpAmount']).toBe(10);
      expect(typeof cfg.data['returnUrl']).toBe('string');
      expect(sessionStorage.getItem(SESSION_MODAL_KEY)).toBe('1');
      expect(component.showLoginModalOnce()).toBe(true);
      expect(component.missedXpToday()).toBe(10);
      expect(render().querySelector('[data-testid="missed-xp-card"]')).toBeNull();
    });

    it('never opens the modal nor records missed XP when the anonymous view fails', () => {
      for (const status of [400, 404, 429, 500]) {
        homeService.markAnonymousView.and.returnValue(throwError(() => ({ status })));
        recordAnonymous(mockPost({ id: 42 }));
      }

      expect(dialog.open).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(SESSION_MODAL_KEY)).toBeNull();
      expect(localStorage.getItem(MISSED_KEY)).toBeNull();
      expect(component.missedXpToday()).toBe(0);
      expect(render().querySelector('[data-testid="missed-xp-card"]')).toBeNull();
    });

    it('a failed view does not consume the once-per-session modal', () => {
      homeService.markAnonymousView.and.returnValue(throwError(() => ({ status: 500 })));
      recordAnonymous(mockPost({ id: 42 }));
      expect(dialog.open).not.toHaveBeenCalled();

      homeService.markAnonymousView.and.returnValue(
        of({ wordpressPostId: 43, viewsCount: 1, alreadyViewed: false })
      );
      recordAnonymous(mockPost({ id: 43 }));
      expect(dialog.open).toHaveBeenCalledTimes(1);
    });

    it('does not reopen the modal on the second finish and shows the inline card with unique missed XP', () => {
      const first = mockPost({ id: 42, xpPerRead: 10 });
      const second = mockPost({ id: 43, slug: 'outra', xpPerRead: 10 });
      component.news.set(first);
      recordAnonymous(first);
      expect(dialog.open).toHaveBeenCalledTimes(1);

      component.news.set(second);
      recordAnonymous(second);

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(component.showLoginModalOnce()).toBe(false);
      expect(component.missedXpToday()).toBe(20);
      const card = render().querySelector('[data-testid="missed-xp-card"]');
      expect(card?.textContent).toContain('Você já poderia ter ganho +20 XP hoje');
      expect(card?.textContent).toContain('Entrar para acumular XP');
      expect((card?.textContent ?? '').toLowerCase()).not.toContain('pontos');
    });

    it('counts the same post only once toward missed XP', () => {
      const post = mockPost({ id: 42, xpPerRead: 10 });
      component.news.set(post);
      recordAnonymous(post);
      recordAnonymous(post);

      expect(component.missedXpToday()).toBe(10);
      expect(JSON.parse(localStorage.getItem(MISSED_KEY) ?? '{}').postIds).toEqual([42]);
      expect(dialog.open).toHaveBeenCalledTimes(1);
    });

    it('inline CTA opens the login dialog with the current returnUrl', () => {
      sessionStorage.setItem(SESSION_MODAL_KEY, '1');
      const post = mockPost({ id: 42, xpPerRead: 15 });
      component.news.set(post);
      recordAnonymous(post);

      const el = render();
      (el.querySelector('[data-testid="missed-xp-login"]') as HTMLButtonElement).click();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      const [cmp, cfg] = dialog.open.calls.mostRecent().args as [unknown, { data: Record<string, unknown> }];
      expect(cmp).toBe(LoginRequiredDialogComponent);
      expect(cfg.data['action']).toBe('read');
      expect(cfg.data['xpAmount']).toBe(15);
      expect(cfg.data['returnUrl']).toBe(TestBed.inject(Router).url);
    });

    it('clears the missed XP counter and card when the user authenticates', () => {
      sessionStorage.setItem(SESSION_MODAL_KEY, '1');
      const post = mockPost({ id: 42 });
      component.news.set(post);
      recordAnonymous(post);
      expect(render().querySelector('[data-testid="missed-xp-card"]')).not.toBeNull();
      expect(localStorage.getItem(MISSED_KEY)).not.toBeNull();

      authUser$.next({ uid: 'u1' });
      fixture.detectChanges();

      expect(localStorage.getItem(MISSED_KEY)).toBeNull();
      expect(component.missedXpToday()).toBe(0);
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="missed-xp-card"]')
      ).toBeNull();
    });
  });

  describe('UX-5 authenticated read side effects (P1-04)', () => {
    function render(): HTMLElement {
      (component as unknown as { teardownArticleEndTracking: () => void }).teardownArticleEndTracking();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('marks the day as read in gamification state after a successful authenticated read', () => {
      const post = mockPost({ viewed: false });
      component.news.set(post);
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));
      gamification.markReadToday.calls.reset();

      markAuthenticatedRead(post);

      expect(gamification.markReadToday).toHaveBeenCalledTimes(1);
    });

    it('does not mark the day as read when the server says alreadyRead or the request fails', () => {
      const post = mockPost({ viewed: false });
      component.news.set(post);
      gamification.markReadToday.calls.reset();

      homeService.markPostRead.and.returnValue(of({ alreadyRead: true }));
      markAuthenticatedRead(post);
      homeService.markPostRead.and.returnValue(throwError(() => ({ status: 500 })));
      markAuthenticatedRead(post);

      expect(gamification.markReadToday).not.toHaveBeenCalled();
    });

    it('renders a near-miss card with the nudge message and deep link after an authenticated read', () => {
      const post = mockPost({ viewed: false });
      component.news.set(post);
      const missions = [
        mockMission({
          id: 'near',
          title: 'Sequência de leitura',
          metricKey: 'consecutive_reading_days',
          target: 5,
          progress: 4,
          completed: false,
          coinReward: 30,
        }),
      ];
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11, missions }));

      markAuthenticatedRead(post);

      const nudge = component.nearMissNudge();
      expect(nudge?.kind).toBe('mission');
      expect(nudge?.route).toBe('/frequencia');
      const card = render().querySelector('[data-testid="near-miss-card"]');
      expect(card?.textContent).toContain(
        'Falta 1 ação para concluir “Sequência de leitura” (+30 moedas)'
      );
      const link = card?.querySelector('a[data-testid="near-miss-cta"]');
      expect(link?.getAttribute('href')).toBe('/frequencia');
      expect((card?.textContent ?? '').toLowerCase()).not.toContain('pontos');
    });

    it('does not render a near-miss card when no mission or badge is close', () => {
      const post = mockPost({ viewed: false });
      component.news.set(post);
      homeService.markPostRead.and.returnValue(
        of({
          viewsCount: 11,
          missions: [mockMission({ id: 'far', title: 'Longe', target: 100, progress: 1, completed: false })],
        })
      );

      markAuthenticatedRead(post);

      expect(component.nearMissNudge()).toBeNull();
      expect(render().querySelector('[data-testid="near-miss-card"]')).toBeNull();
    });

    it('forwards badges and levelProgress from the read response into celebrateWrite', () => {
      const post = mockPost({ viewed: false });
      component.news.set(post);
      const levelProgress = {
        percentage: 80,
        currentLevel: 2,
        nextLevel: 3,
        xp: { current: 120, requiredForNext: 100, bandMinXp: 0 },
        missions: { current: 2, requiredForNext: 3 },
      };
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11, levelProgress }));
      celebration.celebrateWrite.calls.reset();

      markAuthenticatedRead(post);

      expect(celebration.celebrateWrite).toHaveBeenCalledWith(
        jasmine.objectContaining({ levelProgress })
      );
      expect(component.nearMissNudge()?.kind).toBe('level');
      expect(component.nearMissNudge()?.route).toBe('/missions');
    });
  });

  describe('video watch tracking for read XP', () => {
    function resetEndTracking(): void {
      clearReadGuards();
      (
        component as unknown as { articleEndReachedForPost: Set<number> }
      ).articleEndReachedForPost.clear();
      homeService.markPostRead.calls.reset();
      homeService.markAnonymousView.calls.reset();
    }

    function setupEndTracking(): void {
      (component as unknown as { setupArticleEndTracking: () => void }).setupArticleEndTracking();
    }

    function teardownEndTracking(): void {
      (
        component as unknown as { teardownArticleEndTracking: () => void }
      ).teardownArticleEndTracking();
      (
        component as unknown as { teardownVideoWatchTracking: () => void }
      ).teardownVideoWatchTracking();
    }

    async function flushAuthReady(): Promise<void> {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }

    beforeEach(() => teardownEndTracking());
    afterEach(() => teardownEndTracking());

    it('keeps plain-text article sentinel + 1.5s dwell behavior unchanged', fakeAsync(() => {
      resetEndTracking();
      component.postContentType.set('article');
      component.news.set(mockPost({ viewed: false }));
      const sentinel = fixture.nativeElement.querySelector(
        '[data-article-end-sentinel]'
      ) as HTMLElement;
      spyOn(sentinel, 'getBoundingClientRect').and.returnValue({
        top: 10,
        bottom: 11,
        left: 0,
        right: 10,
        width: 10,
        height: 1,
        x: 0,
        y: 10,
        toJSON: () => ({}),
      } as DOMRect);
      const endSpy = spyOn(component, 'onArticleEndReached').and.callThrough();
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      setupEndTracking();
      tick(1499);
      expect(endSpy).not.toHaveBeenCalled();
      tick(1);
      expect(endSpy).toHaveBeenCalledTimes(1);
      tick();
      expect(homeService.markPostRead).toHaveBeenCalledOnceWith(42, 'noticia-teste');
    }));

    it('video posts do not trigger read XP on sentinel or 1.5s dwell', fakeAsync(() => {
      resetEndTracking();
      component.postContentType.set('video');
      component.news.set(mockPost({ viewed: false }));
      const sentinel = fixture.nativeElement.querySelector(
        '[data-article-end-sentinel]'
      ) as HTMLElement;
      spyOn(sentinel, 'getBoundingClientRect').and.returnValue({
        top: 10,
        bottom: 11,
        left: 0,
        right: 10,
        width: 10,
        height: 1,
        x: 0,
        y: 10,
        toJSON: () => ({}),
      } as DOMRect);
      const endSpy = spyOn(component, 'onArticleEndReached').and.callThrough();
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      setupEndTracking();
      tick(2000);
      tick();

      expect(endSpy).not.toHaveBeenCalled();
      expect(homeService.markPostRead).not.toHaveBeenCalled();
    }));

    it('video posts trigger read XP only when VideoWatchTracker completes', async () => {
      resetEndTracking();
      component.postContentType.set('video');
      component.news.set(mockPost({ viewed: false }));
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      component.onVideoWatchThresholdMet();
      await flushAuthReady();

      expect(homeService.markPostRead).toHaveBeenCalledOnceWith(42, 'noticia-teste');
      expect(component.articleFinished()).toBe(true);
      expect(component.news()?.viewed).toBe(true);
    });

    it('shows Assista ao vídeo coach-mark for unread video posts', () => {
      clearUx5Storage();
      (
        component as unknown as { coachMarkDismissed: { set: (v: boolean) => void } }
      ).coachMarkDismissed.set(false);
      component.postContentType.set('video');
      component.news.set(mockPost({ viewed: false, xpPerRead: 25 }));
      component.articleFinished.set(false);
      fixture.detectChanges();

      const mark = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="article-coach-mark"]'
      );
      expect(mark?.textContent).toContain('Assista ao vídeo para ganhar +25 XP');
      expect(mark?.textContent).not.toContain('Role até o fim');
    });

    it('mixed posts trigger read XP once from the text sentinel', async () => {
      resetEndTracking();
      component.postContentType.set('mixed');
      component.news.set(mockPost({ viewed: false }));
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      component.onArticleEndReached();
      component.onVideoWatchThresholdMet();
      await flushAuthReady();

      expect(homeService.markPostRead).toHaveBeenCalledTimes(1);
    });

    it('mixed posts trigger read XP once from the video threshold', async () => {
      resetEndTracking();
      component.postContentType.set('mixed');
      component.news.set(mockPost({ viewed: false }));
      homeService.markPostRead.and.returnValue(of({ viewsCount: 11 }));

      component.onVideoWatchThresholdMet();
      component.onArticleEndReached();
      await flushAuthReady();

      expect(homeService.markPostRead).toHaveBeenCalledTimes(1);
      expect(component.articleFinished()).toBe(true);
    });

    it('classifies loaded HTML and enables enablejsapi on YouTube embeds', () => {
      const html =
        '<p>um dois tres quatro cinco seis sete oito nove dez</p>'.repeat(3) +
        '<iframe src="https://www.youtube.com/embed/abcdefghijk?si=abc"></iframe>';
      homeService.getPost.and.returnValue(of(mockPost({ content: html, viewed: false })));
      routeParams.next({ slug: 'video-post', categorySlug: 'geral' });
      fixture.detectChanges();

      expect(component.postContentType()).toBe('video');
      const body = fixture.nativeElement.querySelector('.article-body') as HTMLElement | null;
      const iframe = body?.querySelector('iframe');
      expect(iframe?.getAttribute('src') ?? '').toContain('enablejsapi=1');
      expect(iframe?.getAttribute('src') ?? '').toContain('si=abc');
    });
  });
});

