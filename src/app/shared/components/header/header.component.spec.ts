import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HomeService } from '../../../modules/home/services/home.service';
import { FeedbackService } from '../../services/feedback.service';
import { LoginRequiredDialogComponent } from '../login-required-dialog/login-required-dialog.component';
import { HeaderComponent } from './header.component';

describe('HeaderComponent', () => {
  let component: HeaderComponent;
  let fixture: ComponentFixture<HeaderComponent>;
  let router: Router;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showComingSoon'>>;
  let home: jasmine.SpyObj<Pick<HomeService, 'getMe'>>;
  let currentUser: { uid: string } | null;

  async function setup(user: { uid: string } | null): Promise<void> {
    currentUser = user;
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showComingSoon']);
    home = jasmine.createSpyObj('HomeService', ['getMe']);
    home.getMe.and.returnValue(
      of({
        user: {
          id: 'u1',
          email: 'a@test.com',
          name: 'Alice',
          canCreatePosts: true,
          canCreateExperiences: false,
        },
        completedMissionsCount: 0,
        daysWithReads: [],
        missions: [],
        badges: [],
        level: null,
        levelProgress: null,
      })
    );

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([]),
        {
          provide: Auth,
          useValue: {
            get currentUser() {
              return currentUser;
            },
            authStateReady: () => Promise.resolve(),
          },
        },
        { provide: MatDialog, useValue: dialog },
        { provide: FeedbackService, useValue: feedback },
        { provide: HomeService, useValue: home },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('hides create button for guests and skips getMe', fakeAsync(async () => {
    await setup(null);
    tick();
    fixture.detectChanges();

    expect(home.getMe).not.toHaveBeenCalled();
    expect(component.canCreate()).toBe(false);
    expect(fixture.nativeElement.querySelector('[aria-label="Criar"]')).toBeNull();
  }));

  it('shows create button when getMe allows posts', fakeAsync(async () => {
    await setup({ uid: 'u1' });
    tick();
    fixture.detectChanges();

    expect(home.getMe).toHaveBeenCalled();
    expect(component.canCreate()).toBe(true);
    expect(fixture.nativeElement.querySelector('[aria-label="Criar"]')).toBeTruthy();
  }));

  it('hides create when getMe fails', fakeAsync(async () => {
    await setup({ uid: 'u1' });
    // Reconfigure with failing getMe
    TestBed.resetTestingModule();
    home = jasmine.createSpyObj('HomeService', ['getMe']);
    home.getMe.and.returnValue(throwError(() => ({ status: 500 })));
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showComingSoon']);
    currentUser = { uid: 'u1' };

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([]),
        {
          provide: Auth,
          useValue: {
            get currentUser() {
              return currentUser;
            },
            authStateReady: () => Promise.resolve(),
          },
        },
        { provide: MatDialog, useValue: dialog },
        { provide: FeedbackService, useValue: feedback },
        { provide: HomeService, useValue: home },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    expect(component.canCreate()).toBe(false);
  }));

  it('navigates to /frequencia when logged in', fakeAsync(async () => {
    await setup({ uid: 'u1' });
    tick();
    component.onFrequenciaClick();
    expect(router.navigate).toHaveBeenCalledWith(['/frequencia']);
    expect(dialog.open).not.toHaveBeenCalled();
  }));

  it('opens login dialog for guest frequency with frequency context', fakeAsync(async () => {
    await setup(null);
    tick();
    component.onFrequenciaClick();
    expect(dialog.open).toHaveBeenCalledWith(
      LoginRequiredDialogComponent,
      jasmine.objectContaining({
        data: jasmine.objectContaining({
          isFrequencyContext: true,
          actionLabel: 'acessar a frequência',
        }),
      })
    );
  }));

  it('create click navigates to criar-postagem', fakeAsync(async () => {
    await setup({ uid: 'u1' });
    tick();
    component.onCreateClick();
    expect(router.navigate).toHaveBeenCalledWith(['/criar-postagem']);
  }));

  it('notifications shows coming soon', fakeAsync(async () => {
    await setup(null);
    tick();
    component.onNotificationsClick();
    expect(feedback.showComingSoon).toHaveBeenCalled();
  }));
});
