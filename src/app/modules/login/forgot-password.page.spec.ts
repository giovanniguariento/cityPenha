import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../shared/services/auth.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { ForgotPasswordPage } from './forgot-password.page';

describe('ForgotPasswordPage', () => {
  let auth: jasmine.SpyObj<AuthService>;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showError' | 'showSuccess'>>;
  let navigateSpy: jasmine.Spy;

  async function createPage(navState?: { email?: string }): Promise<{
    component: ForgotPasswordPage;
    fixture: ComponentFixture<ForgotPasswordPage>;
  }> {
    auth = jasmine.createSpyObj('AuthService', ['sendPasswordResetEmail']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showError', 'showSuccess']);

    await TestBed.configureTestingModule({
      imports: [ForgotPasswordPage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: FeedbackService, useValue: feedback },
        { provide: SeoService, useValue: { setNoIndexPage: jasmine.createSpy('setNoIndexPage') } },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    navigateSpy = spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(router, 'getCurrentNavigation').and.returnValue(
      navState
        ? ({ extras: { state: navState } } as ReturnType<Router['getCurrentNavigation']>)
        : null
    );

    const fixture = TestBed.createComponent(ForgotPasswordPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    return { component, fixture };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('prefills trimmed email from navigation state', async () => {
    const { component } = await createPage({ email: '  user@test.com ' });
    expect(component.form.getRawValue().email).toBe('user@test.com');
  });

  it('rejects invalid email without calling Auth', async () => {
    const { component } = await createPage();
    await component.onSubmit();
    expect(feedback.showError).toHaveBeenCalledWith('Informe um e-mail válido.');
    expect(auth.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('sends reset email, shows success, and navigates to login email', fakeAsync(async () => {
    const { component } = await createPage();
    component.form.setValue({ email: 'user@test.com' });
    auth.sendPasswordResetEmail.and.resolveTo(undefined);

    void component.onSubmit();
    tick();

    expect(auth.sendPasswordResetEmail).toHaveBeenCalledWith('user@test.com');
    expect(feedback.showSuccess).toHaveBeenCalledWith(
      'Enviamos um link de recuperação para o seu e-mail.'
    );
    expect(navigateSpy).toHaveBeenCalledWith(['/login/email']);
    expect(component.submitting()).toBe(false);
  }));

  it('shows mapped Firebase error on failure', fakeAsync(async () => {
    const { component } = await createPage();
    component.form.setValue({ email: 'user@test.com' });
    auth.sendPasswordResetEmail.and.rejectWith({ code: 'auth/user-not-found' });

    void component.onSubmit();
    tick();

    expect(feedback.showError).toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  }));

  it('ignores re-entrant submit while submitting', fakeAsync(async () => {
    const { component } = await createPage();
    component.form.setValue({ email: 'user@test.com' });
    let resolveReset!: () => void;
    auth.sendPasswordResetEmail.and.returnValue(
      new Promise<void>((resolve) => {
        resolveReset = resolve;
      })
    );

    void component.onSubmit();
    void component.onSubmit();
    expect(auth.sendPasswordResetEmail).toHaveBeenCalledTimes(1);

    resolveReset();
    tick();
  }));

  it('goBack navigates to /login/email', async () => {
    const { component } = await createPage();
    component.goBack();
    expect(navigateSpy).toHaveBeenCalledWith(['/login/email']);
  });
});
