import {
  BadgeApiItem,
  MissionApiItem,
  UserLevelProgressSnapshot,
} from '../interface/home.interface';
import { routeForMissionMetricKey } from './mission-display';

export type NearMissKind = 'mission' | 'level' | 'badge';

export interface NearMissNudge {
  kind: NearMissKind;
  message: string;
  /** Deep-link for the CTA (mission metric route, missions page, or profile). */
  route: string;
}

export interface NearMissInput {
  missions?: ReadonlyArray<MissionApiItem> | null;
  badges?: ReadonlyArray<BadgeApiItem> | null;
  levelProgress?: UserLevelProgressSnapshot | null;
}

function isNearMissMission(m: MissionApiItem): boolean {
  if (m.completed) return false;
  const target = Math.max(0, m.target ?? 0);
  const progress = Math.max(0, m.progress ?? 0);
  if (target <= 0 || progress <= 0 || progress >= target) return false;
  const remaining = target - progress;
  return remaining <= 2 || progress / target >= 0.5;
}

function missionRewardSuffix(m: MissionApiItem): string {
  const coins = m.coinReward ?? 0;
  const xp = m.xpReward ?? 0;
  if (coins > 0) return `(+${coins} moedas)`;
  if (xp > 0) return `(+${xp} XP)`;
  return '';
}

/**
 * Picks the single most motivating near-miss nudge in pt-BR.
 * Priority: closest unfinished mission → level mission blocker → locked badge ≥50%.
 * Returns null when nothing qualifies (never fabricates noise).
 */
export function pickNearMissNudge(input: NearMissInput): NearMissNudge | null {
  const missions = input.missions ?? [];
  const unfinishedNear = missions
    .filter(isNearMissMission)
    .map((m) => ({
      mission: m,
      remaining: Math.max(0, (m.target ?? 0) - (m.progress ?? 0)),
      ratio: (m.progress ?? 0) / Math.max(1, m.target ?? 1),
    }))
    .sort((a, b) => {
      if (a.remaining !== b.remaining) return a.remaining - b.remaining;
      return b.ratio - a.ratio;
    });

  if (unfinishedNear.length > 0) {
    const { mission, remaining } = unfinishedNear[0];
    const reward = missionRewardSuffix(mission);
    const head =
      remaining === 1
        ? `Falta 1 ação para concluir “${mission.title}”`
        : `Faltam ${remaining} ações para concluir “${mission.title}”`;
    return {
      kind: 'mission',
      message: reward ? `${head} ${reward}` : head,
      route: routeForMissionMetricKey(mission.metricKey) || '/missions',
    };
  }

  const lp = input.levelProgress;
  if (lp?.nextLevel != null && lp.xp.requiredForNext != null && lp.missions.requiredForNext != null) {
    const xpMet = lp.xp.current >= lp.xp.requiredForNext;
    const missionsRemaining = Math.max(0, lp.missions.requiredForNext - lp.missions.current);
    if (xpMet && missionsRemaining > 0 && missionsRemaining <= 2) {
      const message =
        missionsRemaining === 1
          ? `Falta 1 missão para o Nível ${lp.nextLevel}`
          : `Faltam ${missionsRemaining} missões para o Nível ${lp.nextLevel}`;
      return { kind: 'level', message, route: '/missions' };
    }
  }

  const badges = (input.badges ?? [])
    .filter((b) => !b.earned)
    .map((b) => {
      const threshold = b.threshold ?? 0;
      const progress = b.progress ?? 0;
      return {
        badge: b,
        threshold,
        progress,
        remaining: Math.max(0, threshold - progress),
        ratio: threshold > 0 ? progress / threshold : 0,
      };
    })
    .filter((b) => b.threshold > 0 && b.progress > 0 && b.ratio >= 0.5 && b.remaining > 0)
    .sort((a, b) => {
      if (a.remaining !== b.remaining) return a.remaining - b.remaining;
      return b.ratio - a.ratio;
    });

  if (badges.length > 0) {
    const { badge, remaining } = badges[0];
    const message =
      remaining === 1
        ? `Falta 1 para a insígnia “${badge.title}”`
        : `Faltam ${remaining} para a insígnia “${badge.title}”`;
    return { kind: 'badge', message, route: '/profile' };
  }

  return null;
}
