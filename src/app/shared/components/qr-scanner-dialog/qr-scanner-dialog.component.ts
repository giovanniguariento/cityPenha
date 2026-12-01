import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import type { QrScannerDialogResult } from '../../interface/qr-code.interface';

type ScanPhase = 'idle' | 'scanning' | 'camera_error';

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => {
      detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
    };
  }
}

@Component({
  selector: 'app-qr-scanner-dialog',
  standalone: true,
  imports: [MatDialogModule],
  templateUrl: './qr-scanner-dialog.component.html',
  styleUrl: './qr-scanner-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrScannerDialogComponent implements AfterViewInit, OnDestroy {
  private readonly dialogRef = inject(MatDialogRef<QrScannerDialogComponent, QrScannerDialogResult>);
  private readonly platformId = inject(PLATFORM_ID);

  readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('videoEl');
  readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvasEl');

  readonly phase = signal<ScanPhase>('idle');
  readonly message = signal<string | null>(null);

  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private scanDeadline = 0;
  private barcodeDetector: { detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>> } | null =
    null;
  private jsQR:
    | ((
        data: Uint8ClampedArray,
        width: number,
        height: number
      ) => { data: string } | null)
    | null = null;
  private closing = false;

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    void this.startCameraPreview();
  }

  ngOnDestroy(): void {
    this.teardown();
  }

  close(): void {
    this.closing = true;
    this.teardown();
    this.dialogRef.close({ kind: 'cancelled' });
  }

  async onScanClick(): Promise<void> {
    if (this.phase() === 'scanning') return;
    this.message.set(null);

    if (!this.stream) {
      const ok = await this.startCameraPreview();
      if (!ok) return;
    }

    this.phase.set('scanning');
    this.scanDeadline = Date.now() + 15_000;
    void this.ensureDecoder();
    this.tick();
  }

  private async startCameraPreview(): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.phase.set('camera_error');
      this.message.set(
        'Este dispositivo não permite acesso à câmera. Use HTTPS ou leia o QR com a câmera do celular.'
      );
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      const video = this.videoRef()?.nativeElement;
      if (!video) {
        this.phase.set('camera_error');
        this.message.set('Não foi possível iniciar a prévia da câmera.');
        return false;
      }
      video.srcObject = this.stream;
      await video.play();
      this.phase.set('idle');
      return true;
    } catch {
      this.phase.set('camera_error');
      this.message.set(
        'Permissão de câmera negada ou indisponível. Ative a câmera nas configurações do navegador.'
      );
      return false;
    }
  }

  private async ensureDecoder(): Promise<void> {
    if (typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function') {
      try {
        this.barcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
        return;
      } catch {
        this.barcodeDetector = null;
      }
    }
    if (!this.jsQR) {
      const mod = await import('jsqr');
      this.jsQR = mod.default;
    }
  }

  private tick = (): void => {
    if (this.closing || this.phase() !== 'scanning') return;

    if (Date.now() > this.scanDeadline) {
      this.phase.set('idle');
      this.message.set('Nenhum QR Code encontrado. Tente novamente.');
      return;
    }

    void this.detectFrame().then((raw) => {
      if (this.closing) return;
      if (raw) {
        this.teardown();
        this.dialogRef.close({ kind: 'scanned', raw });
        return;
      }
      this.rafId = requestAnimationFrame(this.tick);
    });
  };

  private async detectFrame(): Promise<string | null> {
    const video = this.videoRef()?.nativeElement;
    const canvas = this.canvasRef()?.nativeElement;
    if (!video || !canvas || video.readyState < 2) return null;

    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);

    if (this.barcodeDetector) {
      try {
        const codes = await this.barcodeDetector.detect(canvas);
        const value = codes.find((c) => c.rawValue?.trim())?.rawValue?.trim();
        if (value) return value;
      } catch {
        // fall through to jsqr
      }
    }

    if (this.jsQR) {
      const image = ctx.getImageData(0, 0, w, h);
      const result = this.jsQR(image.data, image.width, image.height);
      if (result?.data?.trim()) return result.data.trim();
    }

    return null;
  }

  private teardown(): void {
    if (this.rafId != null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const video = this.videoRef()?.nativeElement;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
