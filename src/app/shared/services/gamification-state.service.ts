import { isPlatformServer } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { catchError, distinctUntilChanged, EMPTY, forkJoin, of, switchMap, tap } from 'rxjs';
import { AuthService } from './auth.service';
import { HomeService } from '../../modules/home/services/home.service';
import {
  BadgeApiItem,
  PublicUser,
  Reward,
  UserLevel,
  UserMePayload,
} from '../interface/home.interface';
import { computeCurrentStreakFromDays } from '../utils/streak-from-days';

export interface GamificationWriteSnapshot {
  user?: Pick<PublicUser, 'id' | 'xp' | 'coins'> | null;
  level?: UserLevel | null;
  badges?: BadgeApiItem[] | null;
  daysWithReads?: string[] | null;
  currentStreak?: number | null;
  rewards?: ReadonlyArray<Pick<Reward, 'source' | 'reason' | 'xpDelta' | 'coinsDelta'>> | null;
}

export interface NewlyEarnedBadge {
  key: string;
  title: string;
  description: string | null;
  iconUrl: string | null;
}

export interface WriteSnapshotDiff {
  leveledUp: boolean;
  previousLevelNumber: number;
  newLevelNumber: number;
  levelTitle: string | null;
  levelIconUrl: string | null;
  levelUpBonusXp: number;
  levelUpBonusCoins: number;
  newBadges: NewlyEarnedBadge[];
  xpIncreased: boolean;
  coinsIncreased: boolean;
}

const EMPTY_DIFF: WriteSnapshotDiff = {
  leveledUp: false,
  previousLevelNumber: 0,
  newLevelNumber: 0,
  levelTitle: null,
  levelIconUrl: null,
  levelUpBonusXp: 0,
  levelUpBonusCoins: 0,
  newBadges: [],
  xpIncreased: false,
  coinsIncreased: false,
};

/**
 * Live authenticated gamification snapshot (signals).
 * Hydration from GET /user/me (+ frequency streak) never triggers celebrations.
 * Write snapshots update counters immediately without an extra GET /user/me.
 */
