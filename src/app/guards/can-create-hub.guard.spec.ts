import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { firstValueFrom, Observable, of, throwError } from 'rxjs';
import { HomeService } from '../modules/home/services/home.service';
import { AuthService } from '../shared/services/auth.service';
import { canCreateHubGuard } from './can-create-hub.guard';

type Me = {
  user: {
    canCreatePosts?: unknown;
    canCreateExperiences?: unknown;
    canCreateQrCodes?: unknown;
  };
};

describe('canCreateHubGuard', () => {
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
      canCreateHubGuard({} as ActivatedRouteSnapshot, { url: '/criar-postagem' } as RouterStateSnapshot)
    );
    return firstValueFrom(result as Observable<boolean>);
  }

  it('redirects a guest to /login without calling the API', async () => {
    configure(null);

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/login']);
    expect(homeService.getMe).not.toHaveBeenCalled();
  });

  it('allows a user who can only create posts', async () => {
    configure({ uid: 'writer' });
    homeService.getMe.and.returnValue(
      of<Me>({ user: { canCreatePosts: true, canCreateExperiences: false } })
    );

    expect(await runGuard()).toBe(true);

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('allows a user who can only create experiences', async () => {
    configure({ uid: 'organizer' });
    homeService.getMe.and.returnValue(
      of<Me>({ user: { canCreatePosts: false, canCreateExperiences: true } })
    );

    expect(await runGuard()).toBe(true);

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('allows a user who can create both', async () => {
    configure({ uid: 'editor' });
    homeService.getMe.and.returnValue(
      of<Me>({ user: { canCreatePosts: true, canCreateExperiences: true } })
    );

    expect(await runGuard()).toBe(true);

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('allows a user who can only create QR codes', async () => {
    configure({ uid: 'qr-creator' });
    homeService.getMe.and.returnValue(
      of<Me>({
        user: { canCreatePosts: false, canCreateExperiences: false, canCreateQrCodes: true },
      })
    );

    expect(await runGuard()).toBe(true);

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('blocks a non-creator and sends them to /home', async () => {
    configure({ uid: 'reader' });
    homeService.getMe.and.returnValue(
      of<Me>({
        user: { canCreatePosts: false, canCreateExperiences: false, canCreateQrCodes: false },
      })
    );

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('treats missing or non-boolean flags as not permitted', async () => {
    configure({ uid: 'reader' });
    homeService.getMe.and.returnValue(
      of<Me>({ user: { canCreatePosts: 'true', canCreateExperiences: 1, canCreateQrCodes: 'yes' } })
    );
    expect(await runGuard()).toBe(false);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);

    router.navigate.calls.reset();
    homeService.getMe.and.returnValue(of<Me>({ user: {} }));
    expect(await runGuard()).toBe(false);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('redirects to /home when getMe fails', async () => {
    configure({ uid: 'writer' });
    homeService.getMe.and.returnValue(throwError(() => new Error('profile unavailable')));

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });
});
