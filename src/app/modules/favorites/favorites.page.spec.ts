import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { UserFolder } from '../../shared/interface/home.interface';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { AuthService } from '../../shared/services/auth.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { HomeService } from '../home/services/home.service';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { FavoritesPage } from './favorites.page';

@Component({ selector: 'app-nav', standalone: true, template: '' })
class NavStub {}

function folder(overrides: Partial<UserFolder> = {}): UserFolder {
  return {
    id: 'f1',
    userId: 'u1',
    name: 'Salvos',
    internalKey: 'default_saved',
    createdAt: '2026-01-01T00:00:00.000Z',
    coverImageUrl: 'https://img/1.jpg',
    lastWordpressPostId: null,
    itemCount: 1,
    ...overrides,
  };
}

describe('FavoritesPage', () => {
  let component: FavoritesPage;
  let fixture: ComponentFixture<FavoritesPage>;
  let home: jasmine.SpyObj<Pick<HomeService, 'getUserFolders'>>;

  async function configure(opts: {
    user: { uid: string } | null;
    folders?: UserFolder[] | 'error';
  }): Promise<void> {
    TestBed.resetTestingModule();
    home = jasmine.createSpyObj('HomeService', ['getUserFolders']);
    if (opts.folders === 'error') {
      home.getUserFolders.and.returnValue(throwError(() => ({ status: 500 })));
    } else {
      home.getUserFolders.and.returnValue(of(opts.folders ?? []));
    }

    await TestBed.configureTestingModule({
      imports: [FavoritesPage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of(opts.user) } },
        { provide: HomeService, useValue: home },
        AuthIntentService,
        {
          provide: FeedbackService,
          useValue: jasmine.createSpyObj('FeedbackService', ['showComingSoon', 'showSuccess', 'showError']),
        },
        { provide: SeoService, useValue: { setNoIndexPage: jasmine.createSpy('setNoIndexPage') } },
      ],
    })
      .overrideComponent(FavoritesPage, {
        remove: { imports: [NavComponent] },
        add: { imports: [NavStub] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(FavoritesPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('shows anonymous value screen with login CTA preserving returnUrl /favorites', async () => {
    await configure({ user: null });
    expect(home.getUserFolders).not.toHaveBeenCalled();
    expect(component.isGuest()).toBe(true);
    expect(component.loading()).toBe(false);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Salve matérias para ler depois e organize suas pastas');
    expect(text).toContain('Entrar para ver seus salvos');

    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    component.goToLogin();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/favorites' },
    });
  });

  it('maps folders to cards with singular/plural article labels', async () => {
    await configure({
      user: { uid: 'u1' },
      folders: [
        folder({ id: 'f1', name: 'Salvos', itemCount: 1, coverImageUrl: 'https://img/1.jpg' }),
        folder({
          id: 'f2',
          name: 'Curtidas',
          itemCount: 3,
          coverImageUrl: null,
          internalKey: 'likes',
        }),
      ],
    });

    expect(component.categories().length).toBe(2);
    expect(component.categories()[0]).toEqual(
      jasmine.objectContaining({ id: 'f1', title: 'Salvos', count: 1, image: 'https://img/1.jpg' })
    );
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Salvos');
    expect(text).toContain('1 Artigo');
    expect(text).toContain('3 Artigos');
  });

  it('shows empty state when user has no folders', async () => {
    await configure({ user: { uid: 'u1' }, folders: [] });
    expect(component.categories()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain(
      'Você ainda não tem pastas. Salve matérias para vê-las aqui.'
    );
  });

  it('shows error message when folders API fails', async () => {
    await configure({ user: { uid: 'u1' }, folders: 'error' });
    expect(component.error()).toBe('Não foi possível carregar suas pastas.');
    expect(fixture.nativeElement.textContent).toContain('Não foi possível carregar suas pastas.');
  });
});
