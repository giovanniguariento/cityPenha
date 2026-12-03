import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { ConfirmDialogComponent } from '../../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CommentView, DeleteCommentPayload } from '../../../../../shared/interface/home.interface';
import { AuthService } from '../../../../../shared/services/auth.service';
import { FeedbackService } from '../../../../../shared/services/feedback.service';
import { ExperienceService } from '../../../../experiences/services/experience.service';
import { HomeService } from '../../../../home/services/home.service';
import { CommentService } from '../../../services/comment.service';
import { CommentsSectionComponent } from './comments-section.component';

const ownComment = (overrides: Partial<CommentView> = {}): CommentView => ({
  id: 'c-own',
  content: 'Meu comentário',
  author: { id: 'user-db-1', name: 'Eu', avatarUrl: null },
  createdAt: '2026-11-29T12:00:00.000Z',
  createdAtRelative: 'agora',
  likeCount: 0,
  replyCount: 0,
  liked: false,
  isOwn: true,
  ...overrides,
});

const CONFIRM_COPY = 'Excluir este comentário? O XP ganho por ele será revertido.';
const REVOCATION_CONFIG = jasmine.objectContaining({
  panelClass: ['app-feedback-snackbar', 'app-feedback-snackbar--info'],
});

describe('CommentsSectionComponent — delete revocation feedback (P0-09)', () => {
  let fixture: ComponentFixture<CommentsSectionComponent>;
  let root: HTMLElement;
  let commentService: jasmine.SpyObj<CommentService>;
  let experienceService: jasmine.SpyObj<ExperienceService>;
  let dialog: { open: jasmine.Spy };
  let confirmResult: boolean;
  let snackBar: { open: jasmine.Spy; openFromComponent: jasmine.Spy };
  let feedback: jasmine.SpyObj<FeedbackService>;

  function snackRef() {
    return { afterDismissed: () => new Subject<void>().asObservable() };
  }

  async function setup(target: { wordpressPostId?: number; experienceId?: string }): Promise<void> {
    commentService = jasmine.createSpyObj<CommentService>('CommentService', ['listTopLevel', 'delete']);
    experienceService = jasmine.createSpyObj<ExperienceService>('ExperienceService', [
      'listComments',
      'deleteComment',
    ]);
    const list = of({ data: [ownComment()], meta: { nextCursor: null } });
    commentService.listTopLevel.and.returnValue(list);
    experienceService.listComments.and.returnValue(list);

    confirmResult = true;
    dialog = {
      open: jasmine.createSpy('open').and.callFake(() => ({ afterClosed: () => of(confirmResult) })),
    };
    snackBar = {
      open: jasmine.createSpy('open').and.callFake(snackRef),
      openFromComponent: jasmine.createSpy('openFromComponent').and.callFake(snackRef),
    };
    feedback = jasmine.createSpyObj<FeedbackService>('FeedbackService', ['showError', 'showSuccess']);

    await TestBed.configureTestingModule({
      imports: [CommentsSectionComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: Auth, useValue: { currentUser: { uid: 'firebase-user-1' } } },
        { provide: AuthService, useValue: { user$: new BehaviorSubject(null) } },
        {
          provide: HomeService,
          useValue: {
            getMissions: () => of([]),
            getMe: () => of(null),
            getFrequency: () => of(null),
            invalidateHomeFeedCache: jasmine.createSpy(),
          },
        },
        { provide: CommentService, useValue: commentService },
        { provide: ExperienceService, useValue: experienceService },
        { provide: FeedbackService, useValue: feedback },
        // Root Material used by CelebrationService / MissionFeedbackService.
        { provide: MatSnackBar, useValue: snackBar },
        { provide: MatDialog, useValue: dialog },
      ],
    })
      .overrideComponent(CommentsSectionComponent, {
        add: {
          providers: [
            { provide: MatSnackBar, useValue: snackBar },
            { provide: MatDialog, useValue: dialog },
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(CommentsSectionComponent);
    fixture.componentInstance.wordpressPostId = target.wordpressPostId ?? null;
    fixture.componentInstance.experienceId = target.experienceId ?? null;
    fixture.componentInstance.currentUserId = 'user-db-1';
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  }

  function clickDelete(): void {
    root.querySelector<HTMLButtonElement>('button[aria-label="Excluir comentário"]')!.click();
    fixture.detectChanges();
  }

  it('article comment: confirm copy warns about the XP revert, then toasts the revocation', async () => {
    await setup({ wordpressPostId: 42 });
    const payload: DeleteCommentPayload = {
      id: 'c-own',
      missions: [],
      user: { id: 'user-db-1', xp: 0, coins: 0 },
      completedMissionsCount: 0,
      rewards: [{ source: 'COMMENT_XP:c-own', reason: 'revoked', coinsDelta: 0, xpDelta: -1 }],
    };
    commentService.delete.and.returnValue(of(payload));

    clickDelete();

    expect(dialog.open).toHaveBeenCalledOnceWith(
      ConfirmDialogComponent,
      jasmine.objectContaining({
        data: jasmine.objectContaining({ message: CONFIRM_COPY, confirmLabel: 'Excluir' }),
      })
    );
    expect(commentService.delete).toHaveBeenCalledOnceWith('c-own');
    expect(experienceService.deleteComment).not.toHaveBeenCalled();
    expect(fixture.componentInstance.comments().map((c) => c.id)).toEqual([]);
    expect(snackBar.open).toHaveBeenCalledOnceWith('−1 XP (comentário removido)', 'OK', REVOCATION_CONFIG);
  });

  it('experience comment: cascaded own replies are summed into one neutral toast', async () => {
    await setup({ experienceId: 'exp-1' });
    experienceService.deleteComment.and.returnValue(
      of({
        deleted: true,
        id: 'c-own',
        missions: [],
        rewards: [
          { source: 'EXPERIENCE_COMMENT_XP:c-own', reason: 'revoked', coinsDelta: 0, xpDelta: -1 },
          { source: 'EXPERIENCE_COMMENT_XP:c-reply', reason: 'revoked', coinsDelta: 0, xpDelta: -1 },
        ],
      })
    );

    clickDelete();

    expect(dialog.open.calls.mostRecent().args[1].data.message).toBe(CONFIRM_COPY);
    expect(experienceService.deleteComment).toHaveBeenCalledOnceWith('c-own');
    expect(commentService.delete).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledOnceWith('−2 XP (comentário removido)', 'OK', REVOCATION_CONFIG);
  });

  it('cancelling the confirmation deletes nothing and shows no toast', async () => {
    await setup({ wordpressPostId: 42 });
    confirmResult = false;

    clickDelete();

    expect(commentService.delete).not.toHaveBeenCalled();
    expect(fixture.componentInstance.comments().map((c) => c.id)).toEqual(['c-own']);
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('delete with nothing revoked (e.g. XP never granted) stays silent', async () => {
    await setup({ wordpressPostId: 42 });
    commentService.delete.and.returnValue(of({ id: 'c-own', missions: [], rewards: [] }));

    clickDelete();

    expect(fixture.componentInstance.comments()).toEqual([]);
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('API failure keeps the comment and reports the error, without a revocation toast', async () => {
    await setup({ wordpressPostId: 42 });
    commentService.delete.and.returnValue(throwError(() => ({ status: 500 })));

    clickDelete();

    expect(fixture.componentInstance.comments().map((c) => c.id)).toEqual(['c-own']);
    expect(feedback.showError).toHaveBeenCalledTimes(1);
    expect(snackBar.open).not.toHaveBeenCalled();
  });
});
