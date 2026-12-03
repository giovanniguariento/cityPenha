import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Category, Post } from '../../../../shared/interface/home.interface';
import { LoginRequiredDialogComponent } from '../../../../shared/components/login-required-dialog/login-required-dialog.component';
import { CelebrationService } from '../../../../shared/services/celebration.service';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { HomeService } from '../../services/home.service';
import { CardNoticiaComponent } from './card-noticia.component';

function post(overrides: Partial<Post> = {}): Post {
  return {
    id: 101,
    slug: 'noticia',
    title: 'Notícia',
    author: { name: 'A', avatarUrl: '' },
    tags: [],
    readingTime: 3,
    image: 'https://img/1.jpg',
    categories: [7],
    categoryName: '',
    categorySlug: 'geral',
    ...overrides,
  };
}

describe('CardNoticiaComponent', () => {
  let component: CardNoticiaComponent;
  let fixture: ComponentFixture<CardNoticiaComponent>;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let home: jasmine.SpyObj<
    Pick<HomeService, 'getDefaultSavedFolderId' | 'addPostToFolder' | 'removePostFromFolder'>
  >;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showError' | 'showSuccess' | 'showComingSoon'>>;
  let celebration: jasmine.SpyObj<Pick<CelebrationService, 'celebrateWrite'>>;
  let currentUser: { uid: string } | null;

  async function setup(user: { uid: string } | null, initial: Post = post()): Promise<void> {
    currentUser = user;
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    home = jasmine.createSpyObj('HomeService', [
      'getDefaultSavedFolderId',
      'addPostToFolder',
      'removePostFromFolder',
    ]);
    feedback = jasmine.createSpyObj('FeedbackService', [
      'showError',
      'showSuccess',
      'showComingSoon',
    ]);
    celebration = jasmine.createSpyObj('CelebrationService', ['celebrateWrite']);
    home.getDefaultSavedFolderId.and.returnValue(of('folder-saved'));

    await TestBed.configureTestingModule({
      imports: [CardNoticiaComponent],
      providers: [
        provideRouter([]),
        {
          provide: Auth,
          useValue: {
            get currentUser() {
              return currentUser;
            },
          },
        },
        { provide: MatDialog, useValue: dialog },
        { provide: HomeService, useValue: home },
        { provide: FeedbackService, useValue: feedback },
        { provide: CelebrationService, useValue: celebration },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CardNoticiaComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('post', initial);
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('resolves tagLabel from homeCategories when categoryName is empty', async () => {
    await setup(null);
    const cats: Category[] = [{ id: 7, name: 'Cultura', slug: 'cultura', posts: [] }];
    component.homeCategories = cats;
    expect(component.tagLabel).toBe('Cultura');
  });

  it('opens login dialog when guest saves', async () => {
    await setup(null);
    const event = new MouseEvent('click');
    component.onSaveArticle(event);
    expect(dialog.open).toHaveBeenCalledWith(
      LoginRequiredDialogComponent,
      jasmine.objectContaining({
        data: jasmine.objectContaining({
          action: 'save',
          pendingAction: { type: 'save', postId: 101 },
        }),
      })
    );
    expect(home.addPostToFolder).not.toHaveBeenCalled();
  });

  it('bookmarks optimistically and confirms with success + missions', async () => {
    await setup({ uid: 'u1' });
    home.addPostToFolder.and.returnValue(
      of({
        folderId: 'folder-saved',
        wordpressPostId: 101,
        missions: [
          {
            id: 'm1',
            title: 'Save',
            key: 'm1',
            description: null,
            target: 1,
            coinReward: 0,
            xpReward: 0,
            progress: 1,
            completed: true,
            completedAt: null,
          },
        ],
      })
    );

    component.onSaveArticle(new MouseEvent('click'));
    expect(component.bookmarked()).toBe(true);
    expect(home.addPostToFolder).toHaveBeenCalledWith('folder-saved', 101);
    expect(feedback.showSuccess).toHaveBeenCalledWith('Artigo salvo na sua biblioteca.');
    expect(celebration.celebrateWrite).toHaveBeenCalled();
    expect(component.post.savedFolderIds).toContain('folder-saved');
  });

  it('rolls back bookmark when default folder is missing', async () => {
    await setup({ uid: 'u1' });
    home.getDefaultSavedFolderId.and.returnValue(of(null));

    component.onSaveArticle(new MouseEvent('click'));
    expect(component.bookmarked()).toBe(false);
    expect(feedback.showError).toHaveBeenCalledWith(
      'Não foi possível encontrar a pasta de salvos.'
    );
    expect(home.addPostToFolder).not.toHaveBeenCalled();
  });

  it('rolls back bookmark and shows error when API fails', async () => {
    await setup({ uid: 'u1' });
    home.addPostToFolder.and.returnValue(throwError(() => ({ status: 500 })));

    component.onSaveArticle(new MouseEvent('click'));
    expect(component.bookmarked()).toBe(false);
    expect(feedback.showError).toHaveBeenCalled();
  });

  it('toggles menu open/closed', async () => {
    await setup(null);
    const event = new MouseEvent('click');
    component.toggleMenu(event);
    expect(component.menuOpen()).toBe(true);
    component.closeMenu();
    expect(component.menuOpen()).toBe(false);
  });

  describe('XP tag', () => {
    function xpText(): string {
      return (fixture.nativeElement.querySelector('[data-tour="feed-xp"]')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    it('shows "✓ Lido · XP ganho" (not +10 XP) for a viewed post', async () => {
      await setup({ uid: 'u1' }, post({ viewed: true }));
      expect(xpText()).toBe('✓ Lido · XP ganho');
      expect(xpText()).not.toContain('+10 XP');
    });

    it('shows the default +10 XP for an unread post', async () => {
      await setup({ uid: 'u1' }, post({ viewed: false }));
      expect(xpText()).toBe('+10 XP');
    });

    it('shows the post xpPerRead for an unread post', async () => {
      await setup({ uid: 'u1' }, post({ xpPerRead: 25 }));
      expect(xpText()).toBe('+25 XP');
    });

    it('shows "✓ Lido · XP ganho" for a viewed ad', async () => {
      await setup({ uid: 'u1' }, post({ viewed: true, type: 'anuncio' }));
      expect(xpText()).toBe('✓ Lido · XP ganho');
      expect(xpText()).not.toContain('+10 XP');
    });
  });
});
