import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AdminQrCode } from '../../../../shared/interface/admin.interface';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { AdminService } from '../../services/admin.service';
import { AdminQrCodesListPage } from './qr-codes-list.page';

const qr = (overrides: Partial<AdminQrCode> = {}): AdminQrCode => ({
  id: 'qr-1',
  code: 'abc123',
  label: 'Check-in · Arte',
  xpReward: 50,
  coinReward: 0,
  expiresAt: '2030-01-01T12:00:00.000Z',
  revokedAt: null,
  status: 'active',
  scanCount: 1,
  experience: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('AdminQrCodesListPage', () => {
  let fixture: ComponentFixture<AdminQrCodesListPage>;
  let component: AdminQrCodesListPage;
  let admin: jasmine.SpyObj<AdminService>;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let router: Router;
  let root: HTMLElement;

  const rowsEls = () => Array.from(root.querySelectorAll<HTMLElement>('tbody tr'));
  const openMenu = (row: number) => {
    rowsEls()[row].querySelector<HTMLButtonElement>('.row-menu__trigger')!.click();
    fixture.detectChanges();
  };
  const menuLabels = () =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')).map((b) =>
      b.textContent?.trim()
    );
  const clickItem = (label: string) => {
    const btn = Array.from(
      root.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')
    ).find((b) => b.textContent?.trim() === label)!;
    btn.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    admin = jasmine.createSpyObj('AdminService', ['listQrCodes', 'updateQrCode', 'revokeQrCode']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showSuccess', 'showError']);
    admin.listQrCodes.and.returnValue(
      of([qr(), qr({ id: 'qr-2', label: 'Revogado', status: 'revoked', revokedAt: '2026-02-01T00:00:00.000Z' })])
    );

    await TestBed.configureTestingModule({
      imports: [AdminQrCodesListPage],
      providers: [
        provideRouter([]),
        { provide: AdminService, useValue: admin },
        { provide: FeedbackService, useValue: feedback },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(AdminQrCodesListPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  it('renders one 3-dot menu per row instead of inline action buttons', () => {
    expect(rowsEls().length).toBe(2);
    rowsEls().forEach((row) => {
      expect(row.querySelectorAll('.row-menu__trigger').length).toBe(1);
      expect(row.querySelector('td.actions .btn-ghost')).toBeNull();
    });
  });

  it('shows all five actions for an active QR code', () => {
    openMenu(0);
    expect(menuLabels()).toEqual(['Ver', 'Baixar', 'Editar', 'Renovar', 'Excluir']);
  });

  it('shows only Ver, Baixar and Editar for a revoked QR code', () => {
    openMenu(1);
    expect(menuLabels()).toEqual(['Ver', 'Baixar', 'Editar']);
  });

  it('Editar navigates to the edit route of that QR code', () => {
    openMenu(0);
    clickItem('Editar');
    expect(router.navigate).toHaveBeenCalledWith(['/admin/qr-codes', 'qr-1']);
  });

  it('Excluir revokes the QR code when confirmed and updates the row state', () => {
    spyOn(window, 'confirm').and.returnValue(true);
    admin.revokeQrCode.and.returnValue(
      of(qr({ status: 'revoked', revokedAt: '2026-03-01T00:00:00.000Z' }))
    );

    openMenu(0);
    clickItem('Excluir');

    expect(admin.revokeQrCode).toHaveBeenCalledOnceWith('qr-1');
    expect(component.items()[0].status).toBe('revoked');
    expect(feedback.showSuccess).toHaveBeenCalledWith('QR Code revogado');
    openMenu(0);
    expect(menuLabels()).toEqual(['Ver', 'Baixar', 'Editar']);
  });

  it('Excluir does nothing when the confirmation is declined', () => {
    spyOn(window, 'confirm').and.returnValue(false);

    openMenu(0);
    clickItem('Excluir');

    expect(admin.revokeQrCode).not.toHaveBeenCalled();
    expect(component.items()[0].status).toBe('active');
  });

  it('Excluir surfaces an error and keeps the row when the API fails', () => {
    spyOn(window, 'confirm').and.returnValue(true);
    admin.revokeQrCode.and.returnValue(throwError(() => new Error('boom')));

    openMenu(0);
    clickItem('Excluir');

    expect(feedback.showError).toHaveBeenCalled();
    expect(component.items()[0].status).toBe('active');
    expect(component.busyId()).toBeNull();
  });

  it('Renovar rejects a past date without calling the API', () => {
    spyOn(window, 'prompt').and.returnValue('2000-01-01');

    openMenu(0);
    clickItem('Renovar');

    expect(admin.updateQrCode).not.toHaveBeenCalled();
    expect(feedback.showError).toHaveBeenCalledWith('Informe uma data futura válida.');
  });

  it('Renovar sends the new expiry as ISO for a valid future date', () => {
    const future = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    spyOn(window, 'prompt').and.returnValue(future.toISOString());
    admin.updateQrCode.and.returnValue(of(qr({ expiresAt: future.toISOString() })));

    openMenu(0);
    clickItem('Renovar');

    expect(admin.updateQrCode).toHaveBeenCalledOnceWith('qr-1', { expiresAt: future.toISOString() });
    expect(component.items()[0].expiresAt).toBe(future.toISOString());
  });

  it('disables Renovar and Excluir while the row is busy', () => {
    component.busyId.set('qr-1');
    fixture.detectChanges();
    openMenu(0);

    const byLabel = (label: string) =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')).find(
        (b) => b.textContent?.trim() === label
      )!;
    expect(byLabel('Renovar').disabled).toBeTrue();
    expect(byLabel('Excluir').disabled).toBeTrue();
    expect(byLabel('Editar').disabled).toBeFalse();
  });

  it('Ver opens a flyer preview composed with the QR deeplink', async () => {
    const composed = {
      dataUrl: 'data:image/png;base64,flyerpreview',
      width: 864,
      height: 1152,
      qrRect: { x: 174, y: 170, width: 517, height: 517 },
    };
    const composeSpy = spyOn(component, 'composeFlyerFn').and.resolveTo(composed);

    openMenu(0);
    clickItem('Ver');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(composeSpy).toHaveBeenCalledWith(jasmine.stringMatching(/\/qr\/abc123$/));
    expect(component.previewDataUrl()).toBe(composed.dataUrl);
    const img = root.querySelector<HTMLImageElement>('.qr-preview__flyer');
    expect(img?.getAttribute('src')).toBe(composed.dataUrl);
    expect(img?.getAttribute('alt')).toBe('Cartaz com QR Code');
  });

  it('Baixar downloads the composed flyer PNG (not a bare QR)', async () => {
    const composed = {
      dataUrl: 'data:image/png;base64,flyerdownload',
      width: 864,
      height: 1152,
      qrRect: { x: 174, y: 170, width: 517, height: 517 },
    };
    const composeSpy = spyOn(component, 'composeFlyerFn').and.resolveTo(composed);

    const clickSpy = jasmine.createSpy('anchorClick');
    const realCreate = document.createElement.bind(document);
    spyOn(document, 'createElement').and.callFake(((tagName: string, options?: ElementCreationOptions) => {
      const el = realCreate(tagName, options);
      if (tagName.toLowerCase() === 'a') {
        spyOn(el as HTMLAnchorElement, 'click').and.callFake(clickSpy);
      }
      return el;
    }) as typeof document.createElement);

    openMenu(0);
    clickItem('Baixar');
    await fixture.whenStable();

    expect(composeSpy).toHaveBeenCalledWith(jasmine.stringMatching(/\/qr\/abc123$/));
    expect(clickSpy).toHaveBeenCalled();
    const created = (document.createElement as jasmine.Spy).calls
      .all()
      .map((c) => c.returnValue as HTMLElement)
      .find((el) => el.tagName === 'A') as HTMLAnchorElement;
    expect(created.href).toContain('data:image/png;base64,flyerdownload');
    expect(created.download).toMatch(/^qr-flyer-check-in/);
    expect(feedback.showSuccess).toHaveBeenCalledWith('Download iniciado');
  });
});
