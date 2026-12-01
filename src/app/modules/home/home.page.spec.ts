import { Component, CUSTOM_ELEMENTS_SCHEMA, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Category, Post } from '../../shared/interface/home.interface';
import { HomeSkeletonComponent } from '../../shared/components/home-skeleton/home-skeleton.component';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { StateViewComponent } from '../../shared/components/state-view/state-view.component';
import { AdsenseLoaderService } from '../../shared/services/adsense-loader.service';
import { OnboardingService } from '../../shared/services/onboarding.service';
import { SeoService } from '../../shared/services/seo.service';
import { HomeService } from './services/home.service';
import { HomePage } from './home.page';

@Component({ selector: 'app-header', standalone: true, template: '' })
class HeaderStub {}
@Component({ selector: 'app-nav', standalone: true, template: '' })
class NavStub {}
@Component({ selector: 'app-card-exp', standalone: true, template: '' })
class CardExpStub {}
@Component({
  selector: 'app-card-noticia',
  standalone: true,
  template: '',
  inputs: ['post', 'homeCategories'],
})
class CardNoticiaStub {}
@Component({
  selector: 'app-tabs',
  standalone: true,
  template: '',
  inputs: ['tabs'],
})
class TabsStub {}

function post(overrides: Partial<Post> = {}): Post {
  return {
    id: 1,
    slug: 'hello',
    title: 'Hello',
    author: { name: 'A', avatarUrl: '' },
    tags: [],
    readingTime: 3,
    image: 'https://img/1.jpg',
    categories: [1],
    categoryName: 'Geral',
    categorySlug: 'geral',
    ...overrides,
  };
}

describe('HomePage', () => {
  let home: jasmine.SpyObj<Pick<HomeService, 'getResourcesHome'>>;
  let seo: jasmine.SpyObj<Pick<SeoService, 'setPage' | 'setHomeStructuredData'>>;
  let onboarding: jasmine.SpyObj<Pick<OnboardingService, 'hasCompleted' | 'start'>>;
  let adsense: jasmine.SpyObj<Pick<AdsenseLoaderService, 'enable'>>;

  async function configure(opts: {
    categories?: Category[];
    carousel?: Post[];
    error?: boolean;
    onboardingCompleted?: boolean;
  }): Promise<{ component: HomePage; fixture: ComponentFixture<HomePage> }> {
    TestBed.resetTestingModule();
    home = jasmine.createSpyObj('HomeService', ['getResourcesHome']);
    seo = jasmine.createSpyObj('SeoService', ['setPage', 'setHomeStructuredData']);
    onboarding = jasmine.createSpyObj('OnboardingService', ['hasCompleted', 'start']);
    adsense = jasmine.createSpyObj('AdsenseLoaderService', ['enable']);
    onboarding.hasCompleted.and.returnValue(opts.onboardingCompleted ?? true);

    if (opts.error) {
      home.getResourcesHome.and.returnValue(throwError(() => ({ status: 500 })));
    } else {
      home.getResourcesHome.and.returnValue(
        of({
          categories: opts.categories ?? [],
          carousel: opts.carousel ?? [],
        })
      );
    }

    await TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [
        provideRouter([]),
        { provide: HomeService, useValue: home },
        { provide: SeoService, useValue: seo },
        { provide: OnboardingService, useValue: onboarding },
        { provide: AdsenseLoaderService, useValue: adsense },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    })
      .overrideComponent(HomePage, {
        set: {
          imports: [
            HeaderStub,
            NavStub,
            CardExpStub,
            CardNoticiaStub,
            TabsStub,
            HomeSkeletonComponent,
            StateViewComponent,
            LegalFooterComponent,
          ],
          schemas: [CUSTOM_ELEMENTS_SCHEMA],
        },
      })
      .compileComponents();

    const fixture = TestBed.createComponent(HomePage);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    return { component, fixture };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('sets SEO and loads feed on construct', async () => {
    const { component } = await configure({
      carousel: [post()],
      categories: [{ id: 1, name: 'Geral', slug: 'geral', posts: [] }],
    });
    expect(seo.setPage).toHaveBeenCalled();
    expect(seo.setHomeStructuredData).toHaveBeenCalled();
    expect(home.getResourcesHome).toHaveBeenCalled();
    expect(component.loading()).toBe(false);
    expect(component.posts().length).toBe(1);
  });

  it('shows error state and reload retries the API', async () => {
    const { component, fixture } = await configure({ error: true });
    expect(component.error()).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Não foi possível carregar');

    home.getResourcesHome.and.returnValue(of({ categories: [], carousel: [] }));
    component.reload();
    fixture.detectChanges();
    expect(home.getResourcesHome).toHaveBeenCalledTimes(2);
    expect(component.error()).toBeNull();
  });

  it('shows empty copy and does not enable ads when feed has no content', async () => {
    const { component, fixture } = await configure({
      carousel: [],
      categories: [{ id: 1, name: 'Geral', slug: 'geral', posts: [] }],
    });
    expect(component.hasFeedContent()).toBe(false);
    expect(adsense.enable).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      'Nenhuma matéria disponível no momento.'
    );
  });

  it('enables adsense when feed has content', async () => {
    const { component } = await configure({ carousel: [post()] });
    expect(component.hasFeedContent()).toBe(true);
    expect(adsense.enable).toHaveBeenCalledTimes(1);
  });

  it('starts onboarding with first article context when not completed', async () => {
    await configure({
      carousel: [post({ slug: 'hello', categorySlug: 'geral' })],
      onboardingCompleted: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onboarding.start).toHaveBeenCalledWith({
      firstPost: { slug: 'hello', categorySlug: 'geral' },
    });
  });
});
