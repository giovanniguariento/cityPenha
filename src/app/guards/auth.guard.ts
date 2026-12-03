import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { from, map, switchMap, take } from 'rxjs';
import { AuthIntentService } from '../shared/services/auth-intent.service';
import { AuthService } from '../shared/services/auth.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(Auth);
  const authService = inject(AuthService);
  const authIntent = inject(AuthIntentService);
  const router = inject(Router);

  return from(auth.authStateReady()).pipe(
    switchMap(() => authService.user$.pipe(take(1))),
    map((user) => {
      if (user) {
        return true;
      }
      const returnUrl = authIntent.sanitizeReturnUrl(state.url);
      void router.navigate(['/login'], {
        queryParams: authIntent.returnUrlQueryParams(returnUrl),
      });
      return false;
    })
  );
};
