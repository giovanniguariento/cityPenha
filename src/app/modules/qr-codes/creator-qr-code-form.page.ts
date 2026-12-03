import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { of, switchMap } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { APP_ASSETS } from '../../shared/constants/app-assets';
import { ExperienceMine } from '../../shared/interface/experience.interface';
import {
  CreatorQrCode,
  CreatorQrCodeCreate,
  CreatorQrCodePatch,
} from '../../shared/interface/qr-code.interface';
import { FeedbackService } from '../../shared/services/feedback.service';
import { apiErrorMessage } from '../../shared/utils/api-error-message';
import { ExperienceService } from '../experiences/services/experience.service';
import { CreatorQrCodeService } from './services/creator-qr-code.service';

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function fromDatetimeLocal(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function defaultExpiresLocal(): string {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return toDatetimeLocal(d.toISOString());
}

@Component({
  selector: 'app-creator-qr-code-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './creator-qr-code-form.page.html',
  styleUrls: ['../create-post/create-post.page.scss', './creator-qr-code-form.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatorQrCodeFormPage {
  private readonly fb = inject(FormBuilder);
  private readonly qrCodes = inject(CreatorQrCodeService);
  private readonly experiences = inject(ExperienceService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly feedback = inject(FeedbackService);

  readonly logoUrl = APP_ASSETS.logo;
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly mineExperiences = signal<ExperienceMine[]>([]);
  readonly experienceResults = signal<ExperienceMine[]>([]);
  readonly selectedExperience = signal<ExperienceMine | null>(null);
  readonly existing = signal<CreatorQrCode | null>(null);

  readonly qrId = toSignal(this.route.paramMap.pipe(map((p) => p.get('id'))), {
    initialValue: null,
  });
  readonly isNew = computed(() => !this.qrId());
  readonly title = computed(() => (this.isNew() ? 'Novo QR Code' : 'Editar QR Code'));

  readonly form = this.fb.nonNullable.group({
    experienceSearch: [''],
    experienceId: ['', [Validators.required]],
    label: ['', [Validators.required, Validators.maxLength(191)]],
    xpReward: [0, [Validators.required, Validators.min(0)]],
    coinReward: [0, [Validators.required, Validators.min(0)]],
    expiresAt: [defaultExpiresLocal(), [Validators.required]],
  });

  constructor() {
    this.experiences
      .listMine()
      .pipe(
        catchError(() => of<ExperienceMine[]>([])),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((items) => {
        this.mineExperiences.set(items);
        this.cdr.markForCheck();
      });

    this.route.paramMap
      .pipe(
        switchMap((params) => {
          const id = params.get('id');
          if (!id) {
            this.loading.set(false);
            return of<CreatorQrCode | null>(null);
          }
          this.loading.set(true);
          return this.qrCodes.getMine(id).pipe(
            catchError((err) => {
              this.error.set(apiErrorMessage(err, 'Não foi possível carregar o QR Code.'));
              this.loading.set(false);
              return of<CreatorQrCode | null>(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((qr) => {
        if (qr) this.patchFromQr(qr);
        this.loading.set(false);
        this.cdr.markForCheck();
      });
  }

  onSearchInput(value: string): void {
    this.form.controls.experienceSearch.setValue(value);
    const q = value.trim().toLowerCase();
    if (!q) {
      this.experienceResults.set(this.mineExperiences().slice(0, 8));
      return;
    }
    this.experienceResults.set(
      this.mineExperiences()
        .filter((e) => e.title.toLowerCase().includes(q) || e.slug.toLowerCase().includes(q))
        .slice(0, 8)
    );
  }

  selectExperience(item: ExperienceMine): void {
    this.selectedExperience.set(item);
    this.form.patchValue({
      experienceId: item.id,
      experienceSearch: item.title,
      xpReward: item.xpReward ?? this.form.controls.xpReward.value,
      label: this.form.controls.label.value || `Check-in · ${item.title}`,
    });
    this.experienceResults.set([]);
  }

  private patchFromQr(qr: CreatorQrCode): void {
    this.existing.set(qr);
    this.form.patchValue({
      experienceId: qr.experience?.id ?? '',
      experienceSearch: qr.experience?.title ?? '',
      label: qr.label,
      xpReward: qr.xpReward,
      coinReward: qr.coinReward,
      expiresAt: toDatetimeLocal(qr.expiresAt),
    });
    if (qr.experience) {
      const fromMine = this.mineExperiences().find((e) => e.id === qr.experience!.id);
      this.selectedExperience.set(
        fromMine ??
          ({
            id: qr.experience.id,
            slug: qr.experience.slug,
            title: qr.experience.title,
            coverUrl: '',
            xpReward: qr.xpReward,
            status: (qr.experience.status as ExperienceMine['status']) || 'published',
            createdAt: qr.createdAt,
            updatedAt: qr.updatedAt,
            description: '',
            tags: [],
            meta: { venue: '', dateLabel: '', timeLabel: '' },
          } satisfies ExperienceMine)
      );
    }
    if (qr.status === 'revoked') {
      this.form.disable();
    } else {
      this.form.controls.experienceId.disable();
      this.form.controls.experienceSearch.disable();
    }
    this.form.markAsPristine();
  }

  onBack(): void {
    void this.router.navigate([this.isNew() ? '/criar-postagem' : '/meus-qr-codes']);
  }

  onSubmit(): void {
    if (this.submitting() || this.loading()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.cdr.markForCheck();
      return;
    }

    const raw = this.form.getRawValue();
    const expiresAt = fromDatetimeLocal(raw.expiresAt);
    if (!expiresAt || Date.parse(expiresAt) <= Date.now()) {
      this.feedback.showError('A validade precisa ser uma data futura.');
      return;
    }

    this.submitting.set(true);
    const id = this.qrId();

    if (!id) {
      const body: CreatorQrCodeCreate = {
        experienceId: raw.experienceId,
        label: raw.label.trim(),
        xpReward: Number(raw.xpReward),
        coinReward: Number(raw.coinReward),
        expiresAt,
      };
      this.qrCodes
        .create(body)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.submitting.set(false);
            this.feedback.showSuccess('QR Code criado');
            void this.router.navigate(['/meus-qr-codes']);
          },
          error: (err) => {
            this.submitting.set(false);
            this.feedback.showError(apiErrorMessage(err, 'Não foi possível criar o QR Code.'));
            this.cdr.markForCheck();
          },
        });
      return;
    }

    const patch: CreatorQrCodePatch = {
      label: raw.label.trim(),
      xpReward: Number(raw.xpReward),
      coinReward: Number(raw.coinReward),
      expiresAt,
    };
    this.qrCodes
      .updateMine(id, patch)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.feedback.showSuccess('QR Code atualizado');
          void this.router.navigate(['/meus-qr-codes']);
        },
        error: (err) => {
          this.submitting.set(false);
          this.feedback.showError(apiErrorMessage(err, 'Não foi possível atualizar o QR Code.'));
          this.cdr.markForCheck();
        },
      });
  }
}
