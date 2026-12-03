import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { BehaviorSubject, of } from 'rxjs';
import { AuthService } from './auth.service';
import { HomeService } from '../../modules/home/services/home.service';
import { GamificationStateService } from './gamification-state.service';
import { BadgeApiItem, UserMePayload } from '../interface/home.interface';

function badge(partial: Partial<BadgeApiItem> & Pick<BadgeApiItem, 'key' | 'earned'>): BadgeApiItem {
  return {
    id: partial.id ?? partial.key,
    title: partial.title ?? partial.key,
    description: partial.description ?? null,
    iconUrl: partial.iconUrl ?? null,
    metricKey: null,
    threshold: null,
    earnedAt: partial.earned ? new Date().toISOString() : null,
    progress: partial.progress ?? null,
    ...partial,
  };
}

function mePayload(overrides?: Partial<UserMePayload>): UserMePayload {
  return {
    user: {
      id: 'u1',
      email: 'a@test.com',
      name: 'Alice',
      xp: 40,
      coins: 10,
      ...(overrides?.user ?? {}),
    },
    completedMissionsCount: 0,
    daysWithReads: ['2026-11-30', '2026-12-01'],
    missions: [],
    badges: [badge({ key: 'first', earned: true, title: 'Primeiros passos' })],
    level: {
      levelNumber: 1,
      minXp: 0,
      minCompletedMissions: 0,
      title: 'Iniciante',
      iconUrl: null,
    },
    levelProgress: null,
    ...overrides,
  };
}

describe('GamificationStateService', () => {
  let service: GamificationStateService;
  const user$ = new BehaviorSubject<{ uid: string } | null>(null);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        GamificationStateService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: AuthService, useValue: { user$ } },
        {
          provide: HomeService,
          useValue: {
            getMe: () => of(mePayload()),
            getFrequency: () => of({ daysWithReads: [], today: '2026-12-01', currentStreak: 2 }),
          },
        },
      ],
    });
    service = TestBed.inject(GamificationStateService);
  });

  afterEach(() => {
    user$.next(null);
    service.clear();
  });

  it('hydrateFromMe sets state with zero celebration side effects', () => {
    const bumpBefore = service.progressBump();
    service.hydrateFromMe(mePayload(), 3);
    expect(service.initialized()).toBe(true);
    expect(service.xp()).toBe(40);
    expect(service.coins()).toBe(10);
    expect(service.levelNumber()).toBe(1);
    expect(service.levelTitle()).toBe('Iniciante');
    expect(service.currentStreak()).toBe(3);
    expect(service.earnedBadgeKeys().has('first')).toBe(true);
    expect(service.progressBump()).toBe(bumpBefore);
    expect(service.chipLabel()).toBe('Nível 1 · 3 · 10');
    expect(service.chipLabel()).not.toContain('🔥');
    expect(service.chipLabel()).not.toContain('🪙');
    expect(service.chipAriaLabel()).toContain('sequência de 3 dias');
    expect(service.chipAriaLabel()).toContain('10 moedas');
  });

  it('applyWriteSnapshot updates live xp/coins/level/streak and detects level-up once', () => {
    service.hydrateFromMe(mePayload(), 2);
    const first = service.applyWriteSnapshot({
      user: { id: 'u1', xp: 120, coins: 25 },
      level: {
        levelNumber: 2,
        minXp: 100,
        minCompletedMissions: 0,
        title: 'Explorador',
        iconUrl: '/lvl2.png',
      },
      currentStreak: 4,
      rewards: [{ source: 'LEVEL_UP:2', reason: 'granted', xpDelta: 20, coinsDelta: 5 }],
      badges: [badge({ key: 'first', earned: true })],
    });

    expect(service.xp()).toBe(120);
    expect(service.coins()).toBe(25);
    expect(service.levelNumber()).toBe(2);
    expect(service.currentStreak()).toBe(4);
    expect(first.leveledUp).toBe(true);
    expect(first.previousLevelNumber).toBe(1);
    expect(first.newLevelNumber).toBe(2);
    expect(first.levelUpBonusXp).toBe(20);
    expect(first.levelUpBonusCoins).toBe(5);
    expect(service.progressBump()).toBeGreaterThan(0);

    const second = service.applyWriteSnapshot({
      user: { id: 'u1', xp: 130, coins: 25 },
      level: {
        levelNumber: 2,
        minXp: 100,
        minCompletedMissions: 0,
        title: 'Explorador',
        iconUrl: '/lvl2.png',
      },
      badges: [badge({ key: 'first', earned: true })],
    });
    expect(second.leveledUp).toBe(false);
  });

  it('detects newly earned badge once and ignores already-earned', () => {
    service.hydrateFromMe(mePayload());
    const first = service.applyWriteSnapshot({
      badges: [
        badge({ key: 'first', earned: true }),
        badge({ key: 'constancia', earned: true, title: 'Constância', description: '7 dias' }),
      ],
    });
    expect(first.newBadges.length).toBe(1);
    expect(first.newBadges[0].key).toBe('constancia');

    const second = service.applyWriteSnapshot({
      badges: [
        badge({ key: 'first', earned: true }),
        badge({ key: 'constancia', earned: true, title: 'Constância' }),
      ],
    });
    expect(second.newBadges.length).toBe(0);
  });

  it('clear resets state on logout', () => {
    service.hydrateFromMe(mePayload(), 5);
    service.clear();
    expect(service.initialized()).toBe(false);
    expect(service.xp()).toBe(0);
    expect(service.coins()).toBe(0);
    expect(service.currentStreak()).toBe(0);
    expect(service.earnedBadgeKeys().size).toBe(0);
  });
});
