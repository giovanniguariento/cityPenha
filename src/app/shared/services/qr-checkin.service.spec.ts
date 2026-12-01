import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { FeedbackService } from './feedback.service';
import { MissionFeedbackService } from './mission-feedback.service';
import {
  QR_ALREADY_SCANNED_MSG,
  QR_NOT_CITYPENHA_MSG,
  QrCheckinService,
} from './qr-checkin.service';

describe('QrCheckinService', () => {
  let service: QrCheckinService;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let missionFeedback: jasmine.SpyObj<MissionFeedbackService>;
  let routerNavigate: jasmine.Spy;
  let dialog: jasmine.SpyObj<MatDialog>;
  let authStub: { currentUser: { uid: string } | null };
  let routerStub: { url: string; navigate: jasmine.Spy };

  beforeEach(() => {
    feedback = jasmine.createSpyObj('FeedbackService', ['showError', 'showSuccess']);
    missionFeedback = jasmine.createSpyObj('MissionFeedbackService', [
      'invalidatePendingSeed',
      'handleMissionsUpdate',
    ]);
    routerNavigate = jasmine.createSpy('navigate');
    routerStub = { url: '/home', navigate: routerNavigate };
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    authStub = { currentUser: { uid: 'u1' } };

    TestBed.configureTestingModule({
      providers: [
        QrCheckinService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: Auth, useValue: authStub },
        { provide: MatDialog, useValue: dialog },
        {
          provide: MatSnackBar,
          useValue: jasmine.createSpyObj('MatSnackBar', ['openFromComponent']),
        },
        { provide: Router, useValue: routerStub },
        { provide: FeedbackService, useValue: feedback },
        { provide: MissionFeedbackService, useValue: missionFeedback },
        {
          provide: HttpClient,
          useValue: {
            post: () =>
              of({
                data: {
                  status: 'granted',
                  xpGranted: 50,
                  coinsGranted: 0,
                  experience: { id: 'e1', slug: 'festa', title: 'Festa' },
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

  it('applyScanResult shows daily limit message and skips navigate on same page', () => {
    routerStub.url = '/experiencias/festa';

    service.applyScanResult({
      status: 'already_scanned_today',
      xpGranted: 50,
      coinsGranted: 0,
      experience: { id: 'e1', slug: 'festa', title: 'Festa' },
      missions: [],
    });

    expect(missionFeedback.handleMissionsUpdate).toHaveBeenCalled();
    expect(feedback.showError).toHaveBeenCalledWith(QR_ALREADY_SCANNED_MSG, 4500);
    expect(routerNavigate).not.toHaveBeenCalled();
  });

  it('applyScanResult navigates when user is not on the event page', () => {
    routerStub.url = '/home';

    service.applyScanResult({
      status: 'granted',
      xpGranted: 50,
      coinsGranted: 0,
      experience: { id: 'e1', slug: 'festa', title: 'Festa' },
      missions: [],
    });

    expect(routerNavigate).toHaveBeenCalledWith(['/experiencias', 'festa']);
  });

  it('openScanner asks login when unauthenticated', async () => {
    authStub.currentUser = null;
    await service.openScanner();
    expect(dialog.open).toHaveBeenCalled();
  });
});
