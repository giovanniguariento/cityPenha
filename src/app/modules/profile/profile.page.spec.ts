import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { UserStateService } from '../../core/state/user-state.service';
import {
  BadgeApiItem,
  MissionApiItem,
  PublicUser,
  UserLedgerItem,
  UserLedgerPage,
  UserMePayload,
} from '../../shared/interface/home.interface';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { ProfilePageHeaderComponent } from '../../shared/components/profile-page-header/profile-page-header.component';
import { AuthService } from '../../shared/services/auth.service';
import { FeedbackService } from '../../shared/services/feedback.service';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { OnboardingService } from '../../shared/services/onboarding.service';
import { SeoService } from '../../shared/services/seo.service';
import { HomeService } from '../home/services/home.service';
import { BadgeDetailDialogComponent } from './badge-detail-dialog/badge-detail-dialog.component';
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
    iconUrl: null,
    category: null,
    metricKey: partial.metricKey ?? 'total_reads',
    target: partial.target ?? 10,
    coinReward: 0,
    xpReward: 0,
    progress: partial.progress ?? 0,
    completed: partial.completed ?? false,
    completedAt: null,
    isReversible: false,
    startsAt: null,
    endsAt: null,
    ...partial,
  };
}

function badge(partial: Partial<BadgeApiItem> & Pick<BadgeApiItem, 'id' | 'title'>): BadgeApiItem {
  return {
    key: partial.key ?? partial.id,
    description: null,
    iconUrl: null,
    metricKey: 'total_reads',
    threshold: 10,
    earned: false,
    earnedAt: null,
    progress: 0,
    ...partial,
  };
}

function ledgerItem(partial: Partial<UserLedgerItem> & Pick<UserLedgerItem, 'id'>): UserLedgerItem {
  return {
    source: 'READ_XP:42',
    label: 'Leitura de matéria',
    xpDelta: 10,
    coinsDelta: 0,
    reason: 'granted',
    createdAt: '2026-12-01T15:30:00.000Z',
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
    canCreateQrCodes: false,
    createdAt: '2026-01-15T00:00:00.000Z',
    ...(overrides.user ?? {}),
  };
  return {
    completedMissionsCount: 2,
    daysWithReads: [],
    missions: [mission({ id: 'm1', title: 'Ler 10', progress: 3, target: 10, xpReward: 20, coinReward: 50 })],
    badges: [
      badge({
        id: 'b1',
        title: 'Primeira',
        earned: true,
        earnedAt: '2026-01-01T00:00:00.000Z',
        progress: 1,
        threshold: 1,
      }),
    ],
    level: { levelNumber: 2, minXp: 0, minCompletedMissions: 0 },
    levelProgress: {
      percentage: 40,
      currentLevel: 2,
      nextLevel: 3,
      xp: { current: 40, requiredForNext: 100, bandMinXp: 0 },
      missions: { current: 1, requiredForNext: 3 },
    },
    ...overrides,
    user,
  };
}

