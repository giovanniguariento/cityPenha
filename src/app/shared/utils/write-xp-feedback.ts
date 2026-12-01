import { ReadPostResult } from '../interface/home.interface';
import { readRewardPoints, shouldShowReadReward } from './read-reward';

/** Prefixos de `rewards[].source` que disparam toast de XP por comentário. */
export const COMMENT_XP_SOURCE_PREFIXES = ['COMMENT_XP', 'EXPERIENCE_COMMENT_XP'] as const;

/** Prefixos de XP em ações de experiência. */
export const EXPERIENCE_LIKE_XP_PREFIX = 'EXPERIENCE_LIKE_XP';
export const EXPERIENCE_SHARE_XP_PREFIX = 'EXPERIENCE_SHARE_XP';

/** Shape mínimo de reward nas respostas de write (APIs tipam `reason`/`source` de formas distintas). */
export type RewardLike = {
  source?: string;
  reason?: string;
  xpDelta: number;
};

/**
 * Primeiro reward com XP concedido cujo `source` começa com um dos prefixos.
 * Alinha com comments-section / experience-detail (startsWith + xpDelta > 0).
 */
export function findGrantedXpReward(
  rewards: RewardLike[] | null | undefined,
  prefixes: readonly string[]
): RewardLike | undefined {
  if (!rewards?.length || !prefixes.length) {
    return undefined;
  }
  return rewards.find((r) => {
    if (!r?.source || !(r.xpDelta > 0)) {
      return false;
    }
    // Comentários/experiências hoje não exigem reason === 'granted'; mantém o mesmo critério.
    return prefixes.some((p) => r.source!.startsWith(p));
  });
}

export function commentXpPoints(rewards: RewardLike[] | null | undefined): number | null {
  const hit = findGrantedXpReward(rewards, COMMENT_XP_SOURCE_PREFIXES);
  return hit && hit.xpDelta > 0 ? hit.xpDelta : null;
}

export function experienceActionXpPoints(
  rewards: RewardLike[] | null | undefined,
  prefix: typeof EXPERIENCE_LIKE_XP_PREFIX | typeof EXPERIENCE_SHARE_XP_PREFIX
): number | null {
  const hit = findGrantedXpReward(rewards, [prefix]);
  return hit && hit.xpDelta > 0 ? hit.xpDelta : null;
}

/**
 * Orquestra toast de leitura após POST /user/read:
 * missão nova na mesma resposta tem prioridade e suprime o toast de pontos.
 */
export function shouldShowReadXpToastAfterWrite(args: {
  hadNewMission: boolean;
  res: ReadPostResult | null | undefined;
  postId?: number;
  postViewed?: boolean;
}): boolean {
  if (args.hadNewMission) {
    return false;
  }
  return shouldShowReadReward(args.res, args.postId, args.postViewed);
}

/** Pontos a exibir no toast de leitura (só chamar se shouldShowReadXpToastAfterWrite). */
export function readXpToastPoints(
  res: ReadPostResult | null | undefined,
  postId?: number
): number {
  return readRewardPoints(res, postId);
}
