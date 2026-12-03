import { MissionApiItem } from '../interface/home.interface';

/** Calendar day key in America/Sao_Paulo (YYYY-MM-DD). */
function brDayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Whole BR calendar days from `from` to `to` (can be negative). */
export function brCalendarDaysBetween(from: Date, to: Date): number {
  const fromKey = brDayKey(from);
  const toKey = brDayKey(to);
  const fromUtc = Date.UTC(
    Number(fromKey.slice(0, 4)),
    Number(fromKey.slice(5, 7)) - 1,
    Number(fromKey.slice(8, 10))
  );
  const toUtc = Date.UTC(
    Number(toKey.slice(0, 4)),
    Number(toKey.slice(5, 7)) - 1,
    Number(toKey.slice(8, 10))
  );
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/**
 * Deterministic CTA route from `metricKey` (never guess from Portuguese titles).
 */
export function routeForMissionMetricKey(metricKey: string | null | undefined): string {
  switch (metricKey) {
    case 'total_qr_scans':
    case 'distinct_qr_events':
    case 'qr_scan_days_in_event':
    case 'total_experience_likes':
    case 'total_experience_shares':
    case 'total_experience_comments':
      return '/experiencias';
    case 'consecutive_reading_days':
      return '/frequencia';
    case 'total_saves':
      return '/home';
    case 'total_reads':
    case 'category_reads':
    case 'total_likes':
    case 'total_comments':
    case 'distinct_categories_read':
      return '/home';
    default:
      return '/home';
  }
}

export type MissionIconKind = 'article' | 'globe' | 'bookmark' | 'profile' | 'qr' | 'experience';

export function iconForMissionMetricKey(metricKey: string | null | undefined): MissionIconKind {
  switch (metricKey) {
    case 'total_qr_scans':
    case 'distinct_qr_events':
    case 'qr_scan_days_in_event':
      return 'qr';
    case 'total_experience_likes':
    case 'total_experience_shares':
    case 'total_experience_comments':
      return 'experience';
    case 'consecutive_reading_days':
      return 'globe';
    case 'total_saves':
      return 'bookmark';
    default:
      return 'article';
  }
}

/** pt-BR reward stakes, omitting zero axes. */
export function formatMissionRewards(xpReward: number, coinReward: number): string {
  const parts: string[] = [];
  if (xpReward > 0) parts.push(`+${xpReward} XP`);
  if (coinReward > 0) parts.push(`+${coinReward} moedas`);
  return parts.join(' · ');
}

/** Deadline chip when `endsAt` is in the future (BR calendar days). */
export function formatMissionDeadlineChip(
  endsAt: string | null | undefined,
  now: Date = new Date()
): string | null {
  if (!endsAt) return null;
  const end = new Date(endsAt);
  if (!Number.isFinite(end.getTime()) || end.getTime() <= now.getTime()) {
    return null;
  }
  const days = brCalendarDaysBetween(now, end);
  if (days <= 0) return 'Termina hoje';
  if (days === 1) return 'Termina em 1 dia';
  return `Termina em ${days} dias`;
}

export function formatMissionCompletedAt(completedAt: string | null | undefined): string | null {
  if (!completedAt) return null;
  const d = new Date(completedAt);
  if (!Number.isFinite(d.getTime())) return null;
  return `Concluída em ${d.toLocaleDateString('pt-BR')}`;
}

export function missionProgressPercent(progress: number, target: number): number {
  if (!target || target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((progress / target) * 100)));
}

export interface MappedMissionCard {
  id: string;
  key: string;
  title: string;
  description: string;
  target: number;
  coinReward: number;
  xpReward: number;
  progress: number;
  completed: boolean;
  completedAt: string | null;
  iconUrl: string | null;
  category: string | null;
  metricKey: string;
  isReversible: boolean;
  startsAt: string | null;
  endsAt: string | null;
  icon: MissionIconKind;
  route: string;
  rewardsLabel: string;
  deadlineChip: string | null;
  completedLabel: string | null;
  progressPercent: number;
}

export function apiMissionToMissionCard(
  item: MissionApiItem,
  now: Date = new Date()
): MappedMissionCard {
  const metricKey = item.metricKey ?? '';
  return {
    id: item.id,
    key: item.key,
    title: item.title,
    description: item.description ?? '',
    target: item.target,
    coinReward: item.coinReward,
    xpReward: item.xpReward,
    progress: item.progress,
    completed: item.completed,
    completedAt: item.completedAt,
    iconUrl: item.iconUrl ?? null,
    category: item.category ?? null,
    metricKey,
    isReversible: item.isReversible === true,
    startsAt: item.startsAt ?? null,
    endsAt: item.endsAt ?? null,
    icon: iconForMissionMetricKey(metricKey),
    route: routeForMissionMetricKey(metricKey),
    rewardsLabel: formatMissionRewards(item.xpReward, item.coinReward),
    deadlineChip: item.completed ? null : formatMissionDeadlineChip(item.endsAt, now),
    completedLabel: item.completed ? formatMissionCompletedAt(item.completedAt) : null,
    progressPercent: missionProgressPercent(item.progress, item.target),
  };
}
