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
import { Subject, of, switchMap } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map } from 'rxjs/operators';
import {
  AdminQrCode,
  AdminQrCodeCreate,
  AdminQrCodePatch,
} from '../../../../shared/interface/admin.interface';
import { ExperienceListItem } from '../../../../shared/interface/experience.interface';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error-message';
import { ExperienceService } from '../../../experiences/services/experience.service';
import { AdminService } from '../../services/admin.service';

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
  selector: 'app-admin-qr-code-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './qr-code-form.page.html',
  styleUrl: './qr-code-form.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminQrCodeFormPage {
  private readonly fb = inject(FormBuilder);
  private readonly admin = inject(AdminService);
  private readonly experiences = inject(ExperienceService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly feedback = inject(FeedbackService);
  private readonly search$ = new Subject<string>();

  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly experienceResults = signal<ExperienceListItem[]>([]);
  readonly selectedExperience = signal<ExperienceListItem | null>(null);
  readonly existing = signal<AdminQrCode | null>(null);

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
    this.search$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) =>
          this.experiences.getList({ q: q || undefined }).pipe(
            catchError(() => of<ExperienceListItem[]>([])),
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((items) => {
        this.experienceResults.set(items);
        this.cdr.markForCheck();
      });

    this.route.paramMap
      .pipe(
        switchMap((params) => {
          const id = params.get('id');
          if (!id) {
            this.loading.set(false);
            this.search$.next('');
            return of<AdminQrCode | null>(null);
          }
          this.loading.set(true);
          return this.admin.getQrCode(id).pipe(
            catchError((err) => {
              this.error.set(apiErrorMessage(err, 'Não foi possível carregar o QR Code.'));
              this.loading.set(false);
              return of<AdminQrCode | null>(null);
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
    this.search$.next(value.trim());
  }

  selectExperience(item: ExperienceListItem): void {
    this.selectedExperience.set(item);
    this.form.patchValue({
      experienceId: item.id,
      experienceSearch: item.title,
      xpReward: item.xpReward ?? this.form.controls.xpReward.value,
      label: this.form.controls.label.value || `Check-in · ${item.title}`,
    });
    this.experienceResults.set([]);
  }

  private patchFromQr(qr: AdminQrCode): void {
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
      this.selectedExperience.set({
        id: qr.experience.id,
        slug: qr.experience.slug,
        title: qr.experience.title,
        coverUrl: '',
        xpReward: qr.xpReward,
        meta: {
          venue: '',
          dateLabel: '',
          timeLabel: '',
        },
      });
    }
    if (qr.status === 'revoked') {
      this.form.disable();
    } else {
      this.form.controls.experienceId.disable();
      this.form.controls.experienceSearch.disable();
    }
    this.form.markAsPristine();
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
      const body: AdminQrCodeCreate = {
        experienceId: raw.experienceId,
        label: raw.label.trim(),
        xpReward: Number(raw.xpReward),
        coinReward: Number(raw.coinReward),
        expiresAt,
      };
      this.admin
        .createQrCode(body)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.submitting.set(false);
            this.feedback.showSuccess('QR Code criado');
            void this.router.navigate(['/admin/qr-codes']);
          },
          error: (err) => {
            this.submitting.set(false);
            this.feedback.showError(apiErrorMessage(err, 'Não foi possível criar o QR Code.'));
            this.cdr.markForCheck();
          },
        });
      return;
    }

    const patch: AdminQrCodePatch = {
      label: raw.label.trim(),
      xpReward: Number(raw.xpReward),
      coinReward: Number(raw.coinReward),
      expiresAt,
    };
    this.admin
      .updateQrCode(id, patch)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.feedback.showSuccess('QR Code atualizado');
          void this.router.navigate(['/admin/qr-codes']);
        },
        error: (err) => {
          this.submitting.set(false);
          this.feedback.showError(apiErrorMessage(err, 'Não foi possível atualizar o QR Code.'));
          this.cdr.markForCheck();
        },
      });
  }
}