describe('ProfilePage', () => {
  let user$: BehaviorSubject<{ uid: string; displayName?: string; photoURL?: string } | null>;
  let home: jasmine.SpyObj<Pick<HomeService, 'getMe' | 'getMyLedger'>>;
  let auth: jasmine.SpyObj<Pick<AuthService, 'logout'>>;
  let missionFeedback: jasmine.SpyObj<Pick<MissionFeedbackService, 'seed'>>;
  let onboarding: jasmine.SpyObj<Pick<OnboardingService, 'start'>>;
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showComingSoon' | 'showSuccess' | 'showError'>>;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let userState: { user$: typeof user$; setUserIdToStorage: jasmine.Spy };
  let router: Router;

  async function setup(opts: {
    fbUser?: { uid: string; displayName?: string; photoURL?: string } | null;
    me?: UserMePayload | 'error' | null;
  } = {}): Promise<{ component: ProfilePage; fixture: ComponentFixture<ProfilePage> }> {
    user$ = new BehaviorSubject(opts.fbUser === undefined ? { uid: 'fb-1', displayName: 'Alice' } : opts.fbUser);
    home = jasmine.createSpyObj('HomeService', ['getMe', 'getMyLedger']);
    home.getMyLedger.and.returnValue(of({ items: [], nextCursor: null }));
    auth = jasmine.createSpyObj('AuthService', ['logout']);
    missionFeedback = jasmine.createSpyObj('MissionFeedbackService', ['seed']);
    onboarding = jasmine.createSpyObj('OnboardingService', ['start']);
    feedback = jasmine.createSpyObj('FeedbackService', [
      'showComingSoon',
      'showSuccess',
      'showError',
    ]);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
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
        { provide: FeedbackService, useValue: feedback },
        { provide: MatDialog, useValue: dialog },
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

  it('starts levelProgress at 0 (no fake 60%) before /user/me arrives', async () => {
    const delayed = new BehaviorSubject<UserMePayload | null>(null);
    user$ = new BehaviorSubject<{ uid: string; displayName?: string } | null>({
      uid: 'fb-1',
      displayName: 'Alice',
    });
    home = jasmine.createSpyObj('HomeService', ['getMe']);
    home.getMe.and.returnValue(delayed.asObservable() as never);
    auth = jasmine.createSpyObj('AuthService', ['logout']);
    missionFeedback = jasmine.createSpyObj('MissionFeedbackService', ['seed']);
    onboarding = jasmine.createSpyObj('OnboardingService', ['start']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showComingSoon', 'showSuccess', 'showError']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [ProfilePage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        {
          provide: UserStateService,
          useValue: { user$, setUserIdToStorage: jasmine.createSpy('setUserIdToStorage') },
        },
        { provide: HomeService, useValue: home },
        { provide: MissionFeedbackService, useValue: missionFeedback },
        { provide: OnboardingService, useValue: onboarding },
        { provide: FeedbackService, useValue: feedback },
        { provide: MatDialog, useValue: dialog },
        { provide: SeoService, useValue: { setNoIndexPage: jasmine.createSpy('setNoIndexPage') } },
      ],
    })
      .overrideComponent(ProfilePage, {
        remove: { imports: [NavComponent, ProfilePageHeaderComponent] },
        add: { imports: [NavStub, ProfileHeaderStub] },
      })
      .compileComponents();

    const fixture = TestBed.createComponent(ProfilePage);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.levelProgress()).toBe(0);
  });

  it('renders XP and Missões bars plus blocker when XP is met but missions are short', async () => {
    const { fixture, component } = await setup({
      me: mePayload({
        levelProgress: {
          percentage: 50,
          currentLevel: 2,
          nextLevel: 3,
          xp: { current: 300, requiredForNext: 300, bandMinXp: 100 },
          missions: { current: 1, requiredForNext: 2 },
        },
      }),
    });
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('XP 300/300');
    expect(text).toContain('Missões 1/2');
    expect(component.levelNextStep()).toBe('Falta 1 missão para o Nível 3');
    expect(text).toContain('Falta 1 missão para o Nível 3');
  });

  it('shows XP-short, both-short, and max-level blocker labels', async () => {
    const { component, fixture } = await setup();

    component.levelProgressDetail.set({
      percentage: 25,
      currentLevel: 2,
      nextLevel: 3,
      xp: { current: 150, requiredForNext: 300, bandMinXp: 100 },
      missions: { current: 2, requiredForNext: 2 },
    });
    expect(component.levelNextStep()).toBe('Faltam 150 XP para o Nível 3');

    component.levelProgressDetail.set({
      percentage: 20,
      currentLevel: 2,
      nextLevel: 3,
      xp: { current: 150, requiredForNext: 300, bandMinXp: 100 },
      missions: { current: 0, requiredForNext: 2 },
    });
    expect(component.levelNextStep()).toBe('Faltam 150 XP e 2 missões para o Nível 3');

    component.levelProgressDetail.set({
      percentage: 100,
      currentLevel: 5,
      nextLevel: null,
      xp: { current: 999, requiredForNext: null, bandMinXp: 500 },
      missions: { current: 10, requiredForNext: null },
    });
    fixture.detectChanges();
    expect(component.levelNextStep()).toBe('Nível máximo alcançado!');
    expect(component.showLevelBars()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Nível máximo alcançado!');
  });

  it('progressPercent clamps and handles missing target', async () => {
    const { component } = await setup({ fbUser: null });
    expect(component.progressPercent(mission({ id: 'm', title: 'x', target: 0, progress: 5 }))).toBe(0);
    expect(component.progressPercent(mission({ id: 'm', title: 'x', target: 10, progress: 3 }))).toBe(30);
    expect(component.progressPercent(mission({ id: 'm', title: 'x', target: 10, progress: 50 }))).toBe(100);
  });

  it('shows earned and locked badges with locked progress and preserves Editar Em breve', async () => {
    const { component, fixture } = await setup({
      me: mePayload({
        badges: [
          badge({ id: 'earned', title: 'Ouro', earned: true, progress: 10, threshold: 10 }),
          badge({ id: 'near', title: 'Prata', earned: false, progress: 8, threshold: 10 }),
          badge({ id: 'far', title: 'Bronze', earned: false, progress: 1, threshold: 10 }),
        ],
      }),
    });
    fixture.detectChanges();
    const slots = component.medalSlots();
    expect(slots.map((b) => b.id)).toEqual(['earned', 'near', 'far']);
    const locked = fixture.nativeElement.querySelectorAll('.medal-slot--locked');
    expect(locked.length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('8/10');
    expect(fixture.nativeElement.textContent).toContain('Editar');
    expect(fixture.nativeElement.textContent).toContain('Em breve');

    component.openBadgeDetail(slots[0]);
    expect(dialog.open).toHaveBeenCalledWith(
      BadgeDetailDialogComponent,
      jasmine.objectContaining({ data: jasmine.objectContaining({ badge: slots[0] }) })
    );
  });

  it('renders mission stakes, reversible note and countdown on Missões tab', async () => {
    const { component, fixture } = await setup({
      me: mePayload({
        missions: [
          mission({
            id: 'm-active',
            title: 'Curtir',
            metricKey: 'total_likes',
            progress: 2,
            target: 5,
            xpReward: 20,
            coinReward: 40,
            isReversible: true,
            endsAt: '2099-12-31T23:59:59.000Z',
          }),
          mission({
            id: 'm-done',
            title: 'Ler',
            metricKey: 'total_reads',
            progress: 3,
            target: 3,
            completed: true,
            completedAt: '2026-12-01T12:00:00.000Z',
            xpReward: 10,
          }),
        ],
      }),
    });
    component.setTab('missoes');
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('2/5');
    expect(text).toContain('+20 XP');
    expect(text).toContain('+40 moedas');
    expect(text).toContain('Reversível se desfazer a ação');
    expect(text).toContain('Concluída em');
    expect(text).toMatch(/Termina em \d+ dias|Termina hoje|Termina em 1 dia/);
  });

  it('loads /user/me, seeds missions, and enables creator posts link when allowed', async () => {
    const { component, fixture } = await setup();
    expect(home.getMe).toHaveBeenCalled();
    expect(missionFeedback.seed).toHaveBeenCalled();
    expect(userState.setUserIdToStorage).toHaveBeenCalledWith('user-1');
    expect(component.canCreatePosts()).toBe(true);
    expect(component.user().name).toBe('Alice');
    expect(component.stats.some((s) => s.label === 'Total de XP' && s.value === '120')).toBe(true);
    expect(component.stats.some((s) => s.label === 'Moedas' && s.icon === 'assets/coin-icon.svg')).toBe(true);
    expect(
      component.stats.some((s) => s.label === 'Membro desde' && s.icon === 'assets/calendar-icon.svg')
    ).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Minhas postagens');
    expect(fixture.nativeElement.textContent).toContain('Alice');
    expect(fixture.nativeElement.textContent).not.toContain('🪙');
    expect(fixture.nativeElement.textContent).not.toContain('📅');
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

  it('Compartilhar falls back to clipboard copy with success toast', async () => {
    const { component } = await setup();
    const writeText = jasmine.createSpy('writeText').and.resolveTo(undefined);
    const nav = navigator as Navigator & {
      clipboard?: Clipboard;
      share?: (data?: ShareData) => Promise<void>;
    };
    const previousClipboard = nav.clipboard;
    const previousShare = nav.share;
    Object.defineProperty(nav, 'clipboard', {
      configurable: true,
      value: { writeText } as Pick<Clipboard, 'writeText'>,
    });
    Object.defineProperty(nav, 'share', {
      configurable: true,
      value: undefined,
    });

    try {
      await component.onShareClick();
      expect(writeText).toHaveBeenCalled();
      expect(feedback.showSuccess).toHaveBeenCalledWith('Link copiado!');
    } finally {
      Object.defineProperty(nav, 'clipboard', {
        configurable: true,
        value: previousClipboard,
      });
      Object.defineProperty(nav, 'share', {
        configurable: true,
        value: previousShare,
      });
    }
  });

  it('Configurações triggers coming-soon feedback instead of a dead click', async () => {
    const { component } = await setup();
    component.onSettingsClick();
    expect(feedback.showComingSoon).toHaveBeenCalledWith('Configurações');
  });

  it('surfaces apiError when getMe fails', async () => {
    const { component } = await setup({ me: 'error' });
    expect(component.apiError()).toContain('Não foi possível carregar os dados do perfil.');
  });

  it('renders the profile body with an initials fallback when photoUrl is empty', async () => {
    const { component, fixture } = await setup({
      fbUser: { uid: 'fb-1', displayName: 'Alice' },
      me: mePayload({ user: { name: 'Alice Souza', photoUrl: '' } as PublicUser }),
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(component.user().avatarUrl).toBe('');
    expect(el.querySelector('.profile-container')).not.toBeNull();
    expect(el.querySelector('.profile-container h1')?.textContent?.trim()).toBe('Alice Souza');
    expect(el.querySelector('.avatar-inner img')).toBeNull();
    expect(el.querySelector('.avatar-fallback')?.textContent?.trim()).toBe('AS');
  });

  it('renders the profile body when photoUrl is null (and the Firebase user has no photo)', async () => {
    const { fixture } = await setup({
      fbUser: { uid: 'fb-1', displayName: 'Bob' },
      me: mePayload({ user: { name: 'Bob', photoUrl: null } as unknown as PublicUser }),
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.profile-container')).not.toBeNull();
    expect(el.querySelector('.profile-container h1')?.textContent?.trim()).toBe('Bob');
    expect(el.querySelector('.avatar-inner img')).toBeNull();
    expect(el.querySelector('.avatar-fallback')?.textContent?.trim()).toBe('B');
  });

  it('still renders the avatar image when photoUrl is present', async () => {
    const { fixture } = await setup();
    fixture.detectChanges();
    const img = fixture.nativeElement.querySelector('.avatar-inner img') as HTMLImageElement | null;

    expect(img?.getAttribute('src')).toBe('https://cdn/avatar.png');
    expect(fixture.nativeElement.querySelector('.avatar-fallback')).toBeNull();
  });

  describe('Extrato tab (P1-09)', () => {
    function root(fixture: ComponentFixture<ProfilePage>): HTMLElement {
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('does not request the ledger until the Extrato tab is activated', async () => {
      const { component, fixture } = await setup();
      fixture.detectChanges();
      expect(home.getMyLedger).not.toHaveBeenCalled();

      component.setTab('missoes');
      component.setTab('loja');
      expect(home.getMyLedger).not.toHaveBeenCalled();

      component.setTab('extrato');
      expect(home.getMyLedger).toHaveBeenCalledOnceWith({ limit: 20 });
    });

    it('loads only once across re-activations of the tab', async () => {
      const { component } = await setup();
      component.setTab('extrato');
      component.setTab('geral');
      component.setTab('extrato');
      expect(home.getMyLedger).toHaveBeenCalledTimes(1);
    });

    it('renders granted rows with +XP/+moedas and revoked rows with negative styling and pt-BR date', async () => {
      const page: UserLedgerPage = {
        items: [
          ledgerItem({ id: 'l1', label: 'Leitura de matéria', xpDelta: 10, coinsDelta: 0 }),
          ledgerItem({ id: 'l2', label: 'Missão concluída', xpDelta: 20, coinsDelta: 50, source: 'MISSION:1' }),
          ledgerItem({
            id: 'l3',
            label: 'Missão revertida',
            xpDelta: -20,
            coinsDelta: -50,
            reason: 'revoked',
            source: 'MISSION:1',
          }),
        ],
        nextCursor: null,
      };
      const { component, fixture } = await setup();
      home.getMyLedger.and.returnValue(of(page));
      component.setTab('extrato');
      const el = root(fixture);

      const rows = Array.from(el.querySelectorAll('[data-testid="ledger-item"]')) as HTMLElement[];
      expect(rows.length).toBe(3);
      expect(rows[0].textContent).toContain('Leitura de matéria');
      expect(rows[0].textContent).toContain('+10 XP');
      expect(rows[0].textContent).not.toContain('moeda');
      expect(rows[0].classList.contains('ledger-item--negative')).toBe(false);
      expect(rows[1].textContent).toContain('+20 XP');
      expect(rows[1].textContent).toContain('+50 moedas');
      expect(rows[2].classList.contains('ledger-item--negative')).toBe(true);
      expect(rows[2].textContent).toContain('−20 XP');
      expect(rows[2].textContent).toContain('−50 moedas');
      expect(rows[2].textContent).toContain('Revertido');
      expect(rows[0].querySelector('time')?.textContent).toMatch(/^\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/);
      expect((el.textContent ?? '').toLowerCase()).not.toContain('pontos');
    });

    it('shows the empty state when there are no movements', async () => {
      const { component, fixture } = await setup();
      component.setTab('extrato');
      const el = root(fixture);
      expect(el.querySelector('[data-testid="ledger-empty"]')?.textContent).toContain(
        'Nenhuma movimentação registrada ainda'
      );
      expect(el.querySelector('[data-testid="ledger-more"]')).toBeNull();
    });

    it('shows an error with retry that reloads and recovers', async () => {
      const { component, fixture } = await setup();
      home.getMyLedger.and.returnValue(throwError(() => ({ status: 500 })));
      component.setTab('extrato');
      let el = root(fixture);
      expect(el.querySelector('[role="alert"]')?.textContent).toContain(
        'Não foi possível carregar o extrato.'
      );
      expect(el.querySelector('[data-testid="ledger-empty"]')).toBeNull();

      home.getMyLedger.and.returnValue(of({ items: [ledgerItem({ id: 'ok' })], nextCursor: null }));
      (el.querySelector('[data-testid="ledger-retry"]') as HTMLButtonElement).click();
      el = root(fixture);

      expect(home.getMyLedger).toHaveBeenCalledTimes(2);
      expect(el.querySelectorAll('[data-testid="ledger-item"]').length).toBe(1);
      expect(el.querySelector('[role="alert"]')).toBeNull();
      expect(component.ledgerError()).toBeNull();
    });

    it('paginates with "Carregar mais" using nextCursor and hides the button on the last page', async () => {
      const { component, fixture } = await setup();
      home.getMyLedger.and.returnValues(
        of({ items: [ledgerItem({ id: 'a' })], nextCursor: 'cursor-2' }),
        of({ items: [ledgerItem({ id: 'b', label: 'Segunda página' })], nextCursor: null })
      );
      component.setTab('extrato');
      let el = root(fixture);
      expect(el.querySelectorAll('[data-testid="ledger-item"]').length).toBe(1);

      (el.querySelector('[data-testid="ledger-more"]') as HTMLButtonElement).click();
      el = root(fixture);

      expect(home.getMyLedger.calls.mostRecent().args[0]).toEqual({ limit: 20, cursor: 'cursor-2' });
      expect(el.querySelectorAll('[data-testid="ledger-item"]').length).toBe(2);
      expect(el.textContent).toContain('Segunda página');
      expect(el.querySelector('[data-testid="ledger-more"]')).toBeNull();
    });

    it('keeps loaded rows and offers retry when loading more fails', async () => {
      const { component, fixture } = await setup();
      home.getMyLedger.and.returnValues(
        of({ items: [ledgerItem({ id: 'a' })], nextCursor: 'cursor-2' }),
        throwError(() => ({ status: 500 })),
        of({ items: [ledgerItem({ id: 'b' })], nextCursor: null })
      );
      component.setTab('extrato');
      let el = root(fixture);
      (el.querySelector('[data-testid="ledger-more"]') as HTMLButtonElement).click();
      el = root(fixture);

      expect(el.querySelectorAll('[data-testid="ledger-item"]').length).toBe(1);
      expect(el.querySelector('[role="alert"]')).not.toBeNull();

      (el.querySelector('[data-testid="ledger-retry"]') as HTMLButtonElement).click();
      el = root(fixture);
      expect(home.getMyLedger.calls.mostRecent().args[0]).toEqual({ limit: 20, cursor: 'cursor-2' });
      expect(el.querySelectorAll('[data-testid="ledger-item"]').length).toBe(2);
    });

    it('keeps "Loja em breve" intact alongside the Extrato tab', async () => {
      const { component, fixture } = await setup();
      const tabs = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('.profile-tabs .tab')
      ).map((t) => t.textContent?.trim());
      expect(tabs).toEqual(['Geral', 'Missões', 'Extrato', 'Loja']);

      component.setTab('loja');
      expect(root(fixture).textContent).toContain('Loja em breve.');
      expect(home.getMyLedger).not.toHaveBeenCalled();
    });

    it('keeps profile tabs on a single non-wrapping scroll row (no clipped first pill)', async () => {
      const { fixture } = await setup();
      const nav = (fixture.nativeElement as HTMLElement).querySelector(
        '.profile-tabs'
      ) as HTMLElement;
      expect(nav).not.toBeNull();
      const style = getComputedStyle(nav);
      expect(style.display).toBe('flex');
      expect(style.flexWrap === 'nowrap' || style.flexWrap === '' || style.flexWrap === 'nowrap').toBeTrue();
      expect(['auto', 'scroll', 'overlay'].some((v) => style.overflowX.includes(v))).toBeTrue();
      const first = nav.querySelector('.tab') as HTMLElement;
      expect(first.textContent?.trim()).toBe('Geral');
      expect(getComputedStyle(first).flexShrink).toBe('0');
    });

    it('help button links to /como-funciona and settings keep Em breve', async () => {
      const { fixture } = await setup();
      const el = root(fixture);
      const help = el.querySelector('a[aria-label="Como funciona"]') as HTMLAnchorElement;
      expect(help.getAttribute('href')).toBe('/como-funciona');
      const settings = el.querySelector('button[aria-label="Configurações (em breve)"]');
      expect(settings?.textContent).toContain('Em breve');
    });
  });
});
