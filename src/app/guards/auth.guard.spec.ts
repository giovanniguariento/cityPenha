import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { BehaviorSubject, firstValueFrom, Observable } from 'rxjs';
import { AuthIntentService } from '../shared/services/auth-intent.service';
import { AuthService } from '../shared/services/auth.service';
import { authGuard } from './auth.guard';

describe('authGuard', () => {
  let router: { navigate: jasmine.Spy };
  let user$: BehaviorSubject<{ uid: string } | null>;
  let authStateReady: jasmine.Spy;

  beforeEach(() => {
    router = { navigate: jasmine.createSpy('navigate').and.resolveTo(true) };
    user$ = new BehaviorSubject<{ uid: string } | null>(null);
    authStateReady = jasmine.createSpy('authStateReady').and.resolveTo(undefined);

    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: Auth, useValue: { authStateReady: () => authStateReady() } },
        { provide: AuthService, useValue: { user$ } },
        AuthIntentService,
      ],
    });
  });

  function runGuard(url = '/profile'): Promise<boolean> {
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)
    );
    return firstValueFrom(result as Observable<boolean>);
  }

  it('redirects a guest to /login with returnUrl and blocks the route', async () => {
    user$.next(null);

    const allowed = await runGuard('/profile');

    expect(allowed).toBe(false);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], {
      queryParams: { returnUrl: '/profile' },
    });
  });

  it('allows an authenticated user without redirecting', async () => {
    user$.next({ uid: 'u1' });

    const allowed = await runGuard();

    expect(allowed).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('waits for Firebase authStateReady before reading the current user', async () => {
    let releaseReady!: () => void;
    authStateReady.and.returnValue(
      new Promise<void>((resolve) => {
        releaseReady = resolve;
      })
    );
    // Guest at first; a restored session only shows up once auth state is ready.
    user$.next(null);

    let settled = false;
    const pending = runGuard().then((allowed) => {
      settled = true;
      return allowed;
    });

    await Promise.resolve();
    expect(settled).withContext('guard must not decide before authStateReady').toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();

    user$.next({ uid: 'restored-session' });
    releaseReady();

    expect(await pending).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
