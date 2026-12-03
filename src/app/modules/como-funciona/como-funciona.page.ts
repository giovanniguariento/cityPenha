import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { SITE_URL } from '../../shared/constants/site-url';
import { SeoService } from '../../shared/services/seo.service';
import { HomeService } from '../home/services/home.service';

/** Safe defaults when GET /gamification/rules fails or returns invalid numbers. */
export const FALLBACK_XP_PER_READ = 10;
export const FALLBACK_XP_PER_COMMENT = 1;

function positiveIntOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : fallback;
}

/** Public explainer for XP, Moedas, missões, sequência and QR check-in (P1-10). */
@Component({
  selector: 'app-como-funciona',
  standalone: true,
  imports: [RouterLink, LegalFooterComponent],
  templateUrl: './como-funciona.page.html',
  styleUrl: './como-funciona.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComoFuncionaPage implements OnInit {
  private readonly homeService = inject(HomeService);
  private readonly seoService = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly xpPerRead = signal(FALLBACK_XP_PER_READ);
  readonly xpPerComment = signal(FALLBACK_XP_PER_COMMENT);

  ngOnInit(): void {
    this.seoService.setPage({
      title: 'Como funciona',
      description:
        'Entenda como ganhar XP e Moedas, completar missões, manter sua sequência e fazer check-in com QR code no CityPenha.',
      url: `${SITE_URL}/como-funciona`,
      type: 'website',
    });

    this.homeService
      .getGamificationRules()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rules) => {
          this.xpPerRead.set(positiveIntOr(rules?.xpPerRead, FALLBACK_XP_PER_READ));
          this.xpPerComment.set(positiveIntOr(rules?.xpPerComment, FALLBACK_XP_PER_COMMENT));
        },
        error: () => {
          this.xpPerRead.set(FALLBACK_XP_PER_READ);
          this.xpPerComment.set(FALLBACK_XP_PER_COMMENT);
        },
      });
  }
}
