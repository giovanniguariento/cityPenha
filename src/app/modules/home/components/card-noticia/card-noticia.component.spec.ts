import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Category, Post } from '../../../../shared/interface/home.interface';
import { LoginRequiredDialogComponent } from '../../../../shared/components/login-required-dialog/login-required-dialog.component';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { MissionFeedbackService } from '../../../../shared/services/mission-feedback.service';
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
  let missionFeedback: jasmine.SpyObj<Pick<MissionFeedbackService, 'handleMissionsUpdate'>>;
  let currentUser: { uid: string } | null;

  async function setup(user: { uid: string } | null): Promise<void> {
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
    missionFeedback = jasmine.createSpyObj('MissionFeedbackService', ['handleMissionsUpdate']);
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
        { provide: MissionFeedbackService, useValue: missionFeedback },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CardNoticiaComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('post', post());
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
        data: jasmine.objectContaining({ postId: 101, actionLabel: 'salvar esta notícia' }),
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
    expect(missionFeedback.handleMissionsUpdate).toHaveBeenCalled();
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
});
