import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../shared/services/auth.service';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { HomeService } from '../home/services/home.service';
import { PublicUser } from '../../shared/interface/home.interface';
import { FeedbackService } from '../../shared/services/feedback.service';
import { apiErrorMessage } from '../../shared/utils/api-error-message';
import { first } from 'rxjs/operators';
import { APP_ASSETS } from '../../shared/constants/app-assets';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { SITE_URL } from '../../shared/constants/site-url';

type LoginProvider = 'google';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [CommonModule, MatProgressSpinnerModule, RouterLink, LegalFooterComponent],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoginPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);
  private readonly authIntent = inject(AuthIntentService);
  private readonly homeService = inject(HomeService);
  private readonly feedback = inject(FeedbackService);
  private readonly seo = inject(SeoService);

  readonly submittingProvider = signal<LoginProvider | null>(null);
  readonly submitting = computed(() => this.submittingProvider() !== null);
  readonly logoUrl = APP_ASSETS.logo;
  readonly returnUrlQueryParams = this.authIntent.returnUrlQueryParams(
    this.route.snapshot.queryParamMap.get('returnUrl')
  );

  constructor() {
    this.seo.setNoIndexPage({
      title: 'Entrar',
      description: 'Faça login no CityPenha.',
      url: `${SITE_URL}/login`,
    });
  }

  isSubmitting(provider: LoginProvider): boolean {
    return this.submittingProvider() === provider;
  }

  onSkip(): void {
    void this.router.navigateByUrl(this.resolvedReturnUrl());
  }

  onLogin(provider: string): void {
    if (provider === 'email') {
      void this.router.navigate(['/login/email'], {
        queryParams: this.returnUrlQueryParams,
      });
      return;
    }

    if (provider === 'facebook' || provider === 'apple') {
      this.feedback.showComingSoon(
        provider === 'apple' ? 'Login com Apple' : 'Login com Facebook'
      );
    }
  }

  async googleLogin(): Promise<void> {
    if (this.submitting()) {
      return;
    }
    this.submittingProvider.set('google');
    try {
      const authentication = await this.authService.loginWithGoogle();
      this.homeService
        .signup(authentication)
        .pipe(first())
        .subscribe({
          next: (res: PublicUser) => {
            this.submittingProvider.set(null);
            if (res?.id) {
              try {
                localStorage.setItem('userId', res.id);
              } catch {
                // ignore storage errors
              }
            }
            void this.router.navigateByUrl(this.resolvedReturnUrl());
          },
          error: (err: unknown) => {
            this.submittingProvider.set(null);
            this.feedback.showError(
              apiErrorMessage(err, 'Não foi possível completar o cadastro. Tente novamente.')
            );
          },
        });
    } catch {
      this.submittingProvider.set(null);
      this.feedback.showError('Não foi possível entrar com o Google.');
    }
  }

  logout(): Promise<void> {
    return this.authService.logout();
  }

  private resolvedReturnUrl(): string {
    return this.authIntent.sanitizeReturnUrl(
      this.route.snapshot.queryParamMap.get('returnUrl')
    );
  }
}
