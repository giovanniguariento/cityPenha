import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { UserStateService } from '../../core/state/user-state.service';
import {
  BadgeApiItem,
  MissionApiItem,
  PublicUser,
  UserMePayload,
} from '../../shared/interface/home.interface';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { ProfilePageHeaderComponent } from '../../shared/components/profile-page-header/profile-page-header.component';
import { AuthService } from '../../shared/services/auth.service';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { OnboardingService } from '../../shared/services/onboarding.service';
import { SeoService } from '../../shared/services/seo.service';
import { HomeService } from '../home/services/home.service';
import { ProfilePage } from './profile.page';

@Component({ selector: 'app-nav', standalone: true, template: '' })
class NavStub {}

@Component({
  selector: 'app-profile-page-header',
  standalone: true,
  template: '<ng-content></ng-content>',
})
class ProfileHeaderStub {}

function mission(partial: Partial<MissionApiItem> & Pick<MissionApiItem, 'id' | 'title'>): MissionApiItem {
  return {
    key: partial.key ?? partial.id,
    description: null,
    target: partial.target ?? 10,
    coinReward: 0,
    xpReward: 0,
    progress: partial.progress ?? 0,
    completed: partial.completed ?? false,
    completedAt: null,
    ...partial,
  };
}

function mePayload(overrides: Partial<UserMePayload> = {}): UserMePayload {
  const user: PublicUser = {
    id: 'user-1',
    email: 'a@test.com',
    name: 'Alice',
    photoUrl: 'https://cdn/avatar.png',
    xp: 120,
    coins: 5,
    canCreatePosts: true,
    canCreateExperiences: false,
    createdAt: '2026-01-15T00:00:00.000Z',
    ...(overrides.user ?? {}),
  };
  return {
    completedMissionsCount: 2,
    daysWithReads: [],
    missions: [mission({ id: 'm1', title: 'Ler 10', progress: 3, target: 10 })],
    badges: [
      {
        id: 'b1',
        key: 'first',
        title: 'Primeira',
        description: null,
        iconUrl: null,
        metricKey: null,
        threshold: null,
        earned: true,
        earnedAt: '2026-01-01T00:00:00.000Z',
        progress: 1,
      },
    ],
    level: { levelNumber: 2, minXp: 0, minCompletedMissions: 0 },
    levelProgress: {
      percentage: 40,
      currentLevel: 2,
      nextLevel: 3,
      xp: { current: 40, requiredForNext: 100 },
      missions: { current: 1, requiredForNext: 3 },
    },
    ...overrides,
    user,
  };
}

describe('ProfilePage', () => {
  let user$: BehaviorSubject<{ uid: string; displayName?: string; photoURL?: string } | null>;
  let home: jasmine.SpyObj<Pick<HomeService, 'getMe'>>;
  let auth: jasmine.SpyObj<Pick<AuthService, 'logout'>>;
  let missionFeedback: jasmine.SpyObj<Pick<MissionFeedbackService, 'seed'>>;
  let onboarding: jasmine.SpyObj<Pick<OnboardingService, 'start'>>;
  let userState: { user$: typeof user$; setUserIdToStorage: jasmine.Spy };
  let router: Router;

  async function setup(opts: {
    fbUser?: { uid: string; displayName?: string; photoURL?: string } | null;
    me?: UserMePayload | 'error' | null;
  } = {}): Promise<{ component: ProfilePage; fixture: ComponentFixture<ProfilePage> }> {
    user$ = new BehaviorSubject(opts.fbUser === undefined ? { uid: 'fb-1', displayName: 'Alice' } : opts.fbUser);
    home = jasmine.createSpyObj('HomeService', ['getMe']);
    auth = jasmine.createSpyObj('AuthService', ['logout']);
    missionFeedback = jasmine.createSpyObj('MissionFeedbackService', ['seed']);
    onboarding = jasmine.createSpyObj('OnboardingService', ['start']);
    userState = {
      user$,
      setUserIdToStorage: jasmine.createSpy('setUserIdToStorage'),
    };

    if (opts.me === 'error') {
      home.getMe.and.returnValue(throwError(() => ({ status: 500 })));
    } else if (opts.me === null) {
      home.getMe.and.returnValue(of(null as unknown as UserMePayload));
    } else {
      home.getMe.and.returnValue(of(opts.me ?? mePayload()));
    }

    await TestBed.configureTestingModule({
      imports: [ProfilePage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: UserStateService, useValue: userState },
        { provide: HomeService, useValue: home },
        { provide: MissionFeedbackService, useValue: missionFeedback },
        { provide: OnboardingService, useValue: onboarding },
        { provide: SeoService, useValue: { setNoIndexPage: jasmine.createSpy('setNoIndexPage') } },
      ],
    })
      .overrideComponent(ProfilePage, {
        remove: { imports: [NavComponent, ProfilePageHeaderComponent] },
        add: { imports: [NavStub, ProfileHeaderStub] },
      })
      .compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    const fixture = TestBed.createComponent(ProfilePage);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    return { component, fixture };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('progressPercent clamps and handles missing target', async () => {
    const { component } = await setup({ fbUser: null });
    expect(component.progressPercent(mission({ id: 'm', title: 'x', target: 0, progress: 5 }))).toBe(0);
    expect(component.progressPercent(mission({ id: 'm', title: 'x', target: 10, progress: 3 }))).toBe(30);
    expect(component.progressPercent(mission({ id: 'm', title: 'x', target: 10, progress: 50 }))).toBe(100);
  });

  it('badge helpers and medalSlots pad to 4 earned badges', async () => {
    const { component } = await setup({ fbUser: null });
    const earned: BadgeApiItem = {
      id: 'b1',
      key: 'k',
      title: 'ouro',
      description: null,
      iconUrl: 'https://cdn/b.png',
      metricKey: null,
      threshold: null,
      earned: true,
      earnedAt: null,
      progress: null,
    };
    component.badges.set([earned, { ...earned, id: 'b2', earned: false }]);
    expect(component.badgeInitial(earned)).toBe('O');
    expect(component.hasBadgeImage(earned)).toBe(true);
    expect(component.isAssetIcon('assets/xp-icon.svg')).toBe(true);
    expect(component.medalSlots().length).toBe(4);
    expect(component.medalSlots()[0]?.id).toBe('b1');
    expect(component.medalSlots()[1]).toBeNull();
  });

  it('loads /user/me, seeds missions, and enables creator posts link when allowed', async () => {
    const { component, fixture } = await setup();
    expect(home.getMe).toHaveBeenCalled();
    expect(missionFeedback.seed).toHaveBeenCalled();
    expect(userState.setUserIdToStorage).toHaveBeenCalledWith('user-1');
    expect(component.canCreatePosts()).toBe(true);
    expect(component.user().name).toBe('Alice');
    expect(component.stats.some((s) => s.label === 'Total de XP' && s.value === '120')).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Minhas postagens');
    expect(fixture.nativeElement.textContent).toContain('Alice');
  });

  it('setTab switches active tab', async () => {
    const { component } = await setup();
    component.setTab('missoes');
    expect(component.activeTab()).toBe('missoes');
  });

  it('logout clears auth and navigates home', async () => {
    const { component } = await setup();
    component.logout();
    expect(auth.logout).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/home']);
  });

  it('replayTour starts onboarding', async () => {
    const { component } = await setup();
    component.replayTour();
    expect(onboarding.start).toHaveBeenCalled();
  });

  it('surfaces apiError when getMe fails', async () => {
    const { component } = await setup({ me: 'error' });
    expect(component.apiError()).toContain('Não foi possível carregar os dados do perfil.');
  });
});
