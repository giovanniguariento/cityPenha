import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntil } from 'rxjs';
import { DiscoveryTopic, Post } from '../../../../shared/interface/home.interface';
import { HomeService } from '../../../home/services/home.service';
import { TabsCardComponent } from '../../../home/components/tabs-card/tabs-card.component';
import { NavComponent } from '../../../../shared/components/nav/nav.component';
import { LegalFooterComponent } from '../../../../shared/components/legal-footer/legal-footer.component';
import { Destroyable } from '../../../../shared/utils/destroyable';
import { apiErrorMessage } from '../../../../shared/utils/api-error-message';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { SeoService } from '../../../../shared/services/seo.service';
import { AdsenseLoaderService } from '../../../../shared/services/adsense-loader.service';
import { SITE_URL } from '../../../../shared/constants/site-url';
import { plainTextFromHtml } from '../../../../shared/utils/decode-html-entities';

const PER_PAGE = 20;
const PLACEHOLDER_IMAGES = ['assets/topicos.jpg', 'assets/escolha-editores.jpg', 'assets/noticias-mundo.jpg'];

@Component({
  selector: 'app-discovery-topic-detail',
  imports: [RouterLink, TabsCardComponent, NavComponent, LegalFooterComponent],
  templateUrl: './detail.page.html',
  styleUrl: './detail.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiscoveryTopicDetailPage extends Destroyable {
  private readonly route = inject(ActivatedRoute);
  private readonly homeService = inject(HomeService);
  private readonly feedback = inject(FeedbackService);
  private readonly seoService = inject(SeoService);
  private readonly adsense = inject(AdsenseLoaderService);

  readonly posts = signal<Post[]>([]);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly error = signal<string | null>(null);
  readonly hasMore = signal(false);
  readonly topicTitle = signal('Tópico');
  readonly topicCount = signal<number | null>(null);
  readonly topicImage = signal<string | null>(null);

  private slug = '';
  private page = 1;

  constructor() {
    super();
    const st =
      typeof history !== 'undefined'
        ? (history.state as { topicName?: string; newsCount?: number; topicImage?: string } | undefined)
        : undefined;
    if (st?.topicName) {
      this.topicTitle.set(st.topicName);
    }
    if (typeof st?.newsCount === 'number') {
      this.topicCount.set(st.newsCount);
    }
    if (st?.topicImage) {
      this.topicImage.set(st.topicImage);
    }
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      const slug = params.get('slug') ?? '';
      if (!slug) {
        this.loading.set(false);
        this.error.set('Tópico inválido.');
        return;
      }
      this.slug = slug;
      this.loadFirstPage();
    });
  }

  retry(): void {
    this.loadFirstPage();
  }

  follow(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.feedback.showComingSoon('Seguir tópico');
  }

  private resolveTopicImage(topic: DiscoveryTopic): string {
    const url = topic.latestPostImageUrl?.trim();
    if (url) {
      return url;
    }
    const existing = this.topicImage();
    if (existing) {
      return existing;
    }
    const index = Math.abs(topic.id) % PLACEHOLDER_IMAGES.length;
    return PLACEHOLDER_IMAGES[index];
  }

  loadMore(): void {
    if (this.loadingMore() || !this.hasMore()) {
      return;
    }
    this.loadingMore.set(true);
    const nextPage = this.page + 1;
    this.homeService
      .getTopicPosts(this.slug, nextPage, PER_PAGE)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          this.page = data.page;
          this.posts.update((current) => [...current, ...data.posts]);
          this.hasMore.set(data.hasMore);
          this.loadingMore.set(false);
        },
        error: (err: unknown) => {
          this.loadingMore.set(false);
          this.error.set(apiErrorMessage(err, 'Não foi possível carregar mais artigos.'));
        },
      });
  }

  trackByPostId(_index: number, post: Post): number | string {
    return post.id || post.slug;
  }

  private loadFirstPage(): void {
    this.page = 1;
    this.loading.set(true);
    this.error.set(null);
    this.homeService
      .getTopicPosts(this.slug, 1, PER_PAGE)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          this.page = data.page;
          this.posts.set(data.posts);
          this.hasMore.set(data.hasMore);
          if (data.topic) {
            if (data.topic.name) {
              this.topicTitle.set(data.topic.name);
            }
            this.topicCount.set(data.topic.newsCount);
            this.topicImage.set(this.resolveTopicImage(data.topic));
          }
          this.loading.set(false);
          this.error.set(null);
          this.applyTopicSeo();
          if (data.posts.length > 0) {
            this.adsense.enable();
          }
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.posts.set([]);
          this.hasMore.set(false);
          this.error.set(apiErrorMessage(err, 'Não foi possível carregar os artigos.'));
          this.seoService.setNoIndexPage({
            title: 'Tópico não encontrado',
            description: 'O tópico solicitado não existe ou não possui artigos.',
            url: `${SITE_URL}/discovery/topics`,
          });
        },
      });
  }

  private applyTopicSeo(): void {
    const title = this.topicTitle();
    const count = this.topicCount();
    const description =
      count != null
        ? `Explore ${count} artigos sobre ${plainTextFromHtml(title)} no CityPenha Digital.`
        : `Artigos sobre ${plainTextFromHtml(title)} no CityPenha Digital.`;
    this.seoService.setPage({
      title,
      description,
      url: `${SITE_URL}/discovery/topics/${this.slug}`,
      image: this.topicImage() ?? undefined,
      type: 'website',
    });
  }
}
