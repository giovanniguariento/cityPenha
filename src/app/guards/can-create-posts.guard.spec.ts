import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { firstValueFrom, Observable, of, throwError } from 'rxjs';
import { HomeService } from '../modules/home/services/home.service';
import { AuthService } from '../shared/services/auth.service';
import { canCreatePostsGuard } from './can-create-posts.guard';

type Me = { user: { canCreatePosts?: unknown; canCreateExperiences?: unknown } };

describe('canCreatePostsGuard', () => {
  let router: { navigate: jasmine.Spy };
  let homeService: { getMe: jasmine.Spy };
  let user$: Observable<{ uid: string } | null>;

  function configure(user: { uid: string } | null) {
    router = { navigate: jasmine.createSpy('navigate').and.resolveTo(true) };
    homeService = { getMe: jasmine.createSpy('getMe') };
    user$ = of(user);

    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: Auth, useValue: { authStateReady: () => Promise.resolve() } },
        { provide: AuthService, useValue: { user$ } },
        { provide: HomeService, useValue: homeService },
      ],
    });
  }

  function runGuard(): Promise<boolean> {
    const result = TestBed.runInInjectionContext(() =>
      canCreatePostsGuard({} as ActivatedRouteSnapshot, { url: '/criar-postagem/post' } as RouterStateSnapshot)
    );
    return firstValueFrom(result as Observable<boolean>);
  }

  it('redirects a guest to /login without calling the API', async () => {
    configure(null);

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/login']);
    expect(homeService.getMe).not.toHaveBeenCalled();
  });

  it('allows a user with canCreatePosts === true', async () => {
    configure({ uid: 'writer' });
    homeService.getMe.and.returnValue(of<Me>({ user: { canCreatePosts: true } }));

    expect(await runGuard()).toBe(true);

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('redirects a user without canCreatePosts to /home', async () => {
    configure({ uid: 'reader' });
    homeService.getMe.and.returnValue(
      of<Me>({ user: { canCreatePosts: false, canCreateExperiences: false } })
    );

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('does not let canCreateExperiences alone unlock the posts route', async () => {
    configure({ uid: 'organizer' });
    homeService.getMe.and.returnValue(
      of<Me>({ user: { canCreatePosts: false, canCreateExperiences: true } })
    );

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('treats a missing or non-boolean canCreatePosts flag as not permitted', async () => {
    configure({ uid: 'reader' });
    homeService.getMe.and.returnValue(of<Me>({ user: { canCreatePosts: 'true' } }));
    expect(await runGuard()).toBe(false);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);

    router.navigate.calls.reset();
    homeService.getMe.and.returnValue(of<Me>({ user: {} }));
    expect(await runGuard()).toBe(false);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('redirects to /home when getMe fails', async () => {
    configure({ uid: 'writer' });
    homeService.getMe.and.returnValue(throwError(() => new Error('network down')));

    expect(await runGuard()).toBe(false);

    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });
});
