import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { firstValueFrom, Observable, of, throwError } from 'rxjs';
import { HomeService } from '../modules/home/services/home.service';
import { AuthService } from '../shared/services/auth.service';
import { canCreateQrCodesGuard } from './can-create-qr-codes.guard';

type Me = {
  user: {
    canCreatePosts?: unknown;
    canCreateExperiences?: unknown;
    canCreateQrCodes?: unknown;
  };
};

describe('canCreateQrCodesGuard', () => {
  let router: { navigate: jasmine.Spy };
  let homeService: { getMe: jasmine.Spy };

  function configure(user: { uid: string } | null) {
    router = { navigate: jasmine.createSpy('navigate').and.resolveTo(true) };
    homeService = { getMe: jasmine.createSpy('getMe') };

    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: Auth, useValue: { authStateReady: () => Promise.resolve() } },
        { provide: AuthService, useValue: { user$: of(user) } },
        { provide: HomeService, useValue: homeService },
      ],
    });
  }

  function runGuard(): Promise<boolean> {
    const result = TestBed.runInInjectionContext(() =>
      canCreateQrCodesGuard(
        {} as ActivatedRouteSnapshot,
        { url: '/criar-qr-code' } as RouterStateSnapshot
      )
    );
    return firstValueFrom(result as Observable<boolean>);
  }

  it('redirects a guest to /login without calling the API', async () => {
    configure(null);

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/login']);
    expect(homeService.getMe).not.toHaveBeenCalled();
  });

  it('allows a user with canCreateQrCodes === true', async () => {
    configure({ uid: 'organizer' });
    homeService.getMe.and.returnValue(of<Me>({ user: { canCreateQrCodes: true } }));

    expect(await runGuard()).toBe(true);

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('redirects a user without canCreateQrCodes to /home', async () => {
    configure({ uid: 'reader' });
    homeService.getMe.and.returnValue(
      of<Me>({
        user: { canCreatePosts: false, canCreateExperiences: true, canCreateQrCodes: false },
      })
    );

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('does not let canCreateExperiences alone unlock the QR route', async () => {
    configure({ uid: 'writer' });
    homeService.getMe.and.returnValue(
      of<Me>({ user: { canCreateExperiences: true, canCreateQrCodes: false } })
    );

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('treats a missing or non-boolean canCreateQrCodes flag as not permitted', async () => {
    configure({ uid: 'reader' });
    homeService.getMe.and.returnValue(of<Me>({ user: { canCreateQrCodes: 1 } }));
    expect(await runGuard()).toBe(false);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);

    router.navigate.calls.reset();
    homeService.getMe.and.returnValue(of<Me>({ user: {} }));
    expect(await runGuard()).toBe(false);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('redirects to /home when getMe fails', async () => {
    configure({ uid: 'organizer' });
    homeService.getMe.and.returnValue(throwError(() => new Error('500')));

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });
});
