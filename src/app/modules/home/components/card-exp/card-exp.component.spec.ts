import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { LoginRequiredDialogComponent } from '../../../../shared/components/login-required-dialog/login-required-dialog.component';
import { OnboardingService } from '../../../../shared/services/onboarding.service';
import { PwaService } from '../../../../shared/services/pwa.service';
import { CardExpComponent } from './card-exp.component';

describe('CardExpComponent', () => {
  let component: CardExpComponent;
  let fixture: ComponentFixture<CardExpComponent>;
  let router: Router;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let onboarding: jasmine.SpyObj<Pick<OnboardingService, 'start'>>;
  let pwa: {
    showHomeInstallSlide: boolean;
    canInstall: jasmine.Spy;
    promptInstall: jasmine.Spy;
  };
  let currentUser: { uid: string } | null;

  async function setup(user: { uid: string } | null): Promise<void> {
    currentUser = user;
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    onboarding = jasmine.createSpyObj('OnboardingService', ['start']);
    pwa = {
      showHomeInstallSlide: false,
      canInstall: jasmine.createSpy('canInstall').and.returnValue(false),
      promptInstall: jasmine.createSpy('promptInstall').and.resolveTo(undefined),
    };

    // Prevent Swiper custom element wait from hanging tests
    spyOn(customElements, 'whenDefined').and.returnValue(
      Promise.resolve(class {} as unknown as CustomElementConstructor)
    );

    await TestBed.configureTestingModule({
      imports: [CardExpComponent],
      providers: [
        provideRouter([]),
        {
          provide: Auth,
          useValue: {
            get currentUser() {
              return currentUser;
            },
          },
        },
        { provide: MatDialog, useValue: dialog },
        { provide: OnboardingService, useValue: onboarding },
        { provide: PwaService, useValue: pwa },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    fixture = TestBed.createComponent(CardExpComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('navigates to /missions when logged in', async () => {
    await setup({ uid: 'u1' });
    component.onMissionsActivate();
    expect(router.navigate).toHaveBeenCalledWith(['/missions']);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('opens missions login gate dialog for guests', async () => {
    await setup(null);
    component.onMissionsActivate();
    expect(dialog.open).toHaveBeenCalledWith(
      LoginRequiredDialogComponent,
      jasmine.objectContaining({
        data: { isMissionsGateContext: true },
      })
    );
  });

  it('replays onboarding', async () => {
    await setup(null);
    component.onReplayOnboarding();
    expect(onboarding.start).toHaveBeenCalled();
  });

  it('shows install steps when native install is unavailable', async () => {
    await setup(null);
    await component.onInstallActivate();
    expect(pwa.promptInstall).not.toHaveBeenCalled();
    expect(component.showInstallSteps()).toBe(true);
  });

  it('calls promptInstall when canInstall is true', async () => {
    await setup(null);
    pwa.canInstall.and.returnValue(true);
    await component.onInstallActivate();
    expect(pwa.promptInstall).toHaveBeenCalled();
    expect(component.showInstallSteps()).toBe(false);
  });

  it('closeInstallSteps hides the sheet', async () => {
    await setup(null);
    component.showInstallSteps.set(true);
    component.closeInstallSteps();
    expect(component.showInstallSteps()).toBe(false);
  });

  it('prevents default on Space for missions activation', async () => {
    await setup({ uid: 'u1' });
    const event = new KeyboardEvent('keydown', { key: ' ' });
    spyOn(event, 'preventDefault');
    component.onMissionsActivate(event);
    expect(event.preventDefault).toHaveBeenCalled();
  });
});
