import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../shared/services/auth.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { authApiInterceptor } from './auth-api.interceptor';

const API = environment.apiUrl;
const SESSION_EXPIRED_MESSAGE = 'Sua sessão expirou. Faça login novamente.';

describe('authApiInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authService: { logout: jasmine.Spy };
  let router: { navigateByUrl: jasmine.Spy };
  let feedback: { showError: jasmine.Spy };
  let currentUser: { getIdToken: jasmine.Spy } | null;
  let authStateReady: jasmine.Spy;

  function configure(platformId: string = 'browser') {
    TestBed.resetTestingModule();
    authService = { logout: jasmine.createSpy('logout').and.resolveTo(undefined) };
    router = {
      navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true),
    };
    feedback = { showError: jasmine.createSpy('showError') };
    currentUser = {
      getIdToken: jasmine.createSpy('getIdToken').and.resolveTo('firebase-id-token'),
    };
    authStateReady = jasmine.createSpy('authStateReady').and.resolveTo(undefined);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authApiInterceptor])),
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: platformId },
        {
          provide: Auth,
          useValue: {
            get currentUser() {
              return currentUser;
            },
            authStateReady: () => authStateReady(),
          },
        },
        { provide: AuthService, useValue: authService },
        { provide: Router, useValue: router },
        { provide: FeedbackService, useValue: feedback },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  }

  afterEach(() => {
    httpMock.verify();
  });

  it('leaves non-API requests untouched (no Bearer, no auth wait)', () => {
    configure();
    currentUser = {
      getIdToken: jasmine.createSpy('getIdToken').and.resolveTo('token'),
    };

    http.get('https://cdn.example/asset.png').subscribe((body) => {
      expect(body).toEqual({ ok: true });
    });

    const req = httpMock.expectOne('https://cdn.example/asset.png');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(authStateReady).not.toHaveBeenCalled();
    req.flush({ ok: true });
  });

  it('on the server, forwards API requests without attaching a Bearer token', () => {
    configure('server');
    currentUser = {
      getIdToken: jasmine.createSpy('getIdToken').and.resolveTo('token'),
    };

    http.get(`${API}user/me`).subscribe();

    const req = httpMock.expectOne(`${API}user/me`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(currentUser.getIdToken).not.toHaveBeenCalled();
    req.flush({ data: {} });
  });

  it('attaches Authorization Bearer when Firebase currentUser is present', async () => {
    configure();

    const bodyPromise = new Promise<unknown>((resolve, reject) => {
      http.get(`${API}user/me`).subscribe({ next: resolve, error: reject });
    });

    // getIdToken is async — flush after microtasks so the cloned request is issued.
    await Promise.resolve();
    await Promise.resolve();

    const req = httpMock.expectOne(`${API}user/me`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer firebase-id-token');
    req.flush({ data: { id: 'u1' } });
    await bodyPromise;
  });

  it('waits for authStateReady and proceeds without Bearer when there is no user', async () => {
    configure();
    currentUser = null;

    const bodyPromise = new Promise<unknown>((resolve, reject) => {
      http.get(`${API}home`).subscribe({ next: resolve, error: reject });
    });

    await Promise.resolve();
    await Promise.resolve();

    expect(authStateReady).toHaveBeenCalled();
    const req = httpMock.expectOne(`${API}home`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ data: { categories: [] } });
    await bodyPromise;
  });

  it('rethrows non-session 401 and 5xx without logging out', async () => {
    configure();

    const err401 = new Promise<unknown>((resolve) => {
      http.get(`${API}user/me`).subscribe({
        next: () => fail('expected 401'),
        error: resolve,
      });
    });
    await Promise.resolve();
    await Promise.resolve();
    const req401 = httpMock.expectOne(`${API}user/me`);
    req401.flush(
      { error: 'UNAUTHORIZED', message: 'User not registered' },
      { status: 401, statusText: 'Unauthorized' }
    );
    const e401 = (await err401) as { status: number };
    expect(e401.status).toBe(401);
    expect(authService.logout).not.toHaveBeenCalled();

    const err500 = new Promise<unknown>((resolve) => {
      http.get(`${API}user/me`).subscribe({
        next: () => fail('expected 500'),
        error: resolve,
      });
    });
    await Promise.resolve();
    await Promise.resolve();
    const req500 = httpMock.expectOne(`${API}user/me`);
    req500.flush('pool timeout', { status: 500, statusText: 'Server Error' });
    const e500 = (await err500) as { status: number };
    expect(e500.status).toBe(500);
    expect(authService.logout).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  /**
   * `revokingSession` is a module-level latch in the interceptor, so specs cannot reset it.
   * Every assertion that triggers a session revoke therefore lives in this ONE sequential case
   * (jasmine runs specs in random order; a second spec that revokes would be poisoned by the latch).
   *
   * Phase 1 (passes today): a burst of concurrent expired-token 401s revokes the session once.
   * Phase 2 (RED R7): the user logs in again; the next expired-token 401 belongs to a NEW session
   * and must log out / redirect again instead of being swallowed as EMPTY.
   */
  it('revokes once for concurrent expired-token 401s, then revokes again after a new login', async () => {
    configure();

    const expectedBody = { error: 'UNAUTHORIZED', message: 'Invalid or expired token' };
    const unauthorized = { status: 401, statusText: 'Unauthorized' };
    const nextMacrotask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    /** Completes on EMPTY (revoke handled); rejects if the caller sees a value or an error. */
    const issue = (url: string) =>
      new Promise<void>((resolve, reject) => {
        http.get(url).subscribe({
          next: () => reject(new Error(`${url}: expected EMPTY complete, not next`)),
          error: (e) => reject(new Error(`${url}: expected EMPTY complete, not error (${e?.status})`)),
          complete: () => resolve(),
        });
      });

    // ── Phase 1: concurrent expired-token 401s in the same session → one logout/redirect ──
    const burst = [issue(`${API}user/me`), issue(`${API}user/folders`), issue(`${API}home`)];
    await nextMacrotask();

    const burstRequests = [
      httpMock.expectOne(`${API}user/me`),
      httpMock.expectOne(`${API}user/folders`),
      httpMock.expectOne(`${API}home`),
    ];
    burstRequests.forEach((req) => req.flush(expectedBody, unauthorized));
    await Promise.all(burst);

    expect(authService.logout).withContext('phase 1: logout once for the whole burst').toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl)
      .withContext('phase 1: single redirect')
      .toHaveBeenCalledOnceWith('/login', { replaceUrl: true });
    expect(feedback.showError)
      .withContext('phase 1: single session-expired toast')
      .toHaveBeenCalledOnceWith(SESSION_EXPIRED_MESSAGE);

    // ── Phase 2: user logs in again (new Firebase user / token) ──
    authService.logout.calls.reset();
    router.navigateByUrl.calls.reset();
    feedback.showError.calls.reset();
    currentUser = {
      getIdToken: jasmine.createSpy('getIdToken').and.resolveTo('token-new-session'),
    };

    const afterRelogin = issue(`${API}user/me`);
    await nextMacrotask();
    const newSessionReq = httpMock.expectOne(`${API}user/me`);
    expect(newSessionReq.request.headers.get('Authorization')).toBe('Bearer token-new-session');
    newSessionReq.flush(expectedBody, unauthorized);
    await afterRelogin;

    expect(authService.logout)
      .withContext('phase 2 (R7): expired token in the new session must log out again, not return EMPTY silently')
      .toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl)
      .withContext('phase 2 (R7): must redirect to /login again')
      .toHaveBeenCalledOnceWith('/login', { replaceUrl: true });
    expect(feedback.showError)
      .withContext('phase 2 (R7): must show the session-expired toast again')
      .toHaveBeenCalledOnceWith(SESSION_EXPIRED_MESSAGE);
  });
});
