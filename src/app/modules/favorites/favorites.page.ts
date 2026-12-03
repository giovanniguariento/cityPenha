import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { take } from 'rxjs';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { Router, RouterLink } from '@angular/router';
import { CategoryCard, UserFolder } from '../../shared/interface/home.interface';
import { HomeService } from '../home/services/home.service';
import { AuthService } from '../../shared/services/auth.service';
import { SeoService } from '../../shared/services/seo.service';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SITE_URL } from '../../shared/constants/site-url';

const FOLDER_CARD_PLACEHOLDER_IMAGE =
  'https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=500&auto=format&fit=crop';

function folderToCategoryCard(folder: UserFolder): CategoryCard {
  return {
    id: folder.id,
    title: folder.name,
    count: folder.itemCount ?? 0,
    image: folder.coverImageUrl ?? FOLDER_CARD_PLACEHOLDER_IMAGE,
  };
}

@Component({
  selector: 'app-favorites',
  standalone: true,
  imports: [NavComponent, LegalFooterComponent, RouterLink],
  templateUrl: './favorites.page.html',
  styleUrl: './favorites.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FavoritesPage implements OnInit {
  private readonly homeService = inject(HomeService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seo = inject(SeoService);
  private readonly router = inject(Router);
  private readonly authIntent = inject(AuthIntentService);
  private readonly feedback = inject(FeedbackService);

  readonly categories = signal<CategoryCard[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  /** Anonymous visitors see a value screen instead of a silent redirect. */
  readonly isGuest = signal(false);

  constructor() {
    this.seo.setNoIndexPage({
      title: 'Biblioteca',
      description: 'Suas pastas e notícias salvas no CityPenha.',
      url: `${SITE_URL}/favorites`,
    });
  }

  ngOnInit(): void {
    // Não usar auth.currentUser aqui: no carregamento direto da rota o Firebase ainda pode
    // não ter restaurado a sessão (SSR/hydration). user$ emite após o estado inicial.
    this.authService.user$
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((firebaseUser) => {
        if (!firebaseUser) {
          this.isGuest.set(true);
          this.loading.set(false);
          this.error.set(null);
          return;
        }
        this.isGuest.set(false);
        this.homeService
          .getUserFolders()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (folders) => {
              if (Array.isArray(folders)) {
                this.categories.set(folders.map(folderToCategoryCard));
              } else {
                this.categories.set([]);
              }
              this.loading.set(false);
            },
            error: () => {
              this.loading.set(false);
              this.error.set('Não foi possível carregar suas pastas.');
            },
          });
      });
  }

  goToLogin(): void {
    const returnUrl = this.authIntent.sanitizeReturnUrl('/favorites');
    void this.router.navigate(['/login'], {
      queryParams: this.authIntent.returnUrlQueryParams(returnUrl),
    });
  }

  onSearchComingSoon(): void {
    this.feedback.showComingSoon('Pesquisar salvos');
  }

  onAddFolderComingSoon(): void {
    this.feedback.showComingSoon('Nova pasta');
  }
}
