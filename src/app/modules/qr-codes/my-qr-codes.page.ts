import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { APP_ASSETS } from '../../shared/constants/app-assets';
import { SITE_URL } from '../../shared/constants/site-url';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { MineListCardComponent } from '../../shared/components/mine-list-card/mine-list-card.component';
import {
  CreatorQrCode,
  CreatorQrCodeStatus,
} from '../../shared/interface/qr-code.interface';
import { FeedbackService } from '../../shared/services/feedback.service';
import { apiErrorMessage } from '../../shared/utils/api-error-message';
import { composeQrPromoFlyer } from '../../shared/utils/compose-qr-promo-flyer';
import { downloadDataUrlImage } from '../../shared/utils/download-data-url';
import { renderQrThumbnailDataUrl } from '../../shared/utils/qr-thumbnail';
import { CreatorQrCodeService } from './services/creator-qr-code.service';

@Component({
  selector: 'app-my-qr-codes',
  standalone: true,
  imports: [RouterLink, MineListCardComponent],
  templateUrl: './my-qr-codes.page.html',
  styleUrl: './my-qr-codes.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyQrCodesPage implements OnInit {
  private readonly qrCodes = inject(CreatorQrCodeService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly feedback = inject(FeedbackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly platformId = inject(PLATFORM_ID);

  readonly logoUrl = APP_ASSETS.logo;
  readonly items = signal<CreatorQrCode[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly openMenuId = signal<string | null>(null);
  readonly previewDataUrl = signal<string | null>(null);
  readonly previewLabel = signal<string | null>(null);
  readonly previewItem = signal<CreatorQrCode | null>(null);
  readonly downloading = signal(false);
  /** id → small QR data URL for list thumbs (client-only). */
  readonly thumbById = signal<Record<string, string>>({});

  composeFlyerFn = composeQrPromoFlyer;
  renderThumbFn = renderQrThumbnailDataUrl;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.qrCodes
      .listMine()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.items.set(list);
          this.loading.set(false);
          void this.hydrateThumbnails(list);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(apiErrorMessage(err, 'Não foi possível carregar seus QR Codes.'));
        },
      });
  }

  retry(): void {
    this.load();
  }

  toggleMenu(id: string, event: Event): void {
    event.stopPropagation();
    this.openMenuId.update((current) => (current === id ? null : id));
  }

  closeMenu(): void {
    this.openMenuId.set(null);
  }

  statusLabel(status: CreatorQrCodeStatus): string {
    switch (status) {
      case 'active':
        return 'Ativo';
      case 'expired':
        return 'Expirado';
      case 'revoked':
        return 'Revogado';
      case 'event_unavailable':
        return 'Evento indisponível';
      default:
        return status;
    }
  }

  subtitleFor(item: CreatorQrCode): string[] {
    const parts = [this.statusLabel(item.status), `+${item.xpReward} XP`];
    if (item.coinReward > 0) parts.push(`${item.coinReward} Moedas`);
    return parts;
  }

  qrUrl(code: string): string {
    return `${SITE_URL}/qr/${code}`;
  }

  thumbFor(item: CreatorQrCode): string | null {
    return this.thumbById()[item.id] ?? null;
  }

  async viewFlyer(item: CreatorQrCode): Promise<void> {
    this.closeMenu();
    try {
      const flyer = await this.composeFlyerFn(this.qrUrl(item.code));
      this.previewDataUrl.set(flyer.dataUrl);
      this.previewLabel.set(item.label);
      this.previewItem.set(item);
      this.cdr.markForCheck();
    } catch {
      this.feedback.showError('Não foi possível gerar a imagem do QR Code.');
    }
  }

  closePreview(): void {
    this.previewDataUrl.set(null);
    this.previewLabel.set(null);
    this.previewItem.set(null);
  }

  async downloadFlyer(item: CreatorQrCode): Promise<void> {
    this.closeMenu();
    if (this.downloading()) return;
    this.downloading.set(true);
    try {
      const flyer = await this.composeFlyerFn(this.qrUrl(item.code));
      const filename = `qr-flyer-${item.label.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || item.code}.png`;
      const mode = await downloadDataUrlImage(flyer.dataUrl, filename);
      if (mode === 'shared') {
        this.feedback.showSuccess('Compartilhe ou salve o flyer');
      } else {
        this.feedback.showSuccess('Download iniciado');
      }
    } catch (err) {
      if (isAbortError(err)) return;
      this.feedback.showError('Não foi possível baixar o QR Code.');
    } finally {
      this.downloading.set(false);
      this.cdr.markForCheck();
    }
  }

  async downloadPreview(): Promise<void> {
    const item = this.previewItem();
    const dataUrl = this.previewDataUrl();
    if (!item || !dataUrl || this.downloading()) return;
    this.downloading.set(true);
    try {
      const filename = `qr-flyer-${item.label.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || item.code}.png`;
      const mode = await downloadDataUrlImage(dataUrl, filename);
      if (mode === 'shared') {
        this.feedback.showSuccess('Compartilhe ou salve o flyer');
      } else {
        this.feedback.showSuccess('Download iniciado');
      }
    } catch (err) {
      if (isAbortError(err)) return;
      this.feedback.showError('Não foi possível baixar o QR Code.');
    } finally {
      this.downloading.set(false);
      this.cdr.markForCheck();
    }
  }

  editItem(item: CreatorQrCode): void {
    this.closeMenu();
    void this.router.navigate(['/meus-qr-codes', item.id, 'editar']);
  }

  renew(item: CreatorQrCode): void {
    this.closeMenu();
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
    this.qrCodes
      .updateMine(item.id, { expiresAt: parsed.toISOString() })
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

  confirmRevoke(item: CreatorQrCode): void {
    this.closeMenu();
    if (this.busyId() || item.status === 'revoked') return;
    const ref = this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(
      ConfirmDialogComponent,
      {
        data: {
          message: `Revogar o QR “${item.label}”? Ele deixará de dar pontos. O histórico de leituras permanece.`,
          confirmLabel: 'Revogar',
          cancelLabel: 'Cancelar',
        },
      }
    );
    ref
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.busyId.set(item.id);
        this.qrCodes
          .revokeMine(item.id)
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
      });
  }

  private async hydrateThumbnails(list: CreatorQrCode[]): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || list.length === 0) return;

    const next: Record<string, string> = { ...this.thumbById() };
    // Cap concurrency so a long list doesn't spike the main thread.
    const chunkSize = 4;
    for (let i = 0; i < list.length; i += chunkSize) {
      const chunk = list.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (item) => {
          if (next[item.id]) return;
          try {
            next[item.id] = await this.renderThumbFn(this.qrUrl(item.code));
          } catch {
            // Leave empty thumb; card shows placeholder.
          }
        })
      );
      this.thumbById.set({ ...next });
      this.cdr.markForCheck();
    }
  }
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}
