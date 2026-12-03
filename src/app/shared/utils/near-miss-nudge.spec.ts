import { BadgeApiItem, MissionApiItem, UserLevelProgressSnapshot } from '../interface/home.interface';
import { pickNearMissNudge } from './near-miss-nudge';

function mission(overrides: Partial<MissionApiItem> = {}): MissionApiItem {
  return {
    id: 'm1',
    key: 'like_10',
    title: 'Curtidor',
    description: null,
    target: 10,
    coinReward: 50,
    xpReward: 0,
    progress: 9,
    completed: false,
    completedAt: null,
    metricKey: 'total_likes',
    ...overrides,
  };
}

function badge(overrides: Partial<BadgeApiItem> = {}): BadgeApiItem {
  return {
    id: 'b1',
    key: 'reads_25',
    title: 'Leitor ávido',
    description: null,
    iconUrl: null,
    metricKey: 'total_reads',
    threshold: 25,
    earned: false,
    earnedAt: null,
    progress: 18,
    ...overrides,
  };
}

function levelProgress(overrides: Partial<UserLevelProgressSnapshot> = {}): UserLevelProgressSnapshot {
  return {
    percentage: 75,
    currentLevel: 2,
    nextLevel: 3,
    xp: { current: 500, requiredForNext: 500 },
    missions: { current: 1, requiredForNext: 2 },
    ...overrides,
  };
}

describe('pickNearMissNudge (P1-04)', () => {
  it('prioritizes the closest unfinished mission with exact reward stakes', () => {
    const nudge = pickNearMissNudge({
      missions: [
        mission({ id: 'far', title: 'Longe', progress: 5, target: 10, coinReward: 10 }),
        mission({ id: 'close', title: 'Curtidor', progress: 9, target: 10, coinReward: 50 }),
      ],
      badges: [badge()],
      levelProgress: levelProgress(),
    });

    expect(nudge).toEqual({
      kind: 'mission',
      message: 'Falta 1 ação para concluir “Curtidor” (+50 moedas)',
      route: '/home',
    });
  });

  it('uses +XP when the mission has no coin reward', () => {
    const nudge = pickNearMissNudge({
      missions: [mission({ coinReward: 0, xpReward: 20, progress: 8, target: 10 })],
    });
    expect(nudge?.message).toBe('Faltam 2 ações para concluir “Curtidor” (+20 XP)');
  });

  it('falls back to the level mission blocker when XP is met and remainingMissions ≤ 2', () => {
    const nudge = pickNearMissNudge({
      missions: [mission({ progress: 0, target: 10 })],
      levelProgress: levelProgress({
        xp: { current: 500, requiredForNext: 500 },
        missions: { current: 1, requiredForNext: 2 },
        nextLevel: 3,
      }),
    });
    expect(nudge).toEqual({
      kind: 'level',
      message: 'Falta 1 missão para o Nível 3',
      route: '/missions',
    });
  });

  it('falls back to the closest locked badge at ≥50% progress', () => {
    const nudge = pickNearMissNudge({
      missions: [mission({ progress: 0, target: 10 })],
      badges: [
        badge({ title: 'Leitor ávido', progress: 18, threshold: 25 }),
        badge({ id: 'b2', title: 'Social', progress: 1, threshold: 10 }),
      ],
      levelProgress: levelProgress({
        xp: { current: 100, requiredForNext: 500 },
        missions: { current: 0, requiredForNext: 2 },
      }),
    });
    expect(nudge).toEqual({
      kind: 'badge',
      message: 'Faltam 7 para a insígnia “Leitor ávido”',
      route: '/profile',
    });
  });

  it('returns null when nothing qualifies', () => {
    expect(
      pickNearMissNudge({
        missions: [mission({ progress: 0, target: 10 })],
        badges: [badge({ progress: 2, threshold: 25 })],
        levelProgress: levelProgress({
          xp: { current: 100, requiredForNext: 500 },
          missions: { current: 0, requiredForNext: 5 },
        }),
      })
    ).toBeNull();

    expect(pickNearMissNudge({})).toBeNull();
  });
});
