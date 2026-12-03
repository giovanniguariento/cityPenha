import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ExperienceMine } from '../../shared/interface/experience.interface';
import { FeedbackService } from '../../shared/services/feedback.service';
import { ExperienceService } from '../experiences/services/experience.service';
import { CreatorQrCodeFormPage } from './creator-qr-code-form.page';
import { CreatorQrCodeService } from './services/creator-qr-code.service';

const experience: ExperienceMine = {
  id: 'exp-1',
  slug: 'show',
  title: 'Show da Praça',
  coverUrl: '',
  xpReward: 50,
  description: '',
  tags: [],
  status: 'published',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  meta: { venue: 'Praça', dateLabel: '10/12', timeLabel: '20h' },
};

describe('CreatorQrCodeFormPage', () => {
  let fixture: ComponentFixture<CreatorQrCodeFormPage>;
  let component: CreatorQrCodeFormPage;
  let qrCodes: jasmine.SpyObj<CreatorQrCodeService>;
  let experiences: jasmine.SpyObj<ExperienceService>;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let router: { navigate: jasmine.Spy };

  beforeEach(async () => {
    qrCodes = jasmine.createSpyObj('CreatorQrCodeService', ['create', 'getMine', 'updateMine']);
    experiences = jasmine.createSpyObj('ExperienceService', ['listMine']);
    feedback = jasmine.createSpyObj('FeedbackService', ['showSuccess', 'showError']);
    router = { navigate: jasmine.createSpy('navigate').and.resolveTo(true) };

    experiences.listMine.and.returnValue(of([experience]));

    await TestBed.configureTestingModule({
      imports: [CreatorQrCodeFormPage],
      providers: [
        { provide: CreatorQrCodeService, useValue: qrCodes },
        { provide: ExperienceService, useValue: experiences },
        { provide: FeedbackService, useValue: feedback },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CreatorQrCodeFormPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('creates a QR with form values and navigates to mine list', () => {
    qrCodes.create.and.returnValue(
      of({
        id: 'qr-1',
        code: 'abc',
        label: 'Portão',
        xpReward: 40,
        coinReward: 5,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        revokedAt: null,
        status: 'active',
        scanCount: 0,
        experience: {
          id: experience.id,
          slug: experience.slug,
          title: experience.title,
          status: 'published',
        },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );

    component.selectExperience(experience);
    component.form.patchValue({
      label: 'Portão',
      xpReward: 40,
      coinReward: 5,
      expiresAt: component.form.controls.expiresAt.value,
    });

    component.onSubmit();

    expect(qrCodes.create).toHaveBeenCalled();
    const body = qrCodes.create.calls.mostRecent().args[0];
    expect(body.experienceId).toBe('exp-1');
    expect(body.label).toBe('Portão');
    expect(body.xpReward).toBe(40);
    expect(body.coinReward).toBe(5);
    expect(feedback.showSuccess).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/meus-qr-codes']);
  });

  it('shows an error when create fails', () => {
    qrCodes.create.and.returnValue(throwError(() => ({ status: 500 })));
    component.selectExperience(experience);
    component.form.patchValue({ label: 'Portão', xpReward: 10, coinReward: 0 });

    component.onSubmit();

    expect(feedback.showError).toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  });

  it('requires a selected experience before submit', () => {
    component.form.patchValue({
      experienceId: '',
      label: 'Sem evento',
      xpReward: 10,
      coinReward: 0,
    });
    component.form.markAllAsTouched();

    component.onSubmit();

    expect(qrCodes.create).not.toHaveBeenCalled();
  });
});
