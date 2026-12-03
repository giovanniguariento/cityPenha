import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CreatorQrCode } from '../../shared/interface/qr-code.interface';
import { FeedbackService } from '../../shared/services/feedback.service';
import { MyQrCodesPage } from './my-qr-codes.page';
import { CreatorQrCodeService } from './services/creator-qr-code.service';

const item: CreatorQrCode = {
  id: 'qr-1',
  code: 'deadbeefdeadbeefdeadbeefdeadbeef',
  label: 'Entrada',
  xpReward: 30,
  coinReward: 2,
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  revokedAt: null,
  status: 'active',
  scanCount: 3,
  experience: { id: 'exp-1', slug: 'show', title: 'Show', status: 'published' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('MyQrCodesPage', () => {
  let fixture: ComponentFixture<MyQrCodesPage>;
  let component: MyQrCodesPage;
  let qrCodes: jasmine.SpyObj<CreatorQrCodeService>;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let router: Router;

  beforeEach(async () => {
    qrCodes = jasmine.createSpyObj('CreatorQrCodeService', [
      'listMine',
      'updateMine',
      'revokeMine',
    ]);
    feedback = jasmine.createSpyObj('FeedbackService', ['showSuccess', 'showError']);
    qrCodes.listMine.and.returnValue(of([item]));

    await TestBed.configureTestingModule({
      imports: [MyQrCodesPage],
      providers: [
        provideRouter([]),
        { provide: CreatorQrCodeService, useValue: qrCodes },
        { provide: FeedbackService, useValue: feedback },
        {
          provide: MatDialog,
          useValue: { open: () => ({ afterClosed: () => of(true) }) },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    fixture = TestBed.createComponent(MyQrCodesPage);
    component = fixture.componentInstance;
    component.renderThumbFn = jasmine
      .createSpy('renderThumb')
      .and.resolveTo('data:image/png;base64,thumb');
    component.composeFlyerFn = jasmine.createSpy('composeFlyer').and.resolveTo({
      dataUrl: 'data:image/png;base64,flyer',
      width: 864,
      height: 1152,
      qrRect: { x: 0, y: 0, width: 100, height: 100 },
    });
    fixture.detectChanges();
  });

  it('loads mine list on init', () => {
    expect(qrCodes.listMine).toHaveBeenCalled();
    expect(component.items()).toEqual([item]);
    expect(component.loading()).toBe(false);
  });

  it('hydrates QR thumbnails for list cards', async () => {
    await fixture.whenStable();
    expect(component.renderThumbFn).toHaveBeenCalled();
    expect(component.thumbFor(item)).toBe('data:image/png;base64,thumb');
  });

  it('navigates to edit', () => {
    component.editItem(item);
    expect(router.navigate).toHaveBeenCalledWith(['/meus-qr-codes', 'qr-1', 'editar']);
  });

  it('revokes an item after confirm', () => {
    const revoked = { ...item, status: 'revoked' as const, revokedAt: '2026-01-02T00:00:00.000Z' };
    qrCodes.revokeMine.and.returnValue(of(revoked));

    component.confirmRevoke(item);

    expect(qrCodes.revokeMine).toHaveBeenCalledWith('qr-1');
    expect(component.items()[0].status).toBe('revoked');
    expect(feedback.showSuccess).toHaveBeenCalled();
  });

  it('sets error state when list fails', () => {
    qrCodes.listMine.and.returnValue(throwError(() => ({ status: 500 })));
    component.load();
    expect(component.error()).toBeTruthy();
    expect(component.loading()).toBe(false);
  });

  it('opens flyer preview from Ver', async () => {
    await component.viewFlyer(item);
    expect(component.composeFlyerFn).toHaveBeenCalled();
    expect(component.previewDataUrl()).toBe('data:image/png;base64,flyer');
    expect(component.previewItem()?.id).toBe('qr-1');
  });
});
