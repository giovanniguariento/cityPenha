import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { UserStateService } from '../../core/state/user-state.service';
import { ReadRewardToastComponent } from '../../shared/components/read-reward-toast/read-reward-toast.component';
import {
  MissionApiItem,
  PostDetail,
  PostLikePayload,
  ReadPostResult,
} from '../../shared/interface/home.interface';
import { AdsenseLoaderService } from '../../shared/services/adsense-loader.service';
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

describe('NewsPageComponent', () => {
  let component: NewsPageComponent;
  let fixture: ComponentFixture<NewsPageComponent>;
  let homeService: jasmine.SpyObj<HomeService>;
  let missionFeedback: jasmine.SpyObj<MissionFeedbackService>;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let snackBar: { openFromComponent: jasmine.Spy; open: jasmine.Spy };
  let authCurrentUser: { uid: string } | null;
  let routeParams: BehaviorSubject<Record<string, string>>;

  beforeEach(async () => {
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
    feedback = jasmine.createSpyObj<FeedbackService>('FeedbackService', [
      'showError',
      'showSuccess',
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
      ],
    })
      .overrideComponent(NewsPageComponent, {
        add: {
          providers: [
            { provide: ActivatedRoute, useValue: { params: routeParams.asObservable() } },
            { provide: HomeService, useValue: homeService },
            { provide: MissionFeedbackService, useValue: missionFeedback },
            { provide: FeedbackService, useValue: feedback },
            { provide: MatSnackBar, useValue: snackBar },
            { provide: MatDialog, useValue: dialog },
            { provide: Auth, useValue: authMock },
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
    missionFeedback.handleMissionsUpdate.and.returnValue(false);
    homeService.markPostRead.calls.reset();
    snackBar.openFromComponent.calls.reset();
    snackBar.open.calls.reset();

    markAuthenticatedRead(post);

    expect(missionFeedback.invalidatePendingSeed).toHaveBeenCalled();
    expect(homeService.markPostRead).toHaveBeenCalledWith(42, 'noticia-teste');
    expect(missionFeedback.handleMissionsUpdate).toHaveBeenCalledWith([], res.rewards);
    expect(snackBar.openFromComponent).toHaveBeenCalledWith(
      ReadRewardToastComponent,
      jasmine.objectContaining({
        data: { points: 15 },
        panelClass: ['read-reward-snackbar'],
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
    missionFeedback.handleMissionsUpdate.and.returnValue(false);
    homeService.markPostRead.calls.reset();
    snackBar.openFromComponent.calls.reset();
    snackBar.open.calls.reset();

    markAuthenticatedRead(post);

    expect(homeService.markPostRead).toHaveBeenCalledWith(42, 'noticia-teste');
    expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('suppresses read XP toast when a mission completed in the same response', () => {
    const post = mockPost({ viewed: false });
    component.news.set(post);
    const missions = [mockMission({ id: 'm1', title: 'Ler 1' })];
    const rewards: ReadPostResult['rewards'] = [
      { source: 'READ_XP:42', reason: 'granted', coinsDelta: 0, xpDelta: 10 },
    ];

    homeService.markPostRead.and.returnValue(of({ rewards, missions }));
    missionFeedback.handleMissionsUpdate.and.returnValue(true);
    homeService.markPostRead.calls.reset();
    snackBar.openFromComponent.calls.reset();
    snackBar.open.calls.reset();

    markAuthenticatedRead(post);

    expect(missionFeedback.handleMissionsUpdate).toHaveBeenCalledWith(missions, rewards);
    expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    expect(snackBar.open).not.toHaveBeenCalled();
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
    missionFeedback.handleMissionsUpdate.and.returnValue(false);

    component.onLikeClick();

    expect(component.liked()).toBe(true);
    expect(component.likesCount()).toBe(9);
    expect(component.likePending()).toBe(false);
    expect(homeService.invalidatePostCache).toHaveBeenCalledWith('noticia-teste');
    expect(missionFeedback.handleMissionsUpdate).toHaveBeenCalledWith([], undefined);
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
    missionFeedback.handleMissionsUpdate.and.returnValue(false);

    component.onLikeClick();

    expect(component.liked()).toBe(false);
    expect(component.likesCount()).toBe(9);
    expect(missionFeedback.handleMissionsUpdate).toHaveBeenCalledOnceWith(missions, rewards);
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
      data: { actionLabel: string; points: number };
    };
    expect(dialogData.data.actionLabel).toBe('curtir esta notícia');
    expect(dialogData.data.points).toBe(5);
  });

  it('shows feedback error when markPostRead fails', () => {
    const post = mockPost();
    component.news.set(post);
    homeService.markPostRead.and.returnValue(throwError(() => ({ status: 500 })));
    feedback.showError.calls.reset();

    markAuthenticatedRead(post);

    expect(feedback.showError).toHaveBeenCalled();
  });
});
