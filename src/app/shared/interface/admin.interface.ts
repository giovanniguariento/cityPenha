/**
 * Tipagens dos endpoints /admin/* (FRONTEND_GAMIFICATION.md §10, API.md §4).
 * Mantidos sob `shared/interface` para permitir reuso fora do módulo admin caso necessário.
 */

export type CriteriaOp = '>=' | '<=' | '>' | '<' | '==' | '!=';

export interface CriteriaLeaf {
  metric: string;
  params?: Record<string, unknown> | null;
  op: CriteriaOp;
  value: number;
}

export interface CriteriaAll {
  all: CriteriaNode[];
}

export interface CriteriaAny {
  any: CriteriaNode[];
}

export type CriteriaNode = CriteriaLeaf | CriteriaAll | CriteriaAny;

export function isCriteriaAll(n: CriteriaNode | null | undefined): n is CriteriaAll {
  return !!n && typeof n === 'object' && Array.isArray((n as CriteriaAll).all);
}

export function isCriteriaAny(n: CriteriaNode | null | undefined): n is CriteriaAny {
  return !!n && typeof n === 'object' && Array.isArray((n as CriteriaAny).any);
}

export function isCriteriaLeaf(n: CriteriaNode | null | undefined): n is CriteriaLeaf {
  return !!n && typeof n === 'object' && 'metric' in n && 'op' in n && 'value' in n;
}

/** GET /admin/metrics — descritor de cada métrica disponível na engine. */
export interface MetricInfo {
  key: string;
  description: string;
  acceptedParams: string[];
}

/** GET/POST/PATCH /admin/missions — entidade administrativa completa. */
export interface AdminMission {
  id: string;
  key: string;
  title: string;
  description: string | null;
  iconUrl: string | null;
  category: string | null;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  metricKey: string;
  metricParams: Record<string, unknown> | null;
  target: number;
  criteria: CriteriaNode | null;
  coinReward: number;
  xpReward: number;
  isReversible: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type AdminMissionCreate = Omit<AdminMission, 'id' | 'createdAt' | 'updatedAt'>;
export type AdminMissionPatch = Partial<AdminMissionCreate>;

/** GET/POST/PATCH /admin/badges. */
export interface AdminBadge {
  id: string;
  key: string;
  title: string;
  description: string | null;
  iconUrl: string | null;
  metricKey: string | null;
  threshold: number | null;
  criteria: CriteriaNode | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type AdminBadgeCreate = Omit<AdminBadge, 'id' | 'createdAt' | 'updatedAt'>;
export type AdminBadgePatch = Partial<AdminBadgeCreate>;

/** GET/POST/PATCH /admin/levels. */
export interface AdminLevel {
  id?: string;
  levelNumber: number;
  minXp: number;
  minCompletedMissions: number;
  title: string | null;
  iconUrl: string | null;
  rewardCoins: number;
  rewardXp: number;
  createdAt?: string;
  updatedAt?: string;
}

export type AdminLevelCreate = Omit<AdminLevel, 'id' | 'createdAt' | 'updatedAt'>;
export type AdminLevelPatch = Partial<AdminLevelCreate>;

/** Linha do reward_ledger (GET /admin/users/:userId/ledger). */
export interface LedgerEntry {
  id: string;
  userId: string;
  source: string;
  reason: 'granted' | 'revoked';
  coinsDelta: number;
  xpDelta: number;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface LedgerListResponse {
  data: LedgerEntry[];
  meta: { nextCursor: string | null; count: number };
}

export interface LedgerListQuery {
  limit?: number;
  cursor?: string | null;
}

/** GET /admin/users/wordpress-access — credenciais WP por usuário (somente admin). */
export type WordpressCredentialsStatus = 'ready' | 'missing';

export interface AdminWordpressAccessItem {
  userId: string;
  email: string;
  name: string;
  createdAt: string;
  wordpressId: number | null;
  wordpressUsername: string | null;
  wordpressPassword: string | null;
  wordpressLoginUrl: string;
  credentialsStatus: WordpressCredentialsStatus;
  canCreatePosts: boolean;
  canCreateExperiences: boolean;
  canCreateQrCodes: boolean;
}

export interface WordpressAccessListResponse {
  data: AdminWordpressAccessItem[];
  meta: { nextCursor: string | null; count: number };
}

export interface WordpressAccessListQuery {
  limit?: number;
  cursor?: string | null;
  q?: string;
}

/** Status calculado de um QR Code (GET /admin/qr-codes). */
export type AdminQrCodeStatus = 'active' | 'expired' | 'revoked' | 'event_unavailable';

export interface AdminQrCodeExperience {
  id: string;
  slug: string;
  title: string;
  status: string;
}

/** GET/POST/PATCH/DELETE /admin/qr-codes. */
export interface AdminQrCode {
  id: string;
  code: string;
  label: string;
  xpReward: number;
  coinReward: number;
  expiresAt: string;
  revokedAt: string | null;
  status: AdminQrCodeStatus;
  scanCount: number;
  experience: AdminQrCodeExperience | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminQrCodeCreate {
  experienceId: string;
  label: string;
  xpReward: number;
  coinReward?: number;
  expiresAt: string;
}

export type AdminQrCodePatch = Partial<{
  label: string;
  xpReward: number;
  coinReward: number;
  expiresAt: string;
}>;

/** Resposta de POST /admin/missions/:id/preview. */
export interface PreviewResponse {
  missionId: string;
  missionKey: string;
  userId: string;
  target: number;
  primaryMetric: string;
  primaryValue: number | null;
  progress: number;
  wouldComplete: boolean;
  observedMetrics: Record<string, number>;
}

/**
 * Discriminação do `source` em uma `Reward` ou `LedgerEntry` (FRONTEND_GAMIFICATION.md §5.1).
 */
export type ParsedRewardSource =
  | { kind: 'mission'; id: string }
  | { kind: 'badge'; id: string }
  | { kind: 'levelUp'; level: number }
  | { kind: 'readXp'; wordpressPostId: number }
  | { kind: 'unknown'; raw: string };

export function parseRewardSource(source: string): ParsedRewardSource {
  if (!source) return { kind: 'unknown', raw: source };
  const idx = source.indexOf(':');
  if (idx < 0) return { kind: 'unknown', raw: source };
  const head = source.slice(0, idx);
  const tail = source.slice(idx + 1);
  switch (head) {
    case 'MISSION':
      return { kind: 'mission', id: tail };
    case 'BADGE':
      return { kind: 'badge', id: tail };
    case 'LEVEL_UP':
      return { kind: 'levelUp', level: Number(tail) };
    case 'READ_XP':
      return { kind: 'readXp', wordpressPostId: Number(tail) };
    default:
      return { kind: 'unknown', raw: source };
  }
}

export function rewardSourceLabel(source: string): string {
  const parsed = parseRewardSource(source);
  switch (parsed.kind) {
    case 'mission':
      return 'Missão';
    case 'badge':
      return 'Insígnia';
    case 'levelUp':
      return `Subiu para nível ${parsed.level}`;
    case 'readXp':
      return 'Leitura';
    default:
      return parsed.raw || '—';
  }
}