@Injectable({ providedIn: 'root' })
export class GamificationStateService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly auth = inject(AuthService);
  private readonly home = inject(HomeService);

  private readonly _xp = signal(0);
  private readonly _coins = signal(0);
  private readonly _levelNumber = signal(1);
  private readonly _levelTitle = signal<string | null>(null);
  private readonly _levelIconUrl = signal<string | null>(null);
  private readonly _currentStreak = signal(0);
  private readonly _readsToday = signal(0);
  private readonly _readToday = signal(false);
  private readonly _earnedBadgeKeys = signal<ReadonlySet<string>>(new Set());
  private readonly _initialized = signal(false);
  /** Bumps when xp/coins increase so the header can pulse. */
  private readonly _progressBump = signal(0);

  readonly xp = this._xp.asReadonly();
  readonly coins = this._coins.asReadonly();
  readonly levelNumber = this._levelNumber.asReadonly();
  readonly levelTitle = this._levelTitle.asReadonly();
  readonly levelIconUrl = this._levelIconUrl.asReadonly();
  readonly currentStreak = this._currentStreak.asReadonly();
  /** Distinct posts read on the current Brazil civil day (Meta do dia). */
  readonly readsToday = this._readsToday.asReadonly();
  readonly readToday = this._readToday.asReadonly();
  readonly earnedBadgeKeys = this._earnedBadgeKeys.asReadonly();
  readonly initialized = this._initialized.asReadonly();
  readonly progressBump = this._progressBump.asReadonly();

  /** Visible text fallback for the header progress chip (icons rendered in the template). */
  readonly chipLabel = computed(() => {
    if (!this._initialized()) return '';
    return `Nível ${this._levelNumber()} · ${this._currentStreak()} · ${this._coins()}`;
  });

  readonly chipAriaLabel = computed(() => {
    if (!this._initialized()) return '';
    const title = this._levelTitle();
    const levelPart = title
      ? `Nível ${this._levelNumber()}, ${title}`
      : `Nível ${this._levelNumber()}`;
    return `${levelPart}, sequência de ${this._currentStreak()} dias, ${this._coins()} moedas`;
  });

  constructor() {
    if (isPlatformServer(this.platformId)) {
      return;
    }

    this.auth.user$
      .pipe(
        distinctUntilChanged((a, b) => a?.uid === b?.uid),
        switchMap((u) => {
          if (!u) {
            this.clear();
            return EMPTY;
          }
          const me$ =
            typeof this.home.getMe === 'function'
              ? this.home.getMe().pipe(catchError(() => of(null)))
              : of(null);
          const frequency$ =
            typeof this.home.getFrequency === 'function'
              ? this.home.getFrequency().pipe(catchError(() => of(null)))
              : of(null);
          return forkJoin({ me: me$, frequency: frequency$ }).pipe(
            tap(({ me, frequency }) => {
              if (me) {
                this.hydrateFromMe(me, frequency?.currentStreak);
              }
              if (frequency) {
                this.hydrateFrequency(frequency);
              }
            })
          );
        })
      )
      .subscribe();
  }

  /**
   * Silent hydration — never surfaces level-up / badge celebrations.
   */
  hydrateFromMe(me: UserMePayload, streakOverride?: number | null): void {
    this._xp.set(me.user.xp ?? 0);
    this._coins.set(me.user.coins ?? 0);
    this._levelNumber.set(me.level?.levelNumber ?? 1);
    this._levelTitle.set(me.level?.title ?? null);
    this._levelIconUrl.set(me.level?.iconUrl ?? null);
    if (typeof streakOverride === 'number' && Number.isFinite(streakOverride)) {
      this._currentStreak.set(Math.max(0, streakOverride));
    } else if (me.daysWithReads?.length) {
      this._currentStreak.set(computeCurrentStreakFromDays(me.daysWithReads));
    }
    if (typeof me.readsToday === 'number' && Number.isFinite(me.readsToday)) {
      this._readsToday.set(Math.max(0, me.readsToday));
      this._readToday.set(me.readsToday > 0);
    }
    this._earnedBadgeKeys.set(this.collectEarnedKeys(me.badges));
    this._initialized.set(true);
  }

  hydrateFrequency(frequency: {
    currentStreak?: number;
    readsToday?: number;
    readToday?: boolean;
  }): void {
    if (typeof frequency.currentStreak === 'number' && Number.isFinite(frequency.currentStreak)) {
      this._currentStreak.set(Math.max(0, frequency.currentStreak));
    }
    if (typeof frequency.readsToday === 'number' && Number.isFinite(frequency.readsToday)) {
      this._readsToday.set(Math.max(0, frequency.readsToday));
    }
    if (typeof frequency.readToday === 'boolean') {
      this._readToday.set(frequency.readToday);
    } else if (typeof frequency.readsToday === 'number') {
      this._readToday.set(frequency.readsToday > 0);
    }
  }

  /** Mark Meta do dia complete after a successful authenticated read today. */
  markReadToday(): void {
    this._readToday.set(true);
    if (this._readsToday() < 1) {
      this._readsToday.set(1);
    }
  }

  setCurrentStreak(streak: number): void {
    this._currentStreak.set(Math.max(0, streak));
  }

  /**
   * Apply a write-endpoint gamification snapshot and return the celebration diff.
   * Diffs are only meaningful after the first hydration (`initialized`).
   */
  applyWriteSnapshot(snapshot: GamificationWriteSnapshot): WriteSnapshotDiff {
    if (!this._initialized()) {
      // First write before /me returned — seed silently (no celebrations).
      this.seedFromWrite(snapshot);
      return { ...EMPTY_DIFF };
    }

    const prevXp = this._xp();
    const prevCoins = this._coins();
    const prevLevel = this._levelNumber();
    const prevBadges = this._earnedBadgeKeys();

    if (snapshot.user) {
      if (typeof snapshot.user.xp === 'number') this._xp.set(snapshot.user.xp);
      if (typeof snapshot.user.coins === 'number') this._coins.set(snapshot.user.coins);
    }
    if (snapshot.level) {
      this._levelNumber.set(snapshot.level.levelNumber);
      this._levelTitle.set(snapshot.level.title ?? null);
      this._levelIconUrl.set(snapshot.level.iconUrl ?? null);
    }
    if (typeof snapshot.currentStreak === 'number') {
      this._currentStreak.set(Math.max(0, snapshot.currentStreak));
    } else if (snapshot.daysWithReads?.length) {
      this._currentStreak.set(computeCurrentStreakFromDays(snapshot.daysWithReads));
    }

    const newBadges: NewlyEarnedBadge[] = [];
    if (snapshot.badges?.length) {
      const nextKeys = new Set(prevBadges);
      for (const b of snapshot.badges) {
        if (!b?.earned || !b.key) continue;
        if (!prevBadges.has(b.key)) {
          newBadges.push({
            key: b.key,
            title: b.title,
            description: b.description,
            iconUrl: b.iconUrl,
          });
        }
        nextKeys.add(b.key);
      }
      this._earnedBadgeKeys.set(nextKeys);
    }

    const newLevel = this._levelNumber();
    const leveledUp = newLevel > prevLevel;
    const xpIncreased = this._xp() > prevXp;
    const coinsIncreased = this._coins() > prevCoins;

    if (xpIncreased || coinsIncreased) {
      this._progressBump.update((n) => n + 1);
    }

    let levelUpBonusXp = 0;
    let levelUpBonusCoins = 0;
    if (leveledUp && snapshot.rewards?.length) {
      for (const r of snapshot.rewards) {
        if (r.reason !== 'granted' || !r.source?.startsWith('LEVEL_UP:')) continue;
        levelUpBonusXp += r.xpDelta ?? 0;
        levelUpBonusCoins += r.coinsDelta ?? 0;
      }
    }

    return {
      leveledUp,
      previousLevelNumber: prevLevel,
      newLevelNumber: newLevel,
      levelTitle: this._levelTitle(),
      levelIconUrl: this._levelIconUrl(),
      levelUpBonusXp,
      levelUpBonusCoins,
      newBadges,
      xpIncreased,
      coinsIncreased,
    };
  }

  clear(): void {
    this._xp.set(0);
    this._coins.set(0);
    this._levelNumber.set(1);
    this._levelTitle.set(null);
    this._levelIconUrl.set(null);
    this._currentStreak.set(0);
    this._readsToday.set(0);
    this._readToday.set(false);
    this._earnedBadgeKeys.set(new Set());
    this._initialized.set(false);
  }

  private seedFromWrite(snapshot: GamificationWriteSnapshot): void {
    if (snapshot.user) {
      if (typeof snapshot.user.xp === 'number') this._xp.set(snapshot.user.xp);
      if (typeof snapshot.user.coins === 'number') this._coins.set(snapshot.user.coins);
    }
    if (snapshot.level) {
      this._levelNumber.set(snapshot.level.levelNumber);
      this._levelTitle.set(snapshot.level.title ?? null);
      this._levelIconUrl.set(snapshot.level.iconUrl ?? null);
    }
    if (typeof snapshot.currentStreak === 'number') {
      this._currentStreak.set(Math.max(0, snapshot.currentStreak));
    }
    if (snapshot.badges?.length) {
      this._earnedBadgeKeys.set(this.collectEarnedKeys(snapshot.badges));
    }
    this._initialized.set(true);
  }

  private collectEarnedKeys(badges: BadgeApiItem[] | null | undefined): Set<string> {
    const keys = new Set<string>();
    if (!badges?.length) return keys;
    for (const b of badges) {
      if (b?.earned && b.key) keys.add(b.key);
    }
    return keys;
  }
}
