import {
  levelNextStepLabel,
  missionsBandPercent,
  xpBandPercent,
} from './level-progress-label';
import { UserLevelProgressSnapshot } from '../interface/home.interface';

function progress(
  partial: Partial<UserLevelProgressSnapshot> &
    Pick<UserLevelProgressSnapshot, 'currentLevel' | 'nextLevel'>
): UserLevelProgressSnapshot {
  return {
    percentage: partial.percentage ?? 0,
    xp: partial.xp ?? { current: 0, requiredForNext: 100, bandMinXp: 0 },
    missions: partial.missions ?? { current: 0, requiredForNext: 2 },
    ...partial,
  };
}

describe('level-progress-label', () => {
  it('computes band-relative XP fill from bandMinXp', () => {
    expect(
      xpBandPercent(
        progress({
          currentLevel: 2,
          nextLevel: 3,
          xp: { current: 100, requiredForNext: 300, bandMinXp: 100 },
        })
      )
    ).toBe(0);
    expect(
      xpBandPercent(
        progress({
          currentLevel: 2,
          nextLevel: 3,
          xp: { current: 200, requiredForNext: 300, bandMinXp: 100 },
        })
      )
    ).toBe(50);
  });

  it('computes missions fill and treats requiredForNext <= 0 as complete', () => {
    expect(
      missionsBandPercent(
        progress({
          currentLevel: 1,
          nextLevel: 2,
          missions: { current: 1, requiredForNext: 2 },
        })
      )
    ).toBe(50);
    expect(
      missionsBandPercent(
        progress({
          currentLevel: 1,
          nextLevel: 2,
          missions: { current: 0, requiredForNext: 0 },
        })
      )
    ).toBe(100);
  });

  it('builds blocker labels for XP-only, missions-only, both, and max level', () => {
    expect(
      levelNextStepLabel(
        progress({
          currentLevel: 2,
          nextLevel: 3,
          xp: { current: 300, requiredForNext: 300, bandMinXp: 100 },
          missions: { current: 1, requiredForNext: 2 },
        })
      )
    ).toBe('Falta 1 missão para o Nível 3');

    expect(
      levelNextStepLabel(
        progress({
          currentLevel: 2,
          nextLevel: 3,
          xp: { current: 150, requiredForNext: 300, bandMinXp: 100 },
          missions: { current: 2, requiredForNext: 2 },
        })
      )
    ).toBe('Faltam 150 XP para o Nível 3');

    expect(
      levelNextStepLabel(
        progress({
          currentLevel: 2,
          nextLevel: 3,
          xp: { current: 150, requiredForNext: 300, bandMinXp: 100 },
          missions: { current: 0, requiredForNext: 2 },
        })
      )
    ).toBe('Faltam 150 XP e 2 missões para o Nível 3');

    expect(
      levelNextStepLabel(
        progress({
          currentLevel: 5,
          nextLevel: null,
          xp: { current: 999, requiredForNext: null, bandMinXp: 500 },
          missions: { current: 10, requiredForNext: null },
        })
      )
    ).toBe('Nível máximo alcançado!');
  });
});
