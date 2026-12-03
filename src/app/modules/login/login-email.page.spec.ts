import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { UserCredential } from '@angular/fire/auth';
import { PublicUser } from '../../shared/interface/home.interface';
import { HomeService } from '../home/services/home.service';
import { LoginEmailPage } from './login-email.page';

function emailCredential(): UserCredential {
  return {
    user: {
      uid: 'fb-1',
      email: 'a@test.com',
      displayName: 'Alice',
      photoURL: '',
    },
  } as UserCredential;
}

describe('LoginEmailPage', () => {
  let component: LoginEmailPage;
  let fixture: ComponentFixture<LoginEmailPage>;
  let router: Router;
  let auth: jasmine.SpyObj<AuthService>;
  let home: jasmine.SpyObj<Pick<HomeService, 'signup'>>;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showError' | 'showComingSoon'>>;

  async function create(returnUrl?: string): Promise<void> {
    TestBed.resetTestingModule();
    auth = jasmine.createSpyObj('AuthService', [
      'loginWithEmail',
      'loginWithGoogle',
      'logout',
    ]);
    home = jasmine.createSpyObj('HomeService', ['signup']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showError', 'showComingSoon']);

    await TestBed.configureTestingModule({
      imports: [LoginEmailPage],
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
              queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {}),
            },
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);

    fixture = TestBed.createComponent(LoginEmailPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await create();
  });

  afterEach(() => localStorage.removeItem('userId'));

  it('rejects invalid submit without calling loginWithEmail', async () => {
    await component.onSubmit();
    expect(feedback.showError).toHaveBeenCalledWith('Preencha todos os campos corretamente.');
    expect(auth.loginWithEmail).not.toHaveBeenCalled();
  });

  it('logs in with email, signs up, and navigates home', fakeAsync(() => {
    component.form.setValue({ email: 'a@test.com', password: 'secret12' });
    const credential = emailCredential();
    auth.loginWithEmail.and.resolveTo(credential);
    home.signup.and.returnValue(
      of({ id: 'user-1', email: 'a@test.com', name: 'Alice' } as PublicUser)
    );
    spyOn(localStorage, 'setItem');

    void component.onSubmit();
    tick();

    expect(auth.loginWithEmail).toHaveBeenCalledWith('a@test.com', 'secret12');
    expect(home.signup).toHaveBeenCalledWith(credential);
    expect(localStorage.setItem).toHaveBeenCalledWith('userId', 'user-1');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/home');
    expect(router.navigate).not.toHaveBeenCalled();
  }));

  it('email login follows a validated returnUrl instead of /home', async () => {
    await create('/qr/abc123');
    component.form.setValue({ email: 'a@test.com', password: 'secret12' });
    auth.loginWithEmail.and.resolveTo(emailCredential());
    home.signup.and.returnValue(
      of({ id: 'user-1', email: 'a@test.com', name: 'Alice' } as PublicUser)
    );

    await component.onSubmit();

    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/qr/abc123');
  });

  it('email login rejects an open-redirect returnUrl and falls back to /home', async () => {
    await create('//evil.com/steal');
    component.form.setValue({ email: 'a@test.com', password: 'secret12' });
    auth.loginWithEmail.and.resolveTo(emailCredential());
    home.signup.and.returnValue(
      of({ id: 'user-1', email: 'a@test.com', name: 'Alice' } as PublicUser)
    );

    await component.onSubmit();

    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/home');
  });

  it('google login from the email screen follows the validated returnUrl', async () => {
    await create('/artigos/cidade/slug');
    auth.loginWithGoogle.and.resolveTo(emailCredential());
    home.signup.and.returnValue(
      of({ id: 'user-1', email: 'a@test.com', name: 'Alice' } as PublicUser)
    );

    await component.googleLogin();

    expect(auth.loginWithGoogle).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/artigos/cidade/slug');
  });

  it('maps Firebase auth failures to feedback errors', fakeAsync(() => {
    component.form.setValue({ email: 'a@test.com', password: 'secret12' });
    auth.loginWithEmail.and.rejectWith({ code: 'auth/wrong-password' });

    void component.onSubmit();
    tick();

    expect(feedback.showError).toHaveBeenCalled();
    expect(home.signup).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  }));

  it('toggles password visibility for the password input', () => {
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector(
      'input[formControlName="password"]'
    ) as HTMLInputElement;
    expect(input.type).toBe('password');

    component.togglePasswordVisibility();
    fixture.detectChanges();

    expect(component.showPassword()).toBe(true);
    expect(input.type).toBe('text');
  });

  it('goBack navigates to /login without query params when there is no returnUrl', () => {
    component.goBack();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: {} });
  });

  it('goBack preserves a validated returnUrl', async () => {
    await create('/qr/abc123');
    component.goBack();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/qr/abc123' },
    });
  });

  it('goBack drops an unsafe returnUrl', async () => {
    await create('https://evil.com');
    component.goBack();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: {} });
  });

  it('onSocialLogin(apple) shows coming soon', () => {
    component.onSocialLogin('apple');
    expect(feedback.showComingSoon).toHaveBeenCalled();
  });
});
