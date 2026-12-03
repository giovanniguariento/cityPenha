/**
 * Regressão Must-have (feedback de missões):
 * - false→true abre toast; true→true silencioso
 * - seed() não dispara toast
 * - reset() limpa snapshot/fila
 * - completedAt ≤ 120s quando não há baseline
 * - fila: 2+ missões → toasts em sequência
 */
import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { MissionFeedbackService } from './mission-feedback.service';
import { CelebrationService } from './celebration.service';
import { GamificationStateService } from './gamification-state.service';
import { AuthService } from './auth.service';
import { HomeService } from '../../modules/home/services/home.service';
import { MissionApiItem } from '../interface/home.interface';
import { MissionCompletedToastComponent } from '../components/mission-completed-toast/mission-completed-toast.component';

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

describe('MissionFeedbackService', () => {
  let service: MissionFeedbackService;
  let openFromComponent: jasmine.Spy;
  let open: jasmine.Spy;
  let dismissSubjects: Subject<void>[];
  const user$ = new BehaviorSubject<{ uid: string } | null>(null);

  beforeEach(() => {
    dismissSubjects = [];
    openFromComponent = jasmine.createSpy('openFromComponent').and.callFake(() => {
      const dismissed = new Subject<void>();
      dismissSubjects.push(dismissed);
      return {
        afterDismissed: () => dismissed.asObservable(),
      } as unknown as MatSnackBarRef<MissionCompletedToastComponent>;
    });
    open = jasmine.createSpy('open').and.callFake(() => {
      const dismissed = new Subject<void>();
      dismissSubjects.push(dismissed);
      return { afterDismissed: () => dismissed.asObservable() } as unknown as MatSnackBarRef<never>;
    });

    TestBed.configureTestingModule({
      providers: [
        MissionFeedbackService,
        CelebrationService,
        GamificationStateService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: AuthService, useValue: { user$ } },
        {
          provide: HomeService,
          useValue: {
            getMissions: () => of([]),
            getMe: () => of(null),
            getFrequency: () => of(null),
          },
        },
        {
          provide: MatSnackBar,
          useValue: { openFromComponent, open },
        },
        { provide: MatDialog, useValue: { open: jasmine.createSpy('dialogOpen') } },
      ],
    });

    service = TestBed.inject(MissionFeedbackService);
    openFromComponent.calls.reset();
    dismissSubjects = [];
    // Recreate spy callFake after reset keeps same implementation
    openFromComponent.and.callFake(() => {
      const dismissed = new Subject<void>();
      dismissSubjects.push(dismissed);
      return {
        afterDismissed: () => dismissed.asObservable(),
      } as unknown as MatSnackBarRef<MissionCompletedToastComponent>;
    });
  });

  afterEach(() => {
    user$.next(null);
    service.reset();
  });

  it('seed does not open toast', () => {
    service.seed([
      mission({ id: 'm1', title: 'A', completed: true, completedAt: new Date().toISOString() }),
    ]);
    expect(openFromComponent).not.toHaveBeenCalled();
  });

  it('handleMissionsUpdate false→true opens toast and returns true', () => {
    service.seed([mission({ id: 'm1', title: 'Ler', completed: false })]);
    const anyNew = service.handleMissionsUpdate([
      mission({ id: 'm1', title: 'Ler', completed: true, completedAt: new Date().toISOString() }),
    ]);
    expect(anyNew).toBe(true);
    expect(openFromComponent).toHaveBeenCalledTimes(1);
    expect(openFromComponent.calls.mostRecent().args[0]).toBe(MissionCompletedToastComponent);
    expect(openFromComponent.calls.mostRecent().args[1].data).toEqual(
      jasmine.objectContaining({ title: 'Ler', coinReward: 10, xpReward: 5 })
    );
  });

  it('handleMissionsUpdate true→true is silent', () => {
    service.seed([mission({ id: 'm1', title: 'Ler', completed: true })]);
    const anyNew = service.handleMissionsUpdate([
      mission({ id: 'm1', title: 'Ler', completed: true, completedAt: new Date().toISOString() }),
    ]);
    expect(anyNew).toBe(false);
    expect(openFromComponent).not.toHaveBeenCalled();
  });

  it('without baseline, only recent completedAt opens toast', () => {
    const recent = service.handleMissionsUpdate([
      mission({
        id: 'm-new',
        title: 'Nova',
        completed: true,
        completedAt: new Date().toISOString(),
      }),
    ]);
    expect(recent).toBe(true);
    expect(openFromComponent).toHaveBeenCalledTimes(1);

    service.reset();
    openFromComponent.calls.reset();
    dismissSubjects = [];

    const old = service.handleMissionsUpdate([
      mission({
        id: 'm-old',
        title: 'Velha',
        completed: true,
        completedAt: new Date(Date.now() - 200_000).toISOString(),
      }),
    ]);
    expect(old).toBe(false);
    expect(openFromComponent).not.toHaveBeenCalled();
  });

  it('reset clears snapshot so a later true→true after re-seed stays silent', () => {
    service.seed([mission({ id: 'm1', title: 'Ler', completed: false })]);
    service.handleMissionsUpdate([
      mission({ id: 'm1', title: 'Ler', completed: true, completedAt: new Date().toISOString() }),
    ]);
    expect(openFromComponent).toHaveBeenCalledTimes(1);

    service.reset();
    openFromComponent.calls.reset();

    service.seed([mission({ id: 'm1', title: 'Ler', completed: true })]);
    const again = service.handleMissionsUpdate([
      mission({ id: 'm1', title: 'Ler', completed: true, completedAt: new Date().toISOString() }),
    ]);
    expect(again).toBe(false);
    expect(openFromComponent).not.toHaveBeenCalled();
  });

  it('queues multiple new missions and shows them in order after dismiss', () => {
    service.seed([
      mission({ id: 'm1', title: 'Uma', completed: false }),
      mission({ id: 'm2', title: 'Duas', completed: false }),
    ]);

    const anyNew = service.handleMissionsUpdate([
      mission({ id: 'm1', title: 'Uma', completed: true, coinReward: 1, xpReward: 1 }),
      mission({ id: 'm2', title: 'Duas', completed: true, coinReward: 2, xpReward: 2 }),
    ]);
    expect(anyNew).toBe(true);
    expect(openFromComponent).toHaveBeenCalledTimes(1);
    expect(openFromComponent.calls.mostRecent().args[1].data.title).toBe('Uma');

    dismissSubjects[0].next();
    dismissSubjects[0].complete();

    expect(openFromComponent).toHaveBeenCalledTimes(2);
    expect(openFromComponent.calls.mostRecent().args[1].data.title).toBe('Duas');
  });

  it('reset clears pending toast queue', () => {
    service.seed([
      mission({ id: 'm1', title: 'Uma', completed: false }),
      mission({ id: 'm2', title: 'Duas', completed: false }),
    ]);
    service.handleMissionsUpdate([
      mission({ id: 'm1', title: 'Uma', completed: true }),
      mission({ id: 'm2', title: 'Duas', completed: true }),
    ]);
    expect(openFromComponent).toHaveBeenCalledTimes(1);

    service.reset();
    openFromComponent.calls.reset();

    dismissSubjects[0]?.next();
    dismissSubjects[0]?.complete();

    expect(openFromComponent).not.toHaveBeenCalled();
  });

  it('empty missions returns false', () => {
    expect(service.handleMissionsUpdate([])).toBe(false);
    expect(service.handleMissionsUpdate(null)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  describe('revocation feedback (P0-09)', () => {
    const REVOCATION_CONFIG = jasmine.objectContaining({
      duration: 5200,
      panelClass: ['app-feedback-snackbar', 'app-feedback-snackbar--info'],
    });

    it('comment delete: shows a neutral toast even when the missions list is empty', () => {
      const anyNew = service.handleMissionsUpdate(
        [],
        [{ source: 'COMMENT_XP:c1', reason: 'revoked', coinsDelta: 0, xpDelta: -1 }]
      );

      expect(anyNew).toBe(false);
      expect(openFromComponent).not.toHaveBeenCalled();
      expect(open).toHaveBeenCalledOnceWith('−1 XP (comentário removido)', 'OK', REVOCATION_CONFIG);
    });

    it('comment delete without missions payload still announces the revocation', () => {
      service.handleMissionsUpdate(undefined, [
        { source: 'EXPERIENCE_COMMENT_XP:c9', reason: 'revoked', coinsDelta: 0, xpDelta: -1 },
      ]);
      expect(open).toHaveBeenCalledOnceWith('−1 XP (comentário removido)', 'OK', REVOCATION_CONFIG);
    });

    it('unlike reverting like_10_posts: names the mission and marks it not completed', () => {
      service.seed([mission({ id: 'm-like', title: 'Curtir 10 publicações', completed: true })]);

      const anyNew = service.handleMissionsUpdate(
        [mission({ id: 'm-like', title: 'Curtir 10 publicações', completed: false, progress: 9 })],
        [{ source: 'MISSION:m-like', reason: 'revoked', coinsDelta: -50, xpDelta: -20 }]
      );

      expect(anyNew).toBe(false);
      expect(open).toHaveBeenCalledOnceWith(
        '−20 XP · −50 moedas (missão “Curtir 10 publicações” revertida)',
        'OK',
        REVOCATION_CONFIG
      );

      // Re-liking afterwards is a fresh false→true transition (snapshot was updated).
      open.calls.reset();
      dismissSubjects[0].next();
      service.handleMissionsUpdate([
        mission({ id: 'm-like', title: 'Curtir 10 publicações', completed: true, progress: 10 }),
      ]);
      expect(openFromComponent).toHaveBeenCalledTimes(1);
    });

    it('granted-only rewards never open a revocation toast', () => {
      service.handleMissionsUpdate(
        [],
        [{ source: 'COMMENT_XP:c1', reason: 'granted', coinsDelta: 0, xpDelta: 1 }]
      );
      expect(open).not.toHaveBeenCalled();
    });

    it('queues the revocation after a mission toast instead of replacing it', () => {
      service.seed([mission({ id: 'm1', title: 'Ler', completed: false })]);

      service.handleMissionsUpdate(
        [mission({ id: 'm1', title: 'Ler', completed: true, completedAt: new Date().toISOString() })],
        [{ source: 'COMMENT_XP:c1', reason: 'revoked', coinsDelta: 0, xpDelta: -1 }]
      );

      expect(openFromComponent).toHaveBeenCalledTimes(1);
      expect(open).not.toHaveBeenCalled();

      dismissSubjects[0].next();

      expect(open).toHaveBeenCalledOnceWith('−1 XP (comentário removido)', 'OK', REVOCATION_CONFIG);
    });
  });

  it('late auth GET seed is ignored after invalidatePendingSeed (generation)', () => {
    const missions$ = new Subject<MissionApiItem[]>();
    TestBed.resetTestingModule();
    dismissSubjects = [];
    openFromComponent = jasmine.createSpy('openFromComponent').and.callFake(() => {
      const dismissed = new Subject<void>();
      dismissSubjects.push(dismissed);
      return {
        afterDismissed: () => dismissed.asObservable(),
      } as unknown as MatSnackBarRef<MissionCompletedToastComponent>;
    });
    const localUser$ = new BehaviorSubject<{ uid: string } | null>(null);
    TestBed.configureTestingModule({
      providers: [
        MissionFeedbackService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: AuthService, useValue: { user$: localUser$ } },
        { provide: HomeService, useValue: { getMissions: () => missions$.asObservable() } },
        { provide: MatSnackBar, useValue: { openFromComponent } },
      ],
    });
    const svc = TestBed.inject(MissionFeedbackService);
    localUser$.next({ uid: 'u1' });

    // Write starts while GET is in flight
    svc.invalidatePendingSeed();

    // Stale GET returns completed mission — must not become the baseline
    missions$.next([
      mission({
        id: 'm1',
        title: 'Ler',
        completed: true,
        completedAt: new Date().toISOString(),
      }),
    ]);

    const anyNew = svc.handleMissionsUpdate([
      mission({
        id: 'm1',
        title: 'Ler',
        completed: true,
        completedAt: new Date().toISOString(),
      }),
    ]);
    expect(anyNew).toBe(true);
    expect(openFromComponent).toHaveBeenCalledTimes(1);
    localUser$.next(null);
  });
});
