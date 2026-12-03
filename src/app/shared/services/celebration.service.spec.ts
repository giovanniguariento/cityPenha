import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { CelebrationService } from './celebration.service';
import { GamificationStateService } from './gamification-state.service';
import { MissionFeedbackService } from './mission-feedback.service';
import { AuthService } from './auth.service';
import { HomeService } from '../../modules/home/services/home.service';
import { MissionApiItem } from '../interface/home.interface';
import { MissionCompletedToastComponent } from '../components/mission-completed-toast/mission-completed-toast.component';
import { ReadRewardToastComponent } from '../components/read-reward-toast/read-reward-toast.component';
import { RewardCelebrationDialogComponent } from '../components/reward-modal/reward-celebration-dialog.component';

function mission(partial: Partial<MissionApiItem> & Pick<MissionApiItem, 'id' | 'title'>): MissionApiItem {
  return {
    key: partial.key ?? partial.id,
    description: null,
    target: 1,
    coinReward: partial.coinReward ?? 10,
    xpReward: partial.xpReward ?? 5,
    progress: partial.progress ?? 0,
    completed: partial.completed ?? false,
    completedAt: partial.completedAt ?? null,
    ...partial,
  };
}

describe('CelebrationService', () => {
  let service: CelebrationService;
  let gamification: GamificationStateService;
  let missionFeedback: MissionFeedbackService;
  let openFromComponent: jasmine.Spy;
  let openSnack: jasmine.Spy;
  let dialogOpen: jasmine.Spy;
  let dismissSubjects: Subject<void>[];
  const user$ = new BehaviorSubject<{ uid: string } | null>(null);

  beforeEach(() => {
    dismissSubjects = [];
    openFromComponent = jasmine.createSpy('openFromComponent').and.callFake(() => {
      const dismissed = new Subject<void>();
      dismissSubjects.push(dismissed);
      return {
        afterDismissed: () => dismissed.asObservable(),
      } as unknown as MatSnackBarRef<unknown>;
    });
    openSnack = jasmine.createSpy('open').and.callFake(() => {
      const dismissed = new Subject<void>();
      dismissSubjects.push(dismissed);
      return { afterDismissed: () => dismissed.asObservable() } as unknown as MatSnackBarRef<never>;
    });
    dialogOpen = jasmine.createSpy('dialogOpen').and.callFake(() => {
      return {
        afterClosed: () => of('closed'),
      } as unknown as MatDialogRef<RewardCelebrationDialogComponent>;
    });

    TestBed.configureTestingModule({
      providers: [
        CelebrationService,
        GamificationStateService,
        MissionFeedbackService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: AuthService, useValue: { user$ } },
        {
          provide: HomeService,
          useValue: { getMe: () => of(null), getFrequency: () => of(null), getMissions: () => of([]) },
        },
        { provide: MatSnackBar, useValue: { openFromComponent, open: openSnack } },
        { provide: MatDialog, useValue: { open: dialogOpen } },
      ],
    });

    service = TestBed.inject(CelebrationService);
    gamification = TestBed.inject(GamificationStateService);
    missionFeedback = TestBed.inject(MissionFeedbackService);
    openFromComponent.calls.reset();
    openSnack.calls.reset();
    dialogOpen.calls.reset();
    dismissSubjects = [];
  });

  afterEach(() => {
    user$.next(null);
    service.reset();
    missionFeedback.reset();
    gamification.clear();
  });

  it('queues XP toast then mission toast then revocation sequentially without dismissing early', () => {
    gamification.hydrateFromMe({
      user: { id: 'u1', email: 'a@t.com', name: 'A', xp: 10, coins: 1 },
      completedMissionsCount: 0,
      daysWithReads: [],
      missions: [],
      badges: [],
      level: { levelNumber: 1, minXp: 0, minCompletedMissions: 0 },
      levelProgress: null,
    });
    missionFeedback.seed([mission({ id: 'm1', title: 'Ler', completed: false })]);

    service.celebrateWrite({
      missions: [
        mission({
          id: 'm1',
          title: 'Ler',
          completed: true,
          completedAt: new Date().toISOString(),
          coinReward: 50,
          xpReward: 20,
        }),
      ],
      rewards: [{ source: 'COMMENT_XP:1', reason: 'revoked', xpDelta: -1, coinsDelta: 0 }],
      xpToast: { points: 10, streakDays: 4 },
      user: { id: 'u1', xp: 20, coins: 1 },
    });

    expect(openFromComponent).toHaveBeenCalledTimes(1);
    expect(openFromComponent.calls.mostRecent().args[0]).toBe(ReadRewardToastComponent);
    expect(openFromComponent.calls.mostRecent().args[1].data).toEqual(
      jasmine.objectContaining({ points: 10, streakDays: 4 })
    );

    dismissSubjects[0].next();
    dismissSubjects[0].complete();
    expect(openFromComponent).toHaveBeenCalledTimes(2);
    expect(openFromComponent.calls.mostRecent().args[0]).toBe(MissionCompletedToastComponent);
    expect(openFromComponent.calls.mostRecent().args[1].data).toEqual(
      jasmine.objectContaining({ title: 'Ler', coinReward: 50, xpReward: 20 })
    );

    dismissSubjects[1].next();
    dismissSubjects[1].complete();
    expect(openSnack).toHaveBeenCalledTimes(1);
    expect(openSnack.calls.mostRecent().args[0]).toContain('−1 XP');
  });

  it('opens level-up/badge peak modal after snacks without overlap', () => {
    gamification.hydrateFromMe({
      user: { id: 'u1', email: 'a@t.com', name: 'A', xp: 10, coins: 1 },
      completedMissionsCount: 0,
      daysWithReads: [],
      missions: [],
      badges: [{ id: 'b1', key: 'first', title: 'Primeiros', description: null, iconUrl: null, metricKey: null, threshold: null, earned: false, earnedAt: null, progress: 0 }],
      level: { levelNumber: 1, minXp: 0, minCompletedMissions: 0, title: 'Iniciante' },
      levelProgress: null,
    });

    service.celebrateWrite({
      user: { id: 'u1', xp: 200, coins: 10 },
      level: { levelNumber: 2, minXp: 100, minCompletedMissions: 0, title: 'Explorador', iconUrl: null },
      badges: [
        {
          id: 'b1',
          key: 'first',
          title: 'Primeiros',
          description: 'Desc',
          iconUrl: null,
          metricKey: null,
          threshold: null,
          earned: true,
          earnedAt: new Date().toISOString(),
          progress: 1,
        },
      ],
      rewards: [{ source: 'LEVEL_UP:2', reason: 'granted', xpDelta: 15, coinsDelta: 3 }],
      xpToast: { points: 10 },
    });

    expect(openFromComponent.calls.mostRecent().args[0]).toBe(ReadRewardToastComponent);
    expect(dialogOpen).not.toHaveBeenCalled();

    dismissSubjects[0].next();
    dismissSubjects[0].complete();

    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(dialogOpen.calls.mostRecent().args[0]).toBe(RewardCelebrationDialogComponent);
    const data = dialogOpen.calls.mostRecent().args[1].data;
    expect(data.leveledUp).toBe(true);
    expect(data.levelNumber).toBe(2);
    expect(data.badges.length).toBe(1);
    expect(data.levelUpBonusXp).toBe(15);
  });

  describe('near-miss subtitle on the XP toast', () => {
    const nearMission = mission({
      id: 'near',
      title: 'Leitor da semana',
      target: 5,
      progress: 4,
      completed: false,
      coinReward: 20,
      xpReward: 0,
      metricKey: 'total_reads',
    });

    it('passes the near-miss message as XP toast subtitle without opening extra snackbars', () => {
      service.celebrateWrite({
        missions: [nearMission],
        xpToast: { points: 10 },
      });

      expect(openFromComponent).toHaveBeenCalledTimes(1);
      expect(openSnack).not.toHaveBeenCalled();
      expect(openFromComponent.calls.mostRecent().args[0]).toBe(ReadRewardToastComponent);
      const data = openFromComponent.calls.mostRecent().args[1].data;
      expect(data.points).toBe(10);
      expect(data.subtitle).toBe('Falta 1 ação para concluir “Leitor da semana” (+20 moedas)');
    });

    it('omits the subtitle key entirely when no near-miss exists', () => {
      service.celebrateWrite({
        missions: [mission({ id: 'far', title: 'Longe', target: 100, progress: 1 })],
        xpToast: { points: 10 },
      });

      const data = openFromComponent.calls.mostRecent().args[1].data;
      expect('subtitle' in data).toBe(false);
    });

    it('uses a near-miss badge when no mission qualifies', () => {
      service.celebrateWrite({
        missions: [],
        badges: [
          {
            id: 'b9',
            key: 'reader',
            title: 'Leitor',
            description: null,
            iconUrl: null,
            metricKey: 'total_reads',
            threshold: 10,
            earned: false,
            earnedAt: null,
            progress: 9,
          },
        ],
        xpToast: { points: 10 },
      });

      expect(openFromComponent.calls.mostRecent().args[1].data.subtitle).toBe(
        'Falta 1 para a insígnia “Leitor”'
      );
    });

    it('uses the level near-miss from levelProgress when XP is already met', () => {
      service.celebrateWrite({
        missions: [],
        levelProgress: {
          percentage: 80,
          currentLevel: 2,
          nextLevel: 3,
          xp: { current: 120, requiredForNext: 100, bandMinXp: 0 },
          missions: { current: 2, requiredForNext: 3 },
        },
        xpToast: { points: 10 },
      });

      expect(openFromComponent.calls.mostRecent().args[1].data.subtitle).toBe(
        'Falta 1 missão para o Nível 3'
      );
    });

    it('does not open anything when there is no XP toast, even with a near-miss', () => {
      service.celebrateWrite({ missions: [nearMission], xpToast: null });

      expect(openFromComponent).not.toHaveBeenCalled();
      expect(openSnack).not.toHaveBeenCalled();
    });
  });
});
