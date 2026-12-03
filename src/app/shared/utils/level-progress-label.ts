import { UserLevelProgressSnapshot } from '../interface/home.interface';

/** Band-relative XP fill (0–100) for the explicit XP bar. */
export function xpBandPercent(progress: UserLevelProgressSnapshot | null): number {
  if (!progress?.xp || progress.xp.requiredForNext == null) return progress?.nextLevel == null ? 100 : 0;
  const floor = Number(progress.xp.bandMinXp ?? 0);
  const next = Number(progress.xp.requiredForNext);
  const current = Number(progress.xp.current);
  const span = next - floor;
  if (span <= 0) return current >= next ? 100 : 0;
  const ratio = (current - floor) / span;
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

/** Missions axis fill (0–100). */
export function missionsBandPercent(progress: UserLevelProgressSnapshot | null): number {
  if (!progress?.missions || progress.missions.requiredForNext == null) {
    return progress?.nextLevel == null ? 100 : 0;
  }
  const required = Number(progress.missions.requiredForNext);
  if (required <= 0) return 100;
  const current = Number(progress.missions.current);
  return Math.max(0, Math.min(100, Math.round((current / required) * 100)));
}

function pluralizeMissoes(n: number): string {
  return n === 1 ? '1 missão' : `${n} missões`;
}

/**
 * Human pt-BR blocker / next-step label for level progress.
 */
export function levelNextStepLabel(progress: UserLevelProgressSnapshot | null): string {
  if (!progress) return '';
  if (progress.nextLevel == null) {
    return 'Nível máximo alcançado!';
  }

  const next = progress.nextLevel;
  const xpCurrent = Number(progress.xp.current);
  const xpRequired = Number(progress.xp.requiredForNext ?? 0);
  const missionsCurrent = Number(progress.missions.current);
  const missionsRequired = Number(progress.missions.requiredForNext ?? 0);

  const xpMet = xpCurrent >= xpRequired;
  const missionsMet = missionsRequired <= 0 || missionsCurrent >= missionsRequired;
  const missingXp = Math.max(0, xpRequired - xpCurrent);
  const missingMissions = Math.max(0, missionsRequired - missionsCurrent);

  if (xpMet && !missionsMet) {
    return missingMissions === 1
      ? `Falta 1 missão para o Nível ${next}`
      : `Faltam ${pluralizeMissoes(missingMissions)} para o Nível ${next}`;
  }
  if (!xpMet && missionsMet) {
    return `Faltam ${missingXp} XP para o Nível ${next}`;
  }
  if (!xpMet && !missionsMet) {
    return `Faltam ${missingXp} XP e ${pluralizeMissoes(missingMissions)} para o Nível ${next}`;
  }
  return `Quase lá — requisitos do Nível ${next} cumpridos`;
}
