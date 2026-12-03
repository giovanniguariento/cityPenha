import { HttpErrorResponse } from '@angular/common/http';
import { Component, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { QrCodePreview, QrScanResult } from '../../shared/interface/qr-code.interface';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { QrCheckinService } from '../../shared/services/qr-checkin.service';
import { QrRedeemPage } from './qr-redeem.page';

@Component({ selector: 'app-nav', standalone: true, template: '' })
class NavStub {}

type FirebaseUserStub = { uid: string } | null;

function preview(overrides: Partial<QrCodePreview> = {}): QrCodePreview {
  return {
    code: 'abc123',
    xpReward: 30,
    coinReward: 10,
    experience: {
      title: 'Festa Junina da Penha',
      slug: 'festa-junina',
      venue: 'Praça Central',
      coverImageUrl: 'https://cdn.test/cover.jpg',
    },
    ...overrides,
  };
}

function scanResult(overrides: Partial<QrScanResult> = {}): QrScanResult {
  return {
    status: 'granted',
    xpGranted: 30,
    coinsGranted: 10,
    experience: { id: 'e1', slug: 'festa-junina', title: 'Festa Junina da Penha' },
    ...overrides,
  };
}

/**
 * `authState(auth)` (rxfire) subscribes through `auth.onAuthStateChanged(next, error, complete)`,
 * so a minimal Auth stub that emits the given user synchronously drives the page's guest/signed-in branch.
 */
function authStub(user: FirebaseUserStub): Auth {
  return {
    currentUser: user,
    onAuthStateChanged: (next: (u: FirebaseUserStub) => void) => {
      next(user);
      return () => undefined;
    },
  } as unknown as Auth;
}

describe('QrRedeemPage', () => {
  let qr: jasmine.SpyObj<Pick<QrCheckinService, 'previewCode' | 'redeemCode'>>;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let router: Router;
  let authIntent: AuthIntentService;

  async function setup(opts: {
    user: FirebaseUserStub;
    code?: string | null;
  }): Promise<void> {
    TestBed.resetTestingModule();
    sessionStorage.removeItem('citypenha.auth.pendingAction');

    qr = jasmine.createSpyObj('QrCheckinService', ['previewCode', 'redeemCode']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    const code = opts.code === undefined ? 'abc123' : opts.code;

    await TestBed.configureTestingModule({
      imports: [QrRedeemPage],
      providers: [
        provideRouter([]),
        AuthIntentService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: Auth, useValue: authStub(opts.user) },
        { provide: QrCheckinService, useValue: qr },
        { provide: MatDialog, useValue: dialog },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(code === null ? {} : { code }),
            },
          },
        },
      ],
    })
      .overrideComponent(QrRedeemPage, {
        remove: { imports: [NavComponent] },
        add: { imports: [NavStub] },
      })
      .compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    authIntent = TestBed.inject(AuthIntentService);
  }

  /**
   * Instantiates the page (its constructor subscribes to authState, so stub spies first),
   * lets the async preview/redeem promises resolve, then renders.
   */
  async function open(): Promise<{
    fixture: ComponentFixture<QrRedeemPage>;
    component: QrRedeemPage;
    el: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(QrRedeemPage);
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  afterEach(() => {
    sessionStorage.removeItem('citypenha.auth.pendingAction');
    TestBed.resetTestingModule();
  });

  describe('anonymous visit', () => {
    it('loads the public preview and shows event title, venue, real rewards and the login CTA', async () => {
      await setup({ user: null });
      qr.previewCode.and.returnValue(of(preview()));

      const { el, component } = await open();

      expect(qr.previewCode).toHaveBeenCalledOnceWith('abc123');
      expect(qr.redeemCode).not.toHaveBeenCalled();
      expect(component.status()).toBe('need_login');
      expect(text(el.querySelector('.qr-redeem__title'))).toBe('Festa Junina da Penha');
      expect(text(el.querySelector('.qr-redeem__venue'))).toBe('Praça Central');
      expect(text(el.querySelector('[data-testid="qr-reward"]'))).toBe('+30 XP · +10 moedas');
      expect(text(el.querySelector('.qr-redeem__hint'))).toBe(
        'Faça login para registrar o check-in deste evento.'
      );
      const cta = el.querySelector('.qr-redeem__btn') as HTMLButtonElement;
      expect(text(cta)).toBe('Entrar e fazer check-in');
    });

    it('does not open the login-required dialog nor show a hardcoded +50 promise', async () => {
      await setup({ user: null });
      qr.previewCode.and.returnValue(of(preview({ xpReward: 30, coinReward: 10 })));

      const { el } = await open();

      expect(dialog.open).not.toHaveBeenCalled();
      expect(qr.redeemCode).not.toHaveBeenCalled();
      expect(text(el)).not.toContain('+50 pontos');
      expect(text(el)).not.toContain('+50');
    });

    it('omits zero-value rewards from the label (XP only / coins only)', async () => {
      await setup({ user: null });
      qr.previewCode.and.returnValue(of(preview({ xpReward: 25, coinReward: 0 })));
      const { el: xpOnly } = await open();
      expect(text(xpOnly.querySelector('[data-testid="qr-reward"]'))).toBe('+25 XP');

      await setup({ user: null });
      qr.previewCode.and.returnValue(of(preview({ xpReward: 0, coinReward: 7 })));
      const { el: coinsOnly } = await open();
      expect(text(coinsOnly.querySelector('[data-testid="qr-reward"]'))).toBe('+7 moedas');
    });

    it('hides the reward line when the code grants nothing and falls back to a generic title', async () => {
      await setup({ user: null });
      qr.previewCode.and.returnValue(of(preview({ xpReward: 0, coinReward: 0, experience: null })));

      const { el } = await open();

      expect(el.querySelector('[data-testid="qr-reward"]')).toBeNull();
      expect(text(el.querySelector('.qr-redeem__title'))).toBe('QR Code de check-in');
    });

    it('CTA stores a qr-checkin pending action and goes to /login with the /qr/:code returnUrl', async () => {
      await setup({ user: null });
      qr.previewCode.and.returnValue(of(preview()));
      const { el } = await open();

      (el.querySelector('.qr-redeem__btn') as HTMLButtonElement).click();

      expect(authIntent.peekPendingAction()).toEqual({ type: 'qr-checkin', code: 'abc123' });
      expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], {
        queryParams: { returnUrl: '/qr/abc123' },
      });
      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('shows the invalid-state message when the preview returns 404', async () => {
      await setup({ user: null });
      qr.previewCode.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' }))
      );

      const { el, component } = await open();

      expect(component.status()).toBe('invalid');
      expect(text(el.querySelector('.qr-redeem__message'))).toBe(
        'Este QR Code é inválido ou não está mais ativo.'
      );
      expect(el.querySelector('[data-testid="qr-reward"]')).toBeNull();
      expect(dialog.open).not.toHaveBeenCalled();
      expect(qr.redeemCode).not.toHaveBeenCalled();

      (el.querySelector('.qr-redeem__btn') as HTMLButtonElement).click();
      expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
    });

    it('shows a retryable error (not the invalid state) when the preview fails with 500', async () => {
      await setup({ user: null });
      qr.previewCode.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 500, statusText: 'Server Error' }))
      );

      const { el, component } = await open();

      expect(component.status()).toBe('error');
      expect(text(el.querySelector('.qr-redeem__message'))).toBe(
        'Não foi possível carregar este QR Code. Tente novamente.'
      );
    });

    it('treats a missing :code param as invalid without calling the API', async () => {
      await setup({ user: null, code: null });

      const { el, component } = await open();

      expect(qr.previewCode).not.toHaveBeenCalled();
      expect(qr.redeemCode).not.toHaveBeenCalled();
      expect(component.status()).toBe('invalid');
      expect(text(el.querySelector('.qr-redeem__message'))).toBe(
        'Este QR Code é inválido ou não está mais ativo.'
      );
    });
  });

  describe('authenticated visit', () => {
    it('redeems with openLoginDialog:false and shows the granted XP', async () => {
      await setup({ user: { uid: 'fb-1' } });
      qr.redeemCode.and.resolveTo(scanResult({ xpGranted: 30 }));

      const { el, component } = await open();

      expect(qr.redeemCode).toHaveBeenCalledOnceWith('abc123', { openLoginDialog: false });
      expect(qr.previewCode).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
      expect(component.status()).toBe('done');
      expect(text(el.querySelector('.qr-redeem__message'))).toBe('Check-in ok! +30 XP');
    });

    it('shows the already-scanned message when the daily limit was hit', async () => {
      await setup({ user: { uid: 'fb-1' } });
      qr.redeemCode.and.resolveTo(scanResult({ status: 'already_scanned_today', xpGranted: 0 }));

      const { el } = await open();

      expect(text(el.querySelector('.qr-redeem__message'))).toBe(
        'Check-in já registrado hoje. Redirecionando…'
      );
    });

    it('shows an error with a way home when redeemCode returns null', async () => {
      await setup({ user: { uid: 'fb-1' } });
      qr.redeemCode.and.resolveTo(null);

      const { el, component } = await open();

      expect(component.status()).toBe('error');
      expect(text(el.querySelector('.qr-redeem__message'))).toBe(
        'Não foi possível concluir o check-in.'
      );
      expect(text(el.querySelector('.qr-redeem__btn'))).toBe('Ir para o início');
    });

    it('consumes a matching qr-checkin pending action before redeeming', async () => {
      await setup({ user: { uid: 'fb-1' } });
      authIntent.setPendingAction({ type: 'qr-checkin', code: 'abc123' });
      qr.redeemCode.and.resolveTo(scanResult());

      await open();

      expect(authIntent.peekPendingAction()).toBeNull();
      expect(qr.redeemCode).toHaveBeenCalledOnceWith('abc123', { openLoginDialog: false });
    });

    it('keeps a pending action that belongs to a different code', async () => {
      await setup({ user: { uid: 'fb-1' } });
      authIntent.setPendingAction({ type: 'qr-checkin', code: 'other-code' });
      qr.redeemCode.and.resolveTo(scanResult());

      await open();

      expect(authIntent.peekPendingAction()).toEqual({ type: 'qr-checkin', code: 'other-code' });
    });
  });
});
