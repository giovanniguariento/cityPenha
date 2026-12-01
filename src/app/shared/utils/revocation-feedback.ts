/** Reward como chega nas respostas de write (APIs tipam `reason`/`source` de formas distintas). */
export type RevocationRewardLike = {
  source?: string;
  reason?: string;
  xpDelta?: number;
  coinsDelta?: number;
};

export type RevocationMissionLike = { id: string; title?: string | null };

const MINUS = '−';

function revocationLabel(
  source: string,
  missions: ReadonlyArray<RevocationMissionLike> | null | undefined
): string {
  if (source.startsWith('COMMENT_XP:') || source.startsWith('EXPERIENCE_COMMENT_XP:')) {
    return 'comentário removido';
  }
  if (source.startsWith('MISSION:')) {
    const missionId = source.slice('MISSION:'.length);
    const title = missions?.find((m) => m.id === missionId)?.title?.trim();
    return title ? `missão “${title}” revertida` : 'missão revertida';
  }
  if (source.startsWith('EXPERIENCE_LIKE_XP:')) {
    return 'curtida removida';
  }
  return 'ajuste de pontos';
}

function formatDeltas(xp: number, coins: number): string {
  const parts: string[] = [];
  if (xp < 0) parts.push(`${MINUS}${Math.abs(xp)} XP`);
  if (coins < 0) parts.push(`${MINUS}${Math.abs(coins)} ${Math.abs(coins) === 1 ? 'moeda' : 'moedas'}`);
  return parts.join(' · ');
}

/**
 * Resumo neutro em pt-BR dos estornos (`reason: 'revoked'`) de uma resposta de write,
 * ex.: "−1 XP (comentário removido)" ou "−20 XP · −50 moedas (missão “Curtir” revertida)".
 * Retorna null quando não há estorno.
 */
export function buildRevocationMessage(
  rewards: ReadonlyArray<RevocationRewardLike> | null | undefined,
  missions?: ReadonlyArray<RevocationMissionLike> | null
): string | null {
  if (!rewards?.length) return null;

  const groups = new Map<string, { xp: number; coins: number }>();
  for (const r of rewards) {
    if (r?.reason !== 'revoked' || !r.source) continue;
    const xp = Math.min(0, r.xpDelta ?? 0);
    const coins = Math.min(0, r.coinsDelta ?? 0);
    if (xp === 0 && coins === 0) continue;
    const label = revocationLabel(r.source, missions);
    const group = groups.get(label) ?? { xp: 0, coins: 0 };
    group.xp += xp;
    group.coins += coins;
    groups.set(label, group);
  }

  if (groups.size === 0) return null;
  return [...groups.entries()]
    .map(([label, { xp, coins }]) => `${formatDeltas(xp, coins)} (${label})`)
    .join('; ');
}
