import { isPlatformServer } from '@angular/common';
import { inject, Injectable, Injector, PLATFORM_ID } from '@angular/core';
import { AuthService } from './auth.service';
import { HomeService } from '../../modules/home/services/home.service';
import { MissionApiItem } from '../interface/home.interface';
import { catchError, distinctUntilChanged, EMPTY, switchMap, tap } from 'rxjs';
import { buildRevocationMessage, RevocationRewardLike } from '../utils/revocation-feedback';
import { CelebrationService } from './celebration.service';

/** Janela para considerar completedAt como conclusão "agora" quando não há baseline no snapshot (ms). */
const RECENT_COMPLETION_MS = 120_000;

export interface MissionUpdateResult {
  newlyCompleted: MissionApiItem[];
  revocationMessage: string | null;
}

/**
 * Tracks mission completion snapshots. Toast/dialog presentation is owned by
 * {@link CelebrationService} so XP, mission, revocation and peak feedback never collide.
 */
@Injectable({
  providedIn: 'root',
})
export class MissionFeedbackService {
  private readonly snapshot = new Map<string, { completed: boolean }>();
  private readonly injector = inject(Injector);

  /**
   * Generation for in-flight GET /mission seeds. Writes bump this so a late
   * GET (started before the write, returned after the mission completed on the
   * server) cannot seed `completed: true` and suppress the completion toast.
   */
  private seedGeneration = 0;

  constructor() {
    if (isPlatformServer(inject(PLATFORM_ID))) {
      return;
    }

    const auth = inject(AuthService);
    const home = inject(HomeService);
    auth.user$
      .pipe(
        distinctUntilChanged((a, b) => a?.uid === b?.uid),
        switchMap((u) => {
          if (!u) {
            this.reset();
            return EMPTY;
          }
          const gen = ++this.seedGeneration;
          return home.getMissions().pipe(
            catchError(() => EMPTY),
            tap((missions) => {
              if (gen === this.seedGeneration) {
                this.seed(missions);
              }
            })
          );
        })
      )
      .subscribe();
  }

  private get celebration(): CelebrationService {
    return this.injector.get(CelebrationService);
  }

  /**
   * Call when starting a gamification write that may complete missions.
   * Drops any in-flight login/profile GET /mission seed.
   */
  invalidatePendingSeed(): void {
    this.seedGeneration += 1;
  }

  /**
   * Substitui o snapshot sem toast (GET /mission, GET /user/me).
   */
  seed(missions: MissionApiItem[] | undefined | null): void {
    if (!missions?.length) {
      this.snapshot.clear();
      return;
    }
    this.snapshot.clear();
    for (const m of missions) {
      this.snapshot.set(m.id, { completed: Boolean(m.completed) });
    }
  }

  reset(): void {
    this.snapshot.clear();
    this.seedGeneration += 1;
    try {
      this.celebration.reset();
    } catch {
      /* CelebrationService may not be ready during SSR teardown */
    }
  }

  /**
   * Detect new completions + revocation message and update the internal snapshot
   * without opening toasts (CelebrationService owns presentation).
   */
  consumeMissionUpdate(
    missions: MissionApiItem[] | undefined | null,
    rewards?: ReadonlyArray<RevocationRewardLike> | null
  ): MissionUpdateResult {
    this.invalidatePendingSeed();

    const newlyCompleted: MissionApiItem[] = [];
    if (missions?.length) {
      const prev = new Map(this.snapshot);
      for (const m of missions) {
        if (this.isNewlyCompleted(m, prev)) {
          newlyCompleted.push(m);
        }
      }
      this.applySnapshot(missions);
    }

    const revocationMessage = buildRevocationMessage(rewards, missions);
    return { newlyCompleted, revocationMessage };
  }

  /**
   * Backward-compatible entry: detect updates and enqueue through CelebrationService.
   * Prefer {@link CelebrationService.celebrateWrite} for new write callers.
   * @returns true se pelo menos uma missão passou a concluída nesta atualização.
   */
  handleMissionsUpdate(
    missions: MissionApiItem[] | undefined | null,
    rewards?: ReadonlyArray<RevocationRewardLike> | null
  ): boolean {
    const { newlyCompleted, revocationMessage } = this.consumeMissionUpdate(missions, rewards);
    if (newlyCompleted.length) {
      this.celebration.enqueueMissionToasts(
        newlyCompleted.map((m) => ({
          title: m.title,
          coinReward: m.coinReward ?? 0,
          xpReward: m.xpReward ?? 0,
        }))
      );
    }
    if (revocationMessage) {
      this.celebration.enqueueRevocation(revocationMessage);
    }
    return newlyCompleted.length > 0;
  }

  private isNewlyCompleted(m: MissionApiItem, prev: Map<string, { completed: boolean }>): boolean {
    if (!m.completed) {
      return false;
    }
    if (prev.has(m.id)) {
      return !prev.get(m.id)!.completed;
    }
    if (prev.size === 0) {
      return this.isRecentCompletion(m);
    }
    return this.isRecentCompletion(m);
  }

  private isRecentCompletion(m: MissionApiItem): boolean {
    if (!m.completedAt) {
      return false;
    }
    const at = Date.parse(m.completedAt);
    if (Number.isNaN(at)) {
      return false;
    }
    return Date.now() - at <= RECENT_COMPLETION_MS;
  }

  private applySnapshot(missions: MissionApiItem[]): void {
    for (const m of missions) {
      this.snapshot.set(m.id, { completed: Boolean(m.completed) });
    }
  }
}
