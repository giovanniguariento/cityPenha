import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { HomeService } from '../../../modules/home/services/home.service';
import { FeedbackService } from '../../services/feedback.service';
import { GamificationStateService } from '../../services/gamification-state.service';
import { LoginRequiredDialogComponent } from '../login-required-dialog/login-required-dialog.component';
import { HeaderComponent } from './header.component';

describe('HeaderComponent', () => {
  let component: HeaderComponent;
  let fixture: ComponentFixture<HeaderComponent>;
  let router: Router;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showComingSoon'>>;
  let home: jasmine.SpyObj<Pick<HomeService, 'getMe'>>;
  let gamification: {
    initialized: ReturnType<typeof signal<boolean>>;
    chipLabel: ReturnType<typeof signal<string>>;
    chipAriaLabel: ReturnType<typeof signal<string>>;
    progressBump: ReturnType<typeof signal<number>>;
    levelNumber: ReturnType<typeof signal<number>>;
    currentStreak: ReturnType<typeof signal<number>>;
    coins: ReturnType<typeof signal<number>>;
    hydrateFromMe: jasmine.Spy;
  };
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
          canCreateQrCodes: false,
          xp: 40,
          coins: 120,
        },
        completedMissionsCount: 0,
        daysWithReads: [],
        missions: [],
        badges: [],
        level: { levelNumber: 3, minXp: 0, minCompletedMissions: 0, title: 'Vizinho' },
        levelProgress: null,
      })
    );
    gamification = {
      initialized: signal(!!user),
      chipLabel: signal(user ? 'Nível 3 · 4 · 120' : ''),
      chipAriaLabel: signal(user ? 'Nível 3, Vizinho, sequência de 4 dias, 120 moedas' : ''),
      progressBump: signal(0),
      levelNumber: signal(user ? 3 : 1),
      currentStreak: signal(user ? 4 : 0),
      coins: signal(user ? 120 : 0),
      hydrateFromMe: jasmine.createSpy('hydrateFromMe'),
    };

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([{ path: 'missions', children: [] }]),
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
        { provide: GamificationStateService, useValue: gamification },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('hides create button and progress chip for guests', fakeAsync(async () => {
    await setup(null);
    tick();
    fixture.detectChanges();

    expect(home.getMe).not.toHaveBeenCalled();
    expect(component.canCreate()).toBe(false);
    expect(fixture.nativeElement.querySelector('[aria-label="Criar"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-tour="header-progress-chip"]')).toBeNull();
  }));

  it('renders live progress chip for authenticated user', fakeAsync(async () => {
    await setup({ uid: 'u1' });
    tick();
    fixture.detectChanges();

    const chip = fixture.nativeElement.querySelector(
      '[data-tour="header-progress-chip"]'
    ) as HTMLAnchorElement;
    expect(chip).toBeTruthy();
    expect(chip.textContent).toContain('Nível 3');
    expect(chip.textContent).toContain('4');
    expect(chip.textContent).toContain('120');
    expect(chip.querySelector('[data-testid="progress-chip-streak-icon"]')).toBeTruthy();
    expect(chip.querySelector('[data-testid="progress-chip-coin-icon"]')).toBeTruthy();
    expect(chip.textContent).not.toContain('🔥');
    expect(chip.textContent).not.toContain('🪙');
    expect(chip.getAttribute('aria-label')).toContain('Nível 3');
    expect(chip.getAttribute('aria-label')).toContain('120 moedas');
    expect(chip.getAttribute('href') || chip.getAttribute('ng-reflect-router-link')).toBeTruthy();
  }));

  it('updates chip immediately when GamificationStateService emits new write values', fakeAsync(async () => {
    await setup({ uid: 'u1' });
    tick();
    fixture.detectChanges();

    gamification.levelNumber.set(4);
    gamification.currentStreak.set(5);
    gamification.coins.set(150);
    gamification.chipLabel.set('Nível 4 · 5 · 150');
    gamification.progressBump.set(1);
    fixture.detectChanges();

    const chip = fixture.nativeElement.querySelector(
      '[data-tour="header-progress-chip"]'
    ) as HTMLElement;
    expect(chip.textContent).toContain('Nível 4');
    expect(chip.textContent).toContain('150');
    expect(chip.classList.contains('progress-chip--bump')).toBe(true);
  }));

  it('keeps Em breve teaser on the notifications control', fakeAsync(async () => {
    await setup(null);
    tick();
    fixture.detectChanges();
    const badge = fixture.nativeElement.querySelector(
      '.teaser-control .coming-soon-badge.coming-soon-badge--corner'
    ) as HTMLElement;
    expect(badge).toBeTruthy();
    expect(badge.textContent?.trim()).toBe('Em breve');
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
    TestBed.resetTestingModule();
    home = jasmine.createSpyObj('HomeService', ['getMe']);
    home.getMe.and.returnValue(throwError(() => ({ status: 500 })));
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showComingSoon']);
    currentUser = { uid: 'u1' };
    gamification = {
      initialized: signal(true),
      chipLabel: signal('Nível 1 · 0 · 0'),
      chipAriaLabel: signal('Nível 1'),
      progressBump: signal(0),
      levelNumber: signal(1),
      currentStreak: signal(0),
      coins: signal(0),
      hydrateFromMe: jasmine.createSpy('hydrateFromMe'),
    };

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
        { provide: GamificationStateService, useValue: gamification },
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
          action: 'frequency',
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

  it('notifications shows coming soon with feature label', fakeAsync(async () => {
    await setup(null);
    tick();
    component.onNotificationsClick();
    expect(feedback.showComingSoon).toHaveBeenCalledWith('Notificações');
  }));

  it('exposes Sequência de leitura aria-label on the streak control', fakeAsync(async () => {
    await setup(null);
    tick();
    fixture.detectChanges();
    const btn = fixture.nativeElement.querySelector(
      '[data-tour="header-frequency"]'
    ) as HTMLButtonElement;
    expect(btn.getAttribute('aria-label')).toBe('Sequência de leitura');
  }));
});
