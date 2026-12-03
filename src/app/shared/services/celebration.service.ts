import { isPlatformServer } from '@angular/common';
import { Injectable, Injector, PLATFORM_ID, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import {
  MissionCompletedToastComponent,
  MissionCompletedToastData,
} from '../components/mission-completed-toast/mission-completed-toast.component';
import { ReadRewardToastComponent } from '../components/read-reward-toast/read-reward-toast.component';
import {
  RewardCelebrationDialogComponent,
  RewardCelebrationDialogData,
} from '../components/reward-modal/reward-celebration-dialog.component';
import {
  QrCheckinSuccessDialogComponent,
  QrCheckinSuccessDialogData,
  QrCheckinSuccessDialogResult,
} from '../components/qr-checkin-success-dialog/qr-checkin-success-dialog.component';
import {
  BadgeApiItem,
  MissionApiItem,
  Reward,
  UserLevel,
  UserLevelProgressSnapshot,
} from '../interface/home.interface';
import { QrScanResult } from '../interface/qr-code.interface';
import { pickNearMissNudge } from '../utils/near-miss-nudge';
import { buildRevocationMessage, RevocationRewardLike } from '../utils/revocation-feedback';
import { GamificationStateService, WriteSnapshotDiff } from './gamification-state.service';
import { MissionFeedbackService } from './mission-feedback.service';

const XP_PANEL = ['read-reward-snackbar'];
const MISSION_PANEL = ['mission-completed-snackbar'];
const REVOCATION_PANEL = ['app-feedback-snackbar', 'app-feedback-snackbar--info'];
const INFO_PANEL = ['app-feedback-snackbar', 'app-feedback-snackbar--info'];

type QueueItem =
  | { kind: 'xp'; points: number; streakDays?: number; subtitle?: string }
  | { kind: 'mission'; data: MissionCompletedToastData }
  | { kind: 'revocation'; message: string }
  | { kind: 'info'; message: string; durationMs?: number }
  | { kind: 'peak'; data: RewardCelebrationDialogData };

export interface CelebrateWriteInput {
  missions?: MissionApiItem[] | null;
  rewards?: ReadonlyArray<RevocationRewardLike | Reward> | null;
  badges?: BadgeApiItem[] | null;
  level?: UserLevel | null;
  user?: { id: string; xp?: number | null; coins?: number | null } | null;
  daysWithReads?: string[] | null;
  currentStreak?: number | null;
  /** Optional level snapshot used only to pick a near-miss nudge for the XP toast subtitle. */
  levelProgress?: UserLevelProgressSnapshot | null;
  /** Action XP toast (queued before mission toasts). */
  xpToast?: { points: number; streakDays?: number } | null;
  /** When true, skip level-up / badge dialogs (e.g. QR success sheet owns peaks). */
  suppressPeakModals?: boolean;
}

/**
 * Unified celebration queue: XP toast → mission toasts → revocation → peak dialogs.
 * Prevents MatSnackBar collisions across read/like/comment/experience/QR flows.
 */
@Injectable({ providedIn: 'root' })
export class CelebrationService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly snackBar = inject(MatSnackBar, { optional: true });
  private readonly dialog = inject(MatDialog, { optional: true });
  private readonly gamification = inject(GamificationStateService);
  private readonly injector = inject(Injector);

  private queue: QueueItem[] = [];
  private running = false;

  private get missionFeedback(): MissionFeedbackService {
    return this.injector.get(MissionFeedbackService);
  }

  /**
   * Process a write snapshot: update live gamification state, queue feedback, open peaks.
   * @returns whether at least one mission newly completed (for callers that suppress XP when true).
   */
  celebrateWrite(input: CelebrateWriteInput): boolean {
    if (isPlatformServer(this.platformId)) {
      return false;
    }

    const diff = this.gamification.applyWriteSnapshot({
      user: input.user,
      level: input.level,
      badges: input.badges,
      daysWithReads: input.daysWithReads,
      currentStreak: input.currentStreak,
      rewards: input.rewards as never,
    });

    const { newlyCompleted, revocationMessage } = this.missionFeedback.consumeMissionUpdate(
      input.missions,
      input.rewards
    );

    if (input.xpToast && input.xpToast.points > 0) {
      // Near-miss rides on the XP toast as a subtitle — never a second snackbar.
      const nudge = pickNearMissNudge({
        missions: input.missions,
        badges: input.badges,
        levelProgress: input.levelProgress,
      });
      this.enqueue({
        kind: 'xp',
        points: input.xpToast.points,
        streakDays: input.xpToast.streakDays,
        ...(nudge ? { subtitle: nudge.message } : {}),
      });
    }

    for (const m of newlyCompleted) {
      this.enqueue({
        kind: 'mission',
        data: {
          title: m.title,
          coinReward: m.coinReward ?? 0,
          xpReward: m.xpReward ?? 0,
        },
      });
    }

    if (revocationMessage) {
      this.enqueue({ kind: 'revocation', message: revocationMessage });
    }

    if (!input.suppressPeakModals) {
      this.enqueuePeakFromDiff(diff);
    }

    this.runQueue();
    return newlyCompleted.length > 0;
  }

  /** Neutral info snack (e.g. already_scanned_today) — never uses error styling. */
  showInfo(message: string, durationMs = 4500): void {
    if (isPlatformServer(this.platformId)) return;
    this.enqueue({ kind: 'info', message, durationMs });
    this.runQueue();
  }

  /**
   * QR check-in success: apply snapshot (missions tracked, peaks for sheet), open celebratory dialog.
   * Does NOT steal navigation — caller handles the dialog result.
   */
  async openQrCheckinSuccess(
    res: QrScanResult,
    opts?: { newlyCompleted?: MissionApiItem[]; diff?: WriteSnapshotDiff }
  ): Promise<QrCheckinSuccessDialogResult | null> {
    if (isPlatformServer(this.platformId) || !this.dialog) {
      return null;
    }

    const diff =
      opts?.diff ??
      this.gamification.applyWriteSnapshot({
        user: res.user,
        level: res.level as UserLevel | null,
        badges: res.badges as BadgeApiItem[] | null,
        rewards: res.rewards as never,
      });

    const newlyCompleted =
      opts?.newlyCompleted ??
      this.missionFeedback.consumeMissionUpdate(res.missions as MissionApiItem[] | null, res.rewards)
        .newlyCompleted;

    const data: QrCheckinSuccessDialogData = {
      experienceTitle: res.experience.title,
      venue: res.experience.venue ?? null,
      experienceSlug: res.experience.slug || null,
      xpGranted: res.xpGranted,
      coinsGranted: res.coinsGranted,
      scanDay: res.scanDay ?? null,
      missions: newlyCompleted.map((m) => ({
        title: m.title,
        coinReward: m.coinReward ?? 0,
        xpReward: m.xpReward ?? 0,
      })),
      badges: diff.newBadges,
      leveledUp: diff.leveledUp,
      levelNumber: diff.newLevelNumber,
      levelTitle: diff.levelTitle,
    };

    const ref = this.dialog.open(QrCheckinSuccessDialogComponent, {
      data,
      panelClass: 'qr-checkin-success-dialog-panel',
      maxWidth: '420px',
      width: '92vw',
      autoFocus: false,
      restoreFocus: true,
      disableClose: false,
    });

    return (await firstValueFrom(ref.afterClosed())) ?? { action: 'dismiss' };
  }

  /** Detect peaks from a precomputed diff without applying state again. */
  enqueuePeakFromDiff(diff: WriteSnapshotDiff): void {
    if (!diff.leveledUp && diff.newBadges.length === 0) return;
    this.enqueue({
      kind: 'peak',
      data: {
        leveledUp: diff.leveledUp,
        levelNumber: diff.newLevelNumber,
        levelTitle: diff.levelTitle,
        levelIconUrl: diff.levelIconUrl,
        levelUpBonusXp: diff.levelUpBonusXp,
        levelUpBonusCoins: diff.levelUpBonusCoins,
        badges: diff.newBadges,
      },
    });
  }

  /** Used by MissionFeedbackService backward-compat path. */
  enqueueMissionToasts(missions: MissionCompletedToastData[]): void {
    for (const data of missions) {
      this.enqueue({ kind: 'mission', data });
    }
    this.runQueue();
  }

  enqueueRevocation(message: string): void {
    this.enqueue({ kind: 'revocation', message });
    this.runQueue();
  }

  enqueueXpToast(points: number, streakDays?: number): void {
    if (points <= 0) return;
    this.enqueue({ kind: 'xp', points, streakDays });
    this.runQueue();
  }

  reset(): void {
    this.queue = [];
    this.running = false;
  }

  private enqueue(item: QueueItem): void {
    this.queue.push(item);
  }

  private runQueue(): void {
    if (!this.snackBar || this.running || this.queue.length === 0) {
      // Still allow peak dialogs when snackBar is missing (tests may stub dialog only).
      if (!this.snackBar && !this.running && this.queue.length > 0) {
        this.running = true;
        void this.drainWithoutSnack();
      }
      return;
    }
    this.running = true;
    const next = (): void => {
      const item = this.queue.shift();
      if (!item) {
        this.running = false;
        return;
      }
      if (item.kind === 'peak') {
        void this.openPeak(item.data).then(() => next());
        return;
      }
      const ref = this.openSnack(item);
      if (!ref) {
        next();
        return;
      }
      ref.afterDismissed().subscribe(() => next());
    };
    next();
  }

  private async drainWithoutSnack(): Promise<void> {
    while (this.queue.length) {
      const item = this.queue.shift();
      if (!item) break;
      if (item.kind === 'peak') {
        await this.openPeak(item.data);
      }
    }
    this.running = false;
  }

  private openSnack(item: Exclude<QueueItem, { kind: 'peak' }>) {
    if (!this.snackBar) return null;
    if (item.kind === 'xp') {
      return this.snackBar.openFromComponent(ReadRewardToastComponent, {
        data: {
          points: item.points,
          streakDays: item.streakDays,
          ...(item.subtitle ? { subtitle: item.subtitle } : {}),
        },
        duration: 4000,
        horizontalPosition: 'right',
        verticalPosition: 'bottom',
        panelClass: XP_PANEL,
      });
    }
    if (item.kind === 'mission') {
      return this.snackBar.openFromComponent(MissionCompletedToastComponent, {
        data: item.data,
        duration: 5200,
        horizontalPosition: 'right',
        verticalPosition: 'bottom',
        panelClass: MISSION_PANEL,
      });
    }
    if (item.kind === 'revocation') {
      return this.snackBar.open(item.message, 'OK', {
        duration: 5200,
        horizontalPosition: 'center',
        verticalPosition: 'bottom',
        panelClass: REVOCATION_PANEL,
      });
    }
    return this.snackBar.open(item.message, 'OK', {
      duration: item.durationMs ?? 4500,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
      panelClass: INFO_PANEL,
    });
  }

  private async openPeak(data: RewardCelebrationDialogData): Promise<void> {
    if (!this.dialog) return;
    const ref = this.dialog.open(RewardCelebrationDialogComponent, {
      data,
      panelClass: 'reward-celebration-dialog-panel',
      maxWidth: '400px',
      width: '92vw',
      autoFocus: false,
      restoreFocus: true,
    });
    await firstValueFrom(ref.afterClosed());
  }
}
