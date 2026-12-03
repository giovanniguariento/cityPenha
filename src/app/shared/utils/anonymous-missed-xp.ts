/**
 * Anonymous "XP you missed" counter (P1-11) — SSR-safe localStorage / sessionStorage helpers.
 * Tracks unique articles finished while anonymous on the Brazil civil day.
 */

const SESSION_MODAL_KEY = 'cp_anon_login_modal_shown';
const MISSED_XP_KEY = 'cp_anon_missed_xp';
const COACH_MARK_KEY = 'cp_article_coach_dismissed';

export interface AnonymousMissedXpState {
  /** Brazil civil day YYYY-MM-DD when the counter was started. */
  day: string;
  /** Unique post ids counted today. */
  postIds: number[];
  /** Running XP total (postIds.length * xpPerRead at record time; incremented by xpPerRead). */
  missedXp: number;
}

function brazilTodayYmd(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function canUseStorage(storage: Storage | undefined): storage is Storage {
  return typeof storage !== 'undefined' && storage != null;
}

export function hasShownAnonymousLoginModalThisSession(
  sessionStorageRef?: Storage
): boolean {
  try {
    const s = sessionStorageRef ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
    if (!canUseStorage(s)) return false;
    return s.getItem(SESSION_MODAL_KEY) === '1';
  } catch {
    return false;
  }
}

export function markAnonymousLoginModalShown(sessionStorageRef?: Storage): void {
  try {
    const s = sessionStorageRef ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
    if (!canUseStorage(s)) return;
    s.setItem(SESSION_MODAL_KEY, '1');
  } catch {
    // ignore quota / private mode
  }
}

export function readAnonymousMissedXp(localStorageRef?: Storage): AnonymousMissedXpState {
  const empty: AnonymousMissedXpState = { day: brazilTodayYmd(), postIds: [], missedXp: 0 };
  try {
    const s = localStorageRef ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!canUseStorage(s)) return empty;
    const raw = s.getItem(MISSED_XP_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<AnonymousMissedXpState>;
    const today = brazilTodayYmd();
    if (parsed.day !== today) {
      return empty;
    }
    return {
      day: today,
      postIds: Array.isArray(parsed.postIds)
        ? parsed.postIds.filter((id): id is number => typeof id === 'number')
        : [],
      missedXp: typeof parsed.missedXp === 'number' ? Math.max(0, parsed.missedXp) : 0,
    };
  } catch {
    return empty;
  }
}

/**
 * Increments the missed-XP counter once per unique postId on the Brazil civil day.
 * Returns the updated state (and persists it).
 */
export function recordAnonymousArticleFinished(
  postId: number,
  xpPerRead: number,
  localStorageRef?: Storage
): AnonymousMissedXpState {
  const current = readAnonymousMissedXp(localStorageRef);
  const today = brazilTodayYmd();
  const state: AnonymousMissedXpState =
    current.day === today ? current : { day: today, postIds: [], missedXp: 0 };

  if (state.postIds.includes(postId)) {
    return state;
  }

  const xp = Math.max(0, xpPerRead);
  const next: AnonymousMissedXpState = {
    day: today,
    postIds: [...state.postIds, postId],
    missedXp: state.missedXp + xp,
  };

  try {
    const s = localStorageRef ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (canUseStorage(s)) {
      s.setItem(MISSED_XP_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore
  }
  return next;
}

export function clearAnonymousMissedXp(localStorageRef?: Storage): void {
  try {
    const s = localStorageRef ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!canUseStorage(s)) return;
    s.removeItem(MISSED_XP_KEY);
  } catch {
    // ignore
  }
}

export function hasDismissedArticleCoachMark(localStorageRef?: Storage): boolean {
  try {
    const s = localStorageRef ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!canUseStorage(s)) return false;
    return s.getItem(COACH_MARK_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissArticleCoachMark(localStorageRef?: Storage): void {
  try {
    const s = localStorageRef ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!canUseStorage(s)) return;
    s.setItem(COACH_MARK_KEY, '1');
  } catch {
    // ignore
  }
}
