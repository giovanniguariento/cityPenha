import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { User, UserCredential } from '@angular/fire/auth';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../shared/services/auth.service';
import { AuthIntentService } from '../../shared/services/auth-intent.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { SignupPage } from './signup.page';

const SIGNUP_URL = `${environment.apiUrl}/user/signup`;
const FIELDS_ERROR = 'Preencha todos os campos corretamente.';
const TERMS_ERROR = 'Aceite os Termos e a Política de Privacidade para continuar.';

function signupCredential(): UserCredential {
  return {
    user: {
      uid: 'fb-new',
      email: 'alice@test.com',
      displayName: 'Alice',
      photoURL: 'https://cdn.test/alice.png',
    } as User,
  } as UserCredential;
}

describe('SignupPage', () => {
  let component: SignupPage;
  let fixture: ComponentFixture<SignupPage>;
  let router: Router;
  let httpMock: HttpTestingController;
  let auth: jasmine.SpyObj<Pick<AuthService, 'signUpWithEmail'>>;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showError' | 'showSuccess'>>;

  const validForm = {
    name: '  Alice  ',
    email: 'alice@test.com',
    password: 'secret12',
    acceptTerms: true,
  };

  async function create(returnUrl?: string): Promise<void> {
    TestBed.resetTestingModule();
    localStorage.removeItem('userId');
    auth = jasmine.createSpyObj('AuthService', ['signUpWithEmail']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showError', 'showSuccess']);

    await TestBed.configureTestingModule({
      imports: [SignupPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        AuthIntentService,
        { provide: AuthService, useValue: auth },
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
    httpMock = TestBed.inject(HttpTestingController);

    fixture = TestBed.createComponent(SignupPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await create();
  });

  /** OnPush: form state changes don't mark the view dirty on their own. */
  function render(): void {
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
  }

  afterEach(() => {
    localStorage.removeItem('userId');
    httpMock.verify();
  });

  describe('validation', () => {
    it('blocks an empty submit, flags the missing terms, and shows inline field errors', async () => {
      await component.onSubmit();
      render();

      expect(feedback.showError).toHaveBeenCalledWith(TERMS_ERROR);
      expect(feedback.showError).toHaveBeenCalledWith(FIELDS_ERROR);
      expect(auth.signUpWithEmail).not.toHaveBeenCalled();

      const errors = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('.field-error')
      ).map((el) => el.textContent?.trim());
      expect(errors).toEqual(['Informe seu nome.', 'Informe seu e-mail.', 'Informe sua senha.']);
    });

    it('requires the terms checkbox even when every other field is valid', async () => {
      component.form.setValue({ ...validForm, acceptTerms: false });

      await component.onSubmit();

      expect(feedback.showError).toHaveBeenCalledWith(TERMS_ERROR);
      expect(auth.signUpWithEmail).not.toHaveBeenCalled();
    });

    it('accepts the terms when the checkbox is ticked in the DOM', () => {
      const checkbox = (fixture.nativeElement as HTMLElement).querySelector(
        'input[formControlName="acceptTerms"]'
      ) as HTMLInputElement;
      checkbox.click();
      expect(component.form.controls.acceptTerms.valid).toBe(true);
    });

    it('rejects a 1-character name, a malformed email, and a short password', async () => {
      component.form.setValue({
        name: 'A',
        email: 'not-an-email',
        password: '12345',
        acceptTerms: true,
      });

      await component.onSubmit();
      render();

      expect(component.form.controls.name.hasError('minlength')).toBe(true);
      expect(component.form.controls.email.hasError('email')).toBe(true);
      expect(component.form.controls.password.hasError('minlength')).toBe(true);
      expect(feedback.showError).toHaveBeenCalledOnceWith(FIELDS_ERROR);
      expect(auth.signUpWithEmail).not.toHaveBeenCalled();

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('O nome deve ter pelo menos 2 caracteres.');
      expect(text).toContain('E-mail inválido.');
      expect(text).toContain('A senha deve ter pelo menos 6 caracteres.');
    });
  });

  it('creates the Firebase account, registers it via POST /user/signup with the trimmed name, then goes home', fakeAsync(() => {
    const credential = signupCredential();
    auth.signUpWithEmail.and.resolveTo(credential);
    component.form.setValue(validForm);

    void component.onSubmit();
    expect(component.submitting()).toBe(true);
    tick();

    expect(auth.signUpWithEmail).toHaveBeenCalledOnceWith('alice@test.com', 'secret12', 'Alice');

    const req = httpMock.expectOne(SIGNUP_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      email: 'alice@test.com',
      firebaseUid: 'fb-new',
      name: 'Alice',
      photoUrl: 'https://cdn.test/alice.png',
    });
    req.flush({ data: { id: 'user-1', email: 'alice@test.com', name: 'Alice' } });

    expect(localStorage.getItem('userId')).toBe('user-1');
    expect(feedback.showSuccess).toHaveBeenCalledOnceWith('Conta criada com sucesso!');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/home');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  }));

  it('follows a validated returnUrl after signup instead of /home', async () => {
    await create('/qr/abc123');
    auth.signUpWithEmail.and.resolveTo(signupCredential());
    component.form.setValue(validForm);

    await component.onSubmit();
    httpMock
      .expectOne(SIGNUP_URL)
      .flush({ data: { id: 'user-1', email: 'alice@test.com', name: 'Alice' } });

    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/qr/abc123');
  });

  it('rejects an open-redirect returnUrl after signup and falls back to /home', async () => {
    await create('https://evil.com');
    auth.signUpWithEmail.and.resolveTo(signupCredential());
    component.form.setValue(validForm);

    await component.onSubmit();
    httpMock
      .expectOne(SIGNUP_URL)
      .flush({ data: { id: 'user-1', email: 'alice@test.com', name: 'Alice' } });

    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/home');
  });

  it('goBack goes to /login without query params when there is no returnUrl', () => {
    component.goBack();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: {} });
  });

  it('goBack preserves a validated returnUrl', async () => {
    await create('/qr/abc123');
    component.goBack();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], {
      queryParams: { returnUrl: '/qr/abc123' },
    });
  });

  it('ignores a second submit while the first is still in flight', fakeAsync(() => {
    auth.signUpWithEmail.and.returnValue(new Promise<UserCredential>(() => undefined));
    component.form.setValue(validForm);

    void component.onSubmit();
    void component.onSubmit();
    tick();

    expect(auth.signUpWithEmail).toHaveBeenCalledTimes(1);
  }));

  it('maps Firebase signup failures to a friendly error and never calls the API', fakeAsync(() => {
    auth.signUpWithEmail.and.rejectWith({ code: 'auth/email-already-in-use' });
    component.form.setValue(validForm);

    void component.onSubmit();
    tick();

    httpMock.expectNone(SIGNUP_URL);
    expect(feedback.showError).toHaveBeenCalledOnceWith('Este e-mail já está em uso.');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  }));

  it('maps /user/signup API failures to the backend message and stays on the page', fakeAsync(() => {
    auth.signUpWithEmail.and.resolveTo(signupCredential());
    component.form.setValue(validForm);

    void component.onSubmit();
    tick();

    httpMock
      .expectOne(SIGNUP_URL)
      .flush(
        { error: 'CONFLICT', message: 'Usuário já cadastrado.' },
        { status: 409, statusText: 'Conflict' }
      );

    expect(feedback.showError).toHaveBeenCalledOnceWith('Usuário já cadastrado.');
    expect(feedback.showSuccess).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(localStorage.getItem('userId')).toBeNull();
    expect(component.submitting()).toBe(false);
  }));

  it('hides server error details on /user/signup 5xx', fakeAsync(() => {
    auth.signUpWithEmail.and.resolveTo(signupCredential());
    component.form.setValue(validForm);
    spyOn(console, 'error');

    void component.onSubmit();
    tick();

    httpMock.expectOne(SIGNUP_URL).flush('pool timeout', { status: 500, statusText: 'Server Error' });

    expect(feedback.showError).toHaveBeenCalledOnceWith(
      'O servidor está indisponível. Tente novamente em instantes.'
    );
    expect(router.navigate).not.toHaveBeenCalled();
  }));
});
