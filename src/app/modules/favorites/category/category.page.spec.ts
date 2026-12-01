import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { FolderPostItem } from '../../../shared/interface/home.interface';
import { NavComponent } from '../../../shared/components/nav/nav.component';
import { TabsCardComponent } from '../../home/components/tabs-card/tabs-card.component';
import { HomeService } from '../../home/services/home.service';
import { CategoryPage } from './category.page';

@Component({ selector: 'app-nav', standalone: true, template: '' })
class NavStub {}

@Component({
  selector: 'app-tabs-card',
  standalone: true,
  template: '<div class="tabs-card-stub">{{ card?.title }}</div>',
  inputs: ['card', 'category'],
})
class TabsCardStub {
  card?: { title?: string };
  category?: string;
}

describe('CategoryPage', () => {
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let home: jasmine.SpyObj<Pick<HomeService, 'getFolderPosts'>>;
  let currentUser: { uid: string } | null;

  async function setup(opts: {
    folderId: string | null;
    user: { uid: string } | null;
    posts?: FolderPostItem[] | null;
    fail?: boolean;
    folderName?: string;
  }): Promise<{ component: CategoryPage; fixture: ComponentFixture<CategoryPage> }> {
    currentUser = opts.user;
    paramMap$ = new BehaviorSubject(
      convertToParamMap(opts.folderId ? { folderId: opts.folderId } : {})
    );
    home = jasmine.createSpyObj('HomeService', ['getFolderPosts']);
    if (opts.fail) {
      home.getFolderPosts.and.returnValue(throwError(() => ({ status: 500 })));
    } else {
      home.getFolderPosts.and.returnValue(
        of({ folderId: opts.folderId ?? 'folder-1', posts: opts.posts ?? [] })
      );
    }

    if (opts.folderName) {
      history.replaceState({ folderName: opts.folderName }, '');
    } else {
      history.replaceState({}, '');
    }

    await TestBed.configureTestingModule({
      imports: [CategoryPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        {
          provide: Auth,
          useValue: {
            get currentUser() {
              return currentUser;
            },
          },
        },
        { provide: HomeService, useValue: home },
      ],
    })
      .overrideComponent(CategoryPage, {
        remove: { imports: [NavComponent, TabsCardComponent] },
        add: { imports: [NavStub, TabsCardStub] },
      })
      .compileComponents();

    const fixture = TestBed.createComponent(CategoryPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    return { component, fixture };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    history.replaceState({}, '');
  });

  it('asks guest to log in and does not load posts', async () => {
    const { component, fixture } = await setup({ folderId: 'folder-1', user: null });
    expect(home.getFolderPosts).not.toHaveBeenCalled();
    expect(component.error()).toBe('Faça login para ver esta pasta.');
    expect(fixture.nativeElement.textContent).toContain('Faça login para ver esta pasta.');
  });

  it('shows invalid folder error when folderId is missing', async () => {
    const { component } = await setup({ folderId: null, user: { uid: 'u1' } });
    expect(home.getFolderPosts).not.toHaveBeenCalled();
    expect(component.error()).toBe('Pasta inválida.');
  });

  it('uses history.state.folderName as folder title', async () => {
    const { component, fixture } = await setup({
      folderId: 'folder-1',
      user: { uid: 'u1' },
      folderName: 'Salvos',
      posts: [],
    });
    expect(component.folderTitle()).toBe('Salvos');
    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Salvos');
  });

  it('maps WP rendered titles (stripping HTML) onto cards', async () => {
    const item: FolderPostItem = {
      wordpressPostId: 42,
      image: '',
      categories: [{ id: 1, name: 'Cultura' }],
      post: {
        id: 42,
        slug: 'festa',
        title: { rendered: '<b>Festa &amp; Arte</b>' },
        categories: [1],
      },
    };
    const { component, fixture } = await setup({
      folderId: 'folder-1',
      user: { uid: 'u1' },
      posts: [item],
    });

    expect(home.getFolderPosts).toHaveBeenCalledWith('folder-1');
    expect(component.posts()[0].title).toBe('Festa & Arte');
    expect(fixture.nativeElement.textContent).toContain('Festa & Arte');
  });

  it('shows load error when getFolderPosts fails', async () => {
    const { component, fixture } = await setup({
      folderId: 'folder-1',
      user: { uid: 'u1' },
      fail: true,
    });
    expect(component.error()).toBe('Não foi possível carregar os artigos.');
    expect(fixture.nativeElement.textContent).toContain('Não foi possível carregar os artigos.');
  });
});
