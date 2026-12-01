import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Category, Post } from '../../../../shared/interface/home.interface';
import { TabsCardComponent } from '../tabs-card/tabs-card.component';
import { TabsComponent } from './tabs.component';

@Component({
  selector: 'app-tabs-card',
  standalone: true,
  template: '<div class="tabs-card-stub" [attr.data-title]="card?.title" [attr.data-category]="category"></div>',
  inputs: ['card', 'category'],
})
class TabsCardStub {
  card?: Post;
  category?: string;
}

function post(overrides: Partial<Post> = {}): Post {
  return {
    id: 1,
    slug: 'p1',
    title: 'Post 1',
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

describe('TabsComponent', () => {
  let component: TabsComponent;
  let fixture: ComponentFixture<TabsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TabsComponent, NoopAnimationsModule],
    })
      .overrideComponent(TabsComponent, {
        remove: { imports: [TabsCardComponent] },
        add: { imports: [TabsCardStub] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(TabsComponent);
    component = fixture.componentInstance;
  });

  it('renders only tabs that have posts and labels them by name', () => {
    const tabs: Category[] = [
      { id: 1, name: 'Cultura', slug: 'cultura', posts: [post({ id: 1, title: 'A' })] },
      { id: 2, name: 'Esporte', slug: 'esporte', posts: [] },
      {
        id: 3,
        name: 'Política',
        slug: 'politica',
        posts: [post({ id: 2, title: 'B' }), post({ id: 3, title: 'C' })],
      },
    ];
    fixture.componentRef.setInput('tabs', tabs);
    fixture.detectChanges();

    const labels = Array.from(
      fixture.nativeElement.querySelectorAll('.mat-mdc-tab .mdc-tab__text-label')
    ).map((el) => (el as HTMLElement).textContent?.trim());

    expect(labels).toEqual(jasmine.arrayContaining(['Cultura', 'Política']));
    expect(labels).not.toContain('Esporte');
  });

  it('passes cards to app-tabs-card with category name', () => {
    fixture.componentRef.setInput('tabs', [
      {
        id: 1,
        name: 'Cultura',
        slug: 'cultura',
        posts: [post({ id: 10, title: 'Show' }), post({ id: 11, title: 'Feira' })],
      },
    ]);
    fixture.detectChanges();

    const stubs = fixture.nativeElement.querySelectorAll('.tabs-card-stub');
    expect(stubs.length).toBe(2);
    expect(stubs[0].getAttribute('data-title')).toBe('Show');
    expect(stubs[0].getAttribute('data-category')).toBe('Cultura');
  });

  it('trackByTabId / trackByCardId return stable ids', () => {
    const tab = { id: 9, name: 'X', slug: 'x', posts: [] as Post[] };
    const card = post({ id: 77, slug: 's' });
    expect(component.trackByTabId(0, tab)).toBe(9);
    expect(component.trackByCardId(0, card)).toBe(77);
    expect(component.trackByCardId(0, { ...card, id: 0 as unknown as number, slug: 'only-slug' })).toBe(
      'only-slug'
    );
  });
});
