import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { LoginRequiredDialogComponent } from '../components/login-required-dialog/login-required-dialog.component';
import { AuthIntentService } from './auth-intent.service';
import { CelebrationService } from './celebration.service';
import { FeedbackService } from './feedback.service';
import { GamificationStateService } from './gamification-state.service';
import { MissionFeedbackService } from './mission-feedback.service';
import {
  QR_ALREADY_SCANNED_MSG,
  QR_NOT_CITYPENHA_MSG,
  QrCheckinService,
} from './qr-checkin.service';

describe('QrCheckinService', () => {
  let service: QrCheckinService;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let celebration: jasmine.SpyObj<CelebrationService>;
  let missionFeedback: jasmine.SpyObj<MissionFeedbackService>;
  let gamification: jasmine.SpyObj<GamificationStateService>;
  let routerNavigate: jasmine.Spy;
  let dialog: jasmine.SpyObj<MatDialog>;
  let authStub: { currentUser: { uid: string } | null };
  let routerStub: { url: string; navigate: jasmine.Spy };

  beforeEach(() => {
    feedback = jasmine.createSpyObj('FeedbackService', ['showError', 'showSuccess', 'showInfo']);
    celebration = jasmine.createSpyObj('CelebrationService', [
      'showInfo',
      'openQrCheckinSuccess',
      'celebrateWrite',
    ]);
    celebration.openQrCheckinSuccess.and.resolveTo({ action: 'dismiss' });
    missionFeedback = jasmine.createSpyObj('MissionFeedbackService', [
      'invalidatePendingSeed',
      'handleMissionsUpdate',
      'consumeMissionUpdate',
    ]);
    missionFeedback.consumeMissionUpdate.and.returnValue({
      newlyCompleted: [{ id: 'm1', title: 'QR', coinReward: 10, xpReward: 5 } as never],
      revocationMessage: null,
    });
    gamification = jasmine.createSpyObj('GamificationStateService', ['applyWriteSnapshot']);
    gamification.applyWriteSnapshot.and.returnValue({
      leveledUp: false,
      previousLevelNumber: 1,
      newLevelNumber: 1,
      levelTitle: null,
      levelIconUrl: null,
      levelUpBonusXp: 0,
      levelUpBonusCoins: 0,
      newBadges: [],
      xpIncreased: true,
      coinsIncreased: true,
    });
    routerNavigate = jasmine.createSpy('navigate');
    routerStub = { url: '/home', navigate: routerNavigate };
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    authStub = { currentUser: { uid: 'u1' } };

    TestBed.configureTestingModule({
      providers: [
        QrCheckinService,
        AuthIntentService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: Auth, useValue: authStub },
        { provide: MatDialog, useValue: dialog },
        { provide: Router, useValue: routerStub },
        { provide: FeedbackService, useValue: feedback },
        { provide: CelebrationService, useValue: celebration },
        { provide: MissionFeedbackService, useValue: missionFeedback },
        { provide: GamificationStateService, useValue: gamification },
        {
          provide: HttpClient,
          useValue: {
            post: () =>
              of({
                data: {
                  status: 'granted',
                  xpGranted: 50,
                  coinsGranted: 10,
                  scanDay: '2026-12-01',
                  experience: { id: 'e1', slug: 'festa', title: 'Festa', venue: 'Praça' },
                  missions: [],
                  rewards: [],
                },
              }),
          },
        },
      ],
    });

    service = TestBed.inject(QrCheckinService);
  });

  it('scanErrorMessage maps expired and invalid reasons', () => {
    expect(
      service.scanErrorMessage(
        new HttpErrorResponse({
          status: 404,
          error: { error: 'NOT_FOUND', message: 'x', details: { reason: 'expired' } },
        })
      )
    ).toContain('expirou');

    expect(
      service.scanErrorMessage(
        new HttpErrorResponse({
          status: 404,
          error: { error: 'NOT_FOUND', message: 'x', details: { reason: 'invalid' } },
        })
      )
    ).toContain('inválido');
  });

  it('handleRawPayload rejects non-CityPenha payloads', async () => {
    const res = await service.handleRawPayload('https://evil.example/nope');
    expect(res).toBeNull();
    expect(feedback.showError).toHaveBeenCalledWith(QR_NOT_CITYPENHA_MSG);
  });

  it('applyScanResult for already_scanned_today uses neutral info (never showError)', async () => {
    routerStub.url = '/experiencias/festa';

    await service.applyScanResult({
      status: 'already_scanned_today',
      xpGranted: 50,
      coinsGranted: 10,
      experience: { id: 'e1', slug: 'festa', title: 'Festa' },
      missions: [],
    });

    expect(celebration.showInfo).toHaveBeenCalledWith(QR_ALREADY_SCANNED_MSG, 4500);
    expect(feedback.showError).not.toHaveBeenCalled();
    expect(routerNavigate).not.toHaveBeenCalled();
  });

  it('applyScanResult for granted opens check-in success sheet with XP+coins and does not steal navigation', async () => {
    routerStub.url = '/home';

    await service.applyScanResult({
      status: 'granted',
      xpGranted: 50,
      coinsGranted: 10,
      experience: { id: 'e1', slug: 'festa', title: 'Festa', venue: 'Praça' },
      missions: [{ id: 'm1', title: 'QR', completed: true } as never],
    });

    expect(celebration.openQrCheckinSuccess).toHaveBeenCalled();
    const [scanArg, opts] = celebration.openQrCheckinSuccess.calls.mostRecent().args;
    expect(scanArg.xpGranted).toBe(50);
    expect(scanArg.coinsGranted).toBe(10);
    expect(opts?.newlyCompleted?.length).toBe(1);
    expect(routerNavigate).not.toHaveBeenCalled();
  });

  it('applyScanResult navigates only when the success sheet CTA asks for the experience', async () => {
    celebration.openQrCheckinSuccess.and.resolveTo({
      action: 'view-experience',
      slug: 'festa',
    });

    await service.applyScanResult({
      status: 'granted',
      xpGranted: 50,
      coinsGranted: 10,
      experience: { id: 'e1', slug: 'festa', title: 'Festa' },
      missions: [],
    });

    expect(routerNavigate).toHaveBeenCalledWith(['/experiencias', 'festa']);
  });

  it('openScanner asks login when unauthenticated, without a hardcoded +50 points promise', async () => {
    authStub.currentUser = null;
    routerStub.url = '/experiencias/festa';

    await service.openScanner();

    expect(dialog.open).toHaveBeenCalledTimes(1);
    const [component, config] = dialog.open.calls.mostRecent().args as [
      unknown,
      { data: Record<string, unknown> },
    ];
    expect(component).toBe(LoginRequiredDialogComponent);
    expect(config.data).toEqual({
      action: 'qr',
      returnUrl: '/experiencias/festa',
    });
    expect('points' in config.data).toBe(false);
  });

  it('redeemCode with openLoginDialog:false returns null for guests without opening any dialog', async () => {
    authStub.currentUser = null;
    const http = TestBed.inject(HttpClient) as unknown as { post: jasmine.Spy };
    spyOn(http, 'post').and.callThrough();

    const res = await service.redeemCode('abc123', { openLoginDialog: false });

    expect(res).toBeNull();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(http.post).not.toHaveBeenCalled();
    expect(feedback.showError).not.toHaveBeenCalled();
  });

  it('redeemCode for guests opens the login dialog by default with the sanitized /qr return URL and pending action', async () => {
    authStub.currentUser = null;

    const res = await service.redeemCode('abc123');

    expect(res).toBeNull();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    const [component, config] = dialog.open.calls.mostRecent().args as [
      unknown,
      { data: Record<string, unknown> },
    ];
    expect(component).toBe(LoginRequiredDialogComponent);
    expect(config.data).toEqual({
      action: 'qr',
      returnUrl: '/qr/abc123',
      pendingAction: { type: 'qr-checkin', code: 'abc123' },
    });
  });

  it('redeemCode for an authenticated user posts the normalized code and returns the scan result', async () => {
    const http = TestBed.inject(HttpClient) as unknown as { post: jasmine.Spy };
    spyOn(http, 'post').and.callThrough();

    const res = await service.redeemCode('  abc123  ', { openLoginDialog: false });

    expect(dialog.open).not.toHaveBeenCalled();
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post.calls.mostRecent().args[0]).toMatch(/\/qr-codes\/scan$/);
    expect(http.post.calls.mostRecent().args[1]).toEqual({ code: 'abc123' });
    expect(res?.status).toBe('granted');
    expect(missionFeedback.invalidatePendingSeed).toHaveBeenCalled();
  });
});
