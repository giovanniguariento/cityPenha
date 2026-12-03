/** Shift a YYYY-MM-DD calendar date by `dayDelta` days (UTC date arithmetic). */
function shiftYyyyMmDd(ymd: string, dayDelta: number): string {
  const [y, m, d] = ymd.split('-').map((p) => Number(p.trim()));
  if (![y, m, d].every((n) => Number.isFinite(n))) {
    return ymd;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + dayDelta);
  return dt.toISOString().slice(0, 10);
}

/**
 * Brazil-calendar contiguous streak with 1-day grace (same rule as backend
 * `consecutive_reading_days` / GET /user/me/frequency `currentStreak`).
 */
export function computeCurrentStreakFromDays(
  days: readonly string[] | null | undefined,
  todayYmd?: string
): number {
  if (!days?.length) return 0;
  const today =
    todayYmd ??
    new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const set = new Set(days);
  const yesterday = shiftYyyyMmDd(today, -1);
  const anchor = set.has(today) ? today : set.has(yesterday) ? yesterday : null;
  if (!anchor) return 0;

  let streak = 1;
  let cursor = anchor;
  while (true) {
    const previous = shiftYyyyMmDd(cursor, -1);
    if (!set.has(previous)) break;
    streak += 1;
    cursor = previous;
  }
  return streak;
}
