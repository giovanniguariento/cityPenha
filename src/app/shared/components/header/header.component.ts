import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Auth } from '@angular/fire/auth';
import { EMPTY, from, switchMap } from 'rxjs';
import { LoginRequiredDialogComponent } from '../login-required-dialog/login-required-dialog.component';
import { APP_ASSETS } from '../../constants/app-assets';
import { FeedbackService } from '../../services/feedback.service';
import { GamificationStateService } from '../../services/gamification-state.service';
import { HomeService } from '../../../modules/home/services/home.service';

@Component({
  selector: 'app-header',
  imports: [RouterLink],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(Auth);
  private readonly feedback = inject(FeedbackService);
  private readonly homeService = inject(HomeService);
  private readonly destroyRef = inject(DestroyRef);
  readonly gamification = inject(GamificationStateService);

  readonly logoUrl = APP_ASSETS.logo;
  readonly canCreate = signal(false);
  readonly isAuthenticated = signal(false);

  ngOnInit(): void {
    from(this.auth.authStateReady())
      .pipe(
        switchMap(() => {
          const loggedIn = !!this.auth.currentUser;
          this.isAuthenticated.set(loggedIn);
          if (!loggedIn) {
            this.canCreate.set(false);
            return EMPTY;
          }
          return this.homeService.getMe();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (me) => {
          this.canCreate.set(
            me.user.canCreatePosts === true ||
              me.user.canCreateExperiences === true ||
              me.user.canCreateQrCodes === true
          );
          // Silent hydrate if GamificationStateService hasn't finished yet.
          if (!this.gamification.initialized()) {
            this.gamification.hydrateFromMe(me);
          }
        },
        error: () => this.canCreate.set(false),
      });
  }

  onCreateClick(): void {
    void this.router.navigate(['/criar-postagem']);
  }

  onFrequenciaClick(): void {
    const firebaseUser = this.auth.currentUser;
    if (firebaseUser) {
      this.router.navigate(['/frequencia']);
    } else {
      this.dialog.open(LoginRequiredDialogComponent, {
        data: {
          action: 'frequency',
          noRedirect: true,
        },
      });
    }
  }

  onNotificationsClick(): void {
    this.feedback.showComingSoon('Notificações');
  }
}
