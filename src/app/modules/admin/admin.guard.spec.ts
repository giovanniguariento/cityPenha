import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { FeedbackService } from '../../shared/services/feedback.service';
import { adminGuard } from './admin.guard';
import { AdminService } from './services/admin.service';

const ADMIN_ERROR_MESSAGE =
  'Não foi possível verificar o acesso administrativo. Tente novamente.';

/** Lets the guard's `authStateReady()` promise resolve so the probe request is issued. */
const nextMacrotask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('adminGuard', () => {
  let httpMock: HttpTestingController;
  let router: Router;
  let feedback: { showError: jasmine.Spy };
  let currentUser: { uid: string } | null;
  let authStateReady: jasmine.Spy;

  beforeEach(() => {
    currentUser = { uid: 'e2e-user-1' };
    authStateReady = jasmine.createSpy('authStateReady').and.resolveTo(undefined);
    feedback = { showError: jasmine.createSpy('showError') };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            get currentUser() {
              return currentUser;
            },
            authStateReady: () => authStateReady(),
          },
        },
        { provide: FeedbackService, useValue: feedback },
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function runGuard(): Promise<boolean | UrlTree> {
    const result = TestBed.runInInjectionContext(() =>
      adminGuard({} as ActivatedRouteSnapshot, { url: '/admin' } as RouterStateSnapshot)
    );
    return firstValueFrom(result as Observable<boolean | UrlTree>);
  }

  function expectMetricsProbe() {
    return httpMock.expectOne((r) => r.method === 'GET' && r.url.endsWith('/admin/metrics'));
  }

  function expectRedirect(result: boolean | UrlTree, path: string) {
    expect(result instanceof UrlTree).withContext('guard must return a UrlTree').toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe(path);
  }

  it('redirects a guest (no Firebase user) to /login without probing the API', async () => {
    currentUser = null;

    const result = await runGuard();

    expectRedirect(result, '/login');
    httpMock.expectNone((r) => r.url.endsWith('/admin/metrics'));
    expect(feedback.showError).not.toHaveBeenCalled();
  });

  it('waits for authStateReady before checking currentUser', async () => {
    currentUser = null;
    let releaseReady!: () => void;
    authStateReady.and.returnValue(
      new Promise<void>((resolve) => {
        releaseReady = resolve;
      })
    );

    let settled = false;
    const pending = runGuard().then((result) => {
      settled = true;
      return result;
    });

    await nextMacrotask();
    expect(settled).withContext('guard must not decide before authStateReady').toBe(false);

    currentUser = { uid: 'restored-admin' };
    releaseReady();
    await nextMacrotask();

    expectMetricsProbe().flush({ data: [] });
    expect(await pending).toBe(true);
  });

  it('allows an admin when GET /admin/metrics returns 200', async () => {
    const pending = runGuard();
    await nextMacrotask();

    expectMetricsProbe().flush({ data: [] });

    expect(await pending).toBe(true);
    expect(feedback.showError).not.toHaveBeenCalled();
  });

  [401, 403].forEach((status) => {
    it(`redirects silently to /home on ${status} (no error toast)`, async () => {
      const pending = runGuard();
      await nextMacrotask();

      expectMetricsProbe().flush(
        { error: status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN' },
        { status, statusText: status === 401 ? 'Unauthorized' : 'Forbidden' }
      );

      expectRedirect(await pending, '/home');
      expect(feedback.showError).not.toHaveBeenCalled();
    });
  });

  [500, 502, 503].forEach((status) => {
    it(`shows error feedback and redirects to /home on ${status}`, async () => {
      const pending = runGuard();
      await nextMacrotask();

      expectMetricsProbe().flush('upstream failure', { status, statusText: 'Server Error' });

      expectRedirect(await pending, '/home');
      expect(feedback.showError).toHaveBeenCalledOnceWith(ADMIN_ERROR_MESSAGE);
    });
  });

  it('shows error feedback and redirects to /home on a network error (status 0)', async () => {
    const pending = runGuard();
    await nextMacrotask();

    expectMetricsProbe().error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    expectRedirect(await pending, '/home');
    expect(feedback.showError).toHaveBeenCalledOnceWith(ADMIN_ERROR_MESSAGE);
  });

  it('delegates the access decision to AdminService.probeAccess', async () => {
    const probe = spyOn(TestBed.inject(AdminService), 'probeAccess').and.callThrough();

    const pending = runGuard();
    await nextMacrotask();
    expectMetricsProbe().flush({ data: [] });
    await pending;

    expect(probe).toHaveBeenCalledTimes(1);
  });
});
