import {
  clearAnonymousMissedXp,
  dismissArticleCoachMark,
  hasDismissedArticleCoachMark,
  hasShownAnonymousLoginModalThisSession,
  markAnonymousLoginModalShown,
  readAnonymousMissedXp,
  recordAnonymousArticleFinished,
} from './anonymous-missed-xp';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('anonymous-missed-xp helpers (P1-11 / P1-10)', () => {
  let local: MemoryStorage;
  let session: MemoryStorage;

  beforeEach(() => {
    local = new MemoryStorage();
    session = new MemoryStorage();
  });

  it('shows the login modal flag at most once per session', () => {
    expect(hasShownAnonymousLoginModalThisSession(session)).toBeFalse();
    markAnonymousLoginModalShown(session);
    expect(hasShownAnonymousLoginModalThisSession(session)).toBeTrue();
  });

  it('increments missed XP once per unique postId and never double-counts reloads', () => {
    const first = recordAnonymousArticleFinished(10, 10, local);
    expect(first.missedXp).toBe(10);
    expect(first.postIds).toEqual([10]);

    const again = recordAnonymousArticleFinished(10, 10, local);
    expect(again.missedXp).toBe(10);
    expect(again.postIds).toEqual([10]);

    const second = recordAnonymousArticleFinished(11, 10, local);
    expect(second.missedXp).toBe(20);
    expect(second.postIds).toEqual([10, 11]);
    expect(readAnonymousMissedXp(local).missedXp).toBe(20);
  });

  it('clears the counter after authentication', () => {
    recordAnonymousArticleFinished(1, 10, local);
    clearAnonymousMissedXp(local);
    expect(readAnonymousMissedXp(local).missedXp).toBe(0);
    expect(readAnonymousMissedXp(local).postIds).toEqual([]);
  });

  it('tracks article coach-mark dismissal in localStorage', () => {
    expect(hasDismissedArticleCoachMark(local)).toBeFalse();
    dismissArticleCoachMark(local);
    expect(hasDismissedArticleCoachMark(local)).toBeTrue();
  });
});
