import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { UserCredential } from '@angular/fire/auth';
import { PublicUser } from '../../shared/interface/home.interface';
import { HomeService } from '../home/services/home.service';
import { LoginPage } from './login.page';

const signupUser = (overrides: Partial<PublicUser> = {}): PublicUser => ({
  id: 'user-1',
  email: 'a@test.com',
  name: 'Alice',
  ...overrides,
});

function googleCredential(): UserCredential {
  return {
    user: {
      uid: 'fb-1',
      email: 'a@test.com',
      displayName: 'Alice',
      photoURL: '',
    },
  } as UserCredential;
}

describe('LoginPage', () => {
  let component: LoginPage;
  let fixture: ComponentFixture<LoginPage>;
  let router: Router;
  let auth: jasmine.SpyObj<AuthService>;
  let home: jasmine.SpyObj<Pick<HomeService, 'signup'>>;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showError' | 'showComingSoon'>>;

  async function createWithReturnUrl(returnUrl?: string): Promise<void> {
    TestBed.resetTestingModule();
    auth = jasmine.createSpyObj('AuthService', ['loginWithGoogle', 'logout']);
    home = jasmine.createSpyObj('HomeService', ['signup']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showError', 'showComingSoon']);

    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        AuthIntentService,
        { provide: AuthService, useValue: auth },
        { provide: HomeService, useValue: home },
        { provide: FeedbackService, useValue: feedback },
        { provide: SeoService, useValue: { setNoIndexPage: jasmine.createSpy('setNoIndexPage') } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(
                returnUrl ? { returnUrl } : {}
              ),
            },
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);

    fixture = TestBed.createComponent(LoginPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await createWithReturnUrl();
  });

  afterEach(() => localStorage.removeItem('userId'));

  it('onSkip navigates to /home by default', () => {
    component.onSkip();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/home');
  });

  it('onLogin(email) preserves returnUrl query param', async () => {
    await createWithReturnUrl('/qr/abc');
    component.onLogin('email');
    expect(router.navigate).toHaveBeenCalledWith(['/login/email'], {
      queryParams: { returnUrl: '/qr/abc' },
    });
  });

  it('onLogin(apple/facebook) shows coming soon without navigating', () => {
    (router.navigate as jasmine.Spy).calls.reset();
    component.onLogin('apple');
    component.onLogin('facebook');
    expect(feedback.showComingSoon).toHaveBeenCalledTimes(2);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('googleLogin follows validated returnUrl after signup', async () => {
    await createWithReturnUrl('/artigos/cidade/slug');
    const credential = googleCredential();
    auth.loginWithGoogle.and.resolveTo(credential);
    home.signup.and.returnValue(of(signupUser()));
    spyOn(localStorage, 'setItem');

    await component.googleLogin();

    expect(home.signup).toHaveBeenCalledWith(credential);
    expect(localStorage.setItem).toHaveBeenCalledWith('userId', 'user-1');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/artigos/cidade/slug');
    expect(component.submitting()).toBe(false);
  });

  it('googleLogin rejects open-redirect returnUrl and falls back to /home', async () => {
    await createWithReturnUrl('https://evil.com');
    auth.loginWithGoogle.and.resolveTo(googleCredential());
    home.signup.and.returnValue(of(signupUser()));

    await component.googleLogin();

    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/home');
    expect(router.navigateByUrl).not.toHaveBeenCalledWith('https://evil.com');
  });

  it('googleLogin ignores a second call while submitting', fakeAsync(() => {
    let resolveLogin!: (value: UserCredential) => void;
    auth.loginWithGoogle.and.returnValue(
      new Promise<UserCredential>((resolve) => {
        resolveLogin = resolve;
      })
    );
    home.signup.and.returnValue(of(signupUser()));

    void component.googleLogin();
    void component.googleLogin();
    expect(auth.loginWithGoogle).toHaveBeenCalledTimes(1);

    resolveLogin(googleCredential());
    tick();
  }));

  it('googleLogin shows error when Google auth throws', fakeAsync(() => {
    auth.loginWithGoogle.and.rejectWith(new Error('popup closed'));

    void component.googleLogin();
    tick();

    expect(feedback.showError).toHaveBeenCalledWith(
      'Não foi possível entrar com o Google.'
    );
    expect(home.signup).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  }));

  it('googleLogin shows API error when signup fails', fakeAsync(() => {
    auth.loginWithGoogle.and.resolveTo(googleCredential());
    home.signup.and.returnValue(throwError(() => ({ status: 500 })));

    void component.googleLogin();
    tick();

    expect(feedback.showError).toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  }));

  it('cadastre-se link preserves a validated returnUrl', async () => {
    await createWithReturnUrl('/qr/abc');
    const link = fixture.nativeElement.querySelector('a[href^="/signup"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/signup?returnUrl=%2Fqr%2Fabc');
  });

  it('cadastre-se link has no returnUrl when none was provided', () => {
    const link = fixture.nativeElement.querySelector('a[href^="/signup"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/signup');
  });

  it('Pular button calls onSkip and logout', () => {
    auth.logout.and.resolveTo(undefined);
    const skip = fixture.nativeElement.querySelector('.btn-skip') as HTMLButtonElement;
    skip.click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/home');
    expect(auth.logout).toHaveBeenCalled();
  });
});
