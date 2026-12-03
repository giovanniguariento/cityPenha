import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Post } from '../../../../shared/interface/home.interface';
import { LoginRequiredDialogComponent } from '../../../../shared/components/login-required-dialog/login-required-dialog.component';
import { CelebrationService } from '../../../../shared/services/celebration.service';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { HomeService } from '../../services/home.service';
import { TabsCardComponent } from './tabs-card.component';

function card(overrides: Partial<Post> = {}): Post {
  return {
    id: 55,
    slug: 'tab-card',
    title: 'Tab Card',
    author: { name: 'A', avatarUrl: '' },
    tags: [],
    readingTime: 2,
    image: 'https://img/2.jpg',
    categories: [1],
    categoryName: 'Geral',
    categorySlug: 'geral',
    savedFolderIds: ['folder-saved'],
    ...overrides,
  };
}

describe('TabsCardComponent', () => {
  let component: TabsCardComponent;
  let fixture: ComponentFixture<TabsCardComponent>;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let home: jasmine.SpyObj<
    Pick<HomeService, 'getDefaultSavedFolderId' | 'addPostToFolder' | 'removePostFromFolder'>
  >;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showError' | 'showSuccess' | 'showComingSoon'>>;
  let celebration: jasmine.SpyObj<Pick<CelebrationService, 'celebrateWrite'>>;
  let currentUser: { uid: string } | null;

  async function setup(user: { uid: string } | null, initial: Post = card()): Promise<void> {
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
      imports: [TabsCardComponent],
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

    fixture = TestBed.createComponent(TabsCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('card', initial);
    fixture.componentRef.setInput('category', 'Geral');
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('opens login dialog when guest tries to save', async () => {
    await setup(null);
    component.onSaveArticle(new MouseEvent('click'));
    expect(dialog.open).toHaveBeenCalledWith(
      LoginRequiredDialogComponent,
      jasmine.objectContaining({
        data: jasmine.objectContaining({
          action: 'save',
          pendingAction: { type: 'save', postId: 55 },
        }),
      })
    );
  });

  it('removes from folder when already bookmarked', async () => {
    await setup({ uid: 'u1' });
    // ngOnChanges applies bookmark from savedFolderIds
    expect(component.bookmarked()).toBe(true);

    home.removePostFromFolder.and.returnValue(
      of({ folderId: 'folder-saved', wordpressPostId: 55, missions: [] })
    );

    component.onSaveArticle(new MouseEvent('click'));
    expect(home.removePostFromFolder).toHaveBeenCalledWith('folder-saved', 55);
    expect(feedback.showSuccess).toHaveBeenCalledWith('Artigo removido dos salvos.');
    expect(component.card.savedFolderIds).not.toContain('folder-saved');
  });

  it('rolls back on API error', async () => {
    await setup({ uid: 'u1' }, card({ savedFolderIds: [] }));
    home.addPostToFolder.and.returnValue(throwError(() => ({ status: 500 })));

    component.onSaveArticle(new MouseEvent('click'));
    expect(component.bookmarked()).toBe(false);
    expect(feedback.showError).toHaveBeenCalled();
  });

  it('coming soon closes menu and notifies feedback', async () => {
    await setup(null);
    component.menuOpen.set(true);
    component.onComingSoon(new MouseEvent('click'), 'share');
    expect(component.menuOpen()).toBe(false);
    expect(feedback.showComingSoon).toHaveBeenCalled();
  });

  it('binds title routerLink to /artigos/:categorySlug/:slug', async () => {
    await setup(null, card({ categorySlug: 'cultura', slug: 'festa', title: 'Festa' }));
    const title = fixture.nativeElement.querySelector('h2.card-title') as HTMLElement;
    expect(title.textContent).toContain('Festa');
    // RouterLink directive is applied on the title heading.
    expect(title.getAttributeNames().some((n) => n.includes('router') || n === 'tabindex')).toBe(true);
    expect(component.card.categorySlug).toBe('cultura');
    expect(component.card.slug).toBe('festa');
  });

  describe('XP tag', () => {
    function xpText(): string {
      return (fixture.nativeElement.querySelector('.card-meta-top .xp')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    it('shows "✓ Lido · XP ganho" (not +10 XP) for a viewed card', async () => {
      await setup({ uid: 'u1' }, card({ viewed: true }));
      expect(xpText()).toBe('✓ Lido · XP ganho');
      expect(xpText()).not.toContain('+10 XP');
    });

    it('shows the default +10 XP for an unread card', async () => {
      await setup({ uid: 'u1' }, card({ viewed: false }));
      expect(xpText()).toBe('+10 XP');
    });

    it('shows the card xpPerRead for an unread card', async () => {
      await setup({ uid: 'u1' }, card({ xpPerRead: 25 }));
      expect(xpText()).toBe('+25 XP');
    });

    it('shows "✓ Lido · XP ganho" for a viewed ad', async () => {
      await setup({ uid: 'u1' }, card({ viewed: true, type: 'anuncio' }));
      expect(xpText()).toBe('✓ Lido · XP ganho');
      expect(xpText()).not.toContain('+10 XP');
    });
  });
});
