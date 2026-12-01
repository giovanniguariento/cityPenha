import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import QRCode from 'qrcode';
import { AdminQrCode, AdminQrCodeStatus } from '../../../../shared/interface/admin.interface';
import { SITE_URL } from '../../../../shared/constants/site-url';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error-message';
import { AdminService } from '../../services/admin.service';
import {
  AdminRowMenuComponent,
  AdminRowMenuItem,
} from '../../components/admin-row-menu/admin-row-menu.component';

export type QrCodeMenuAction = 'view' | 'download' | 'edit' | 'renew' | 'revoke';

@Component({
  selector: 'app-admin-qr-codes-list',
  standalone: true,
  imports: [RouterLink, DatePipe, AdminRowMenuComponent],
  templateUrl: './qr-codes-list.page.html',
  styleUrl: './qr-codes-list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminQrCodesListPage {
  private readonly admin = inject(AdminService);
  private readonly feedback = inject(FeedbackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<AdminQrCode[]>([]);
  readonly busyId = signal<string | null>(null);

  /** Cada linha com seu menu de ações (Renovar/Excluir só para QR não revogado). */
  readonly rows = computed(() =>
    this.items().map((item) => ({ item, menu: this.buildMenu(item, this.busyId() === item.id) }))
  );
  readonly previewDataUrl = signal<string | null>(null);
  readonly previewLabel = signal<string | null>(null);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.admin
      .listQrCodes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.items.set(list);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(apiErrorMessage(err, 'Não foi possível carregar os QR Codes.'));
        },
      });
  }

  private buildMenu(item: AdminQrCode, busy: boolean): AdminRowMenuItem[] {
    const menu: AdminRowMenuItem[] = [
      { id: 'view', label: 'Ver' },
      { id: 'download', label: 'Baixar' },
      { id: 'edit', label: 'Editar' },
    ];
    if (item.status !== 'revoked') {
      menu.push(
        { id: 'renew', label: 'Renovar', disabled: busy },
        { id: 'revoke', label: 'Excluir', danger: true, disabled: busy }
      );
    }
    return menu;
  }

  onMenuAction(item: AdminQrCode, action: string): void {
    switch (action as QrCodeMenuAction) {
      case 'view':
        void this.showQr(item);
        break;
      case 'download':
        void this.downloadQr(item);
        break;
      case 'edit':
        void this.router.navigate(['/admin/qr-codes', item.id]);
        break;
      case 'renew':
        this.renew(item);
        break;
      case 'revoke':
        this.revoke(item);
        break;
    }
  }

  statusLabel(status: AdminQrCodeStatus): string {
    switch (status) {
      case 'active':
        return 'ATIVO';
      case 'expired':
        return 'EXPIRADO';
      case 'revoked':
        return 'REVOGADO';
      case 'event_unavailable':
        return 'EVENTO INDISPONÍVEL';
      default:
        return status;
    }
  }

  qrUrl(code: string): string {
    return `${SITE_URL}/qr/${code}`;
  }

  async showQr(item: AdminQrCode): Promise<void> {
    try {
      const url = this.qrUrl(item.code);
      const dataUrl = await QRCode.toDataURL(url, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      this.previewDataUrl.set(dataUrl);
      this.previewLabel.set(item.label);
    } catch {
      this.feedback.showError('Não foi possível gerar a imagem do QR Code.');
    }
  }

  closePreview(): void {
    this.previewDataUrl.set(null);
    this.previewLabel.set(null);
  }

  async downloadQr(item: AdminQrCode): Promise<void> {
    try {
      const url = this.qrUrl(item.code);
      const dataUrl = await QRCode.toDataURL(url, {
        width: 512,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `qr-${item.label.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || item.code}.png`;
      a.click();
      this.feedback.showSuccess('Download iniciado');
    } catch {
      this.feedback.showError('Não foi possível baixar o QR Code.');
    }
  }

  renew(item: AdminQrCode): void {
    if (this.busyId() || item.status === 'revoked') return;
    const raw = window.prompt(
      'Nova data/hora de validade (YYYY-MM-DD ou ISO completo):',
      item.expiresAt.slice(0, 16)
    );
    if (!raw?.trim()) return;
    const parsed = new Date(raw.trim());
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      this.feedback.showError('Informe uma data futura válida.');
      return;
    }
    this.busyId.set(item.id);
    this.admin
      .updateQrCode(item.id, { expiresAt: parsed.toISOString() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.items.update((list) => list.map((it) => (it.id === updated.id ? updated : it)));
          this.busyId.set(null);
          this.feedback.showSuccess('QR Code renovado');
        },
        error: (err) => {
          this.busyId.set(null);
          this.feedback.showError(apiErrorMessage(err, 'Não foi possível renovar o QR Code.'));
        },
      });
  }

  revoke(item: AdminQrCode): void {
    if (this.busyId() || item.status === 'revoked') return;
    const ok = window.confirm(
      `Revogar o QR “${item.label}”? Ele deixará de dar pontos e de redirecionar. O histórico de leituras permanece.`
    );
    if (!ok) return;
    this.busyId.set(item.id);
    this.admin
      .revokeQrCode(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.items.update((list) => list.map((it) => (it.id === updated.id ? updated : it)));
          this.busyId.set(null);
          this.feedback.showSuccess('QR Code revogado');
        },
        error: (err) => {
          this.busyId.set(null);
          this.feedback.showError(apiErrorMessage(err, 'Não foi possível revogar o QR Code.'));
        },
      });
  }
}
