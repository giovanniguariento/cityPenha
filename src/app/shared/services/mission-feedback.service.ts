import { isPlatformServer } from '@angular/common';
import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from './auth.service';
import { HomeService } from '../../modules/home/services/home.service';
import { MissionApiItem } from '../interface/home.interface';
import {
  MissionCompletedToastComponent,
  MissionCompletedToastData,
} from '../components/mission-completed-toast/mission-completed-toast.component';
import { catchError, distinctUntilChanged, EMPTY, switchMap, tap } from 'rxjs';
import { buildRevocationMessage, RevocationRewardLike } from '../utils/revocation-feedback';

const SNACK_PANEL = 'mission-completed-snackbar';
const REVOCATION_PANEL = ['app-feedback-snackbar', 'app-feedback-snackbar--info'];

type ToastItem =
  | { kind: 'mission'; data: MissionCompletedToastData }
  | { kind: 'revocation'; message: string };

/** Janela para considerar completedAt como conclusão "agora" quando não há baseline no snapshot (ms). */
const RECENT_COMPLETION_MS = 120_000;

@Injectable({
  providedIn: 'root',
})
export class MissionFeedbackService {
  private readonly snackBar = inject(MatSnackBar, { optional: true });

  private readonly snapshot = new Map<string, { completed: boolean }>();

  private toastQueue: ToastItem[] = [];
  private toastChainRunning = false;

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
    this.toastQueue = [];
    this.toastChainRunning = false;
    this.seedGeneration += 1;
  }

  /**
   * Atualiza estado e mostra toasts para novas conclusões e, se `rewards` trouxer estornos
   * (`reason: 'revoked'`), um aviso neutro do que foi revertido (nunca engolido em silêncio).
   * @returns true se pelo menos uma missão passou a concluída nesta atualização.
   */
  handleMissionsUpdate(
    missions: MissionApiItem[] | undefined | null,
    rewards?: ReadonlyArray<RevocationRewardLike> | null
  ): boolean {
    this.invalidatePendingSeed();

    let anyNew = false;
    if (missions?.length) {
      const prev = new Map(this.snapshot);
      for (const m of missions) {
        if (this.isNewlyCompleted(m, prev)) {
          this.enqueueToast(m);
          anyNew = true;
        }
      }
      this.applySnapshot(missions);
    }

    const revocation = buildRevocationMessage(rewards, missions);
    if (revocation) {
      this.toastQueue.push({ kind: 'revocation', message: revocation });
      this.runToastChain();
    }

    return anyNew;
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

  private enqueueToast(m: MissionApiItem): void {
    const data: MissionCompletedToastData = {
      title: m.title,
      coinReward: m.coinReward ?? 0,
      xpReward: m.xpReward ?? 0,
    };
    this.toastQueue.push({ kind: 'mission', data });
    this.runToastChain();
  }

  private runToastChain(): void {
    if (!this.snackBar || this.toastChainRunning || this.toastQueue.length === 0) {
      return;
    }
    this.toastChainRunning = true;
    const next = (): void => {
      const item = this.toastQueue.shift();
      if (!item) {
        this.toastChainRunning = false;
        return;
      }
      const ref =
        item.kind === 'mission'
          ? this.snackBar!.openFromComponent(MissionCompletedToastComponent, {
              data: item.data,
              duration: 5200,
              horizontalPosition: 'right',
              verticalPosition: 'bottom',
              panelClass: [SNACK_PANEL],
            })
          : this.snackBar!.open(item.message, 'OK', {
              duration: 5200,
              horizontalPosition: 'center',
              verticalPosition: 'bottom',
              panelClass: REVOCATION_PANEL,
            });
      ref.afterDismissed().subscribe(() => next());
    };
    next();
  }
}
