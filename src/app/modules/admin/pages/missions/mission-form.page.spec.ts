import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AdminMission, MetricInfo } from '../../../../shared/interface/admin.interface';
import { FeedbackService } from '../../../../shared/services/feedback.service';
import { AdminService } from '../../services/admin.service';
import { AdminMissionFormPage } from './mission-form.page';

const METRICS: MetricInfo[] = [
  { key: 'total_reads', description: 'Leituras', acceptedParams: [] },
  { key: 'consecutive_reading_days', description: 'Dias seguidos', acceptedParams: [] },
  { key: 'total_likes', description: 'Curtidas', acceptedParams: [] },
  { key: 'total_saves', description: 'Salvos', acceptedParams: [] },
];

const likeMission = (overrides: Partial<AdminMission> = {}): AdminMission =>
  ({
    id: 'm-like',
    key: 'like_10_posts',
    title: 'Curtir 10 publicações',
    description: null,
    iconUrl: null,
    category: null,
    isActive: true,
    startsAt: null,
    endsAt: null,
    metricKey: 'total_likes',
    metricParams: null,
    target: 10,
    coinReward: 50,
    xpReward: 0,
    isReversible: true,
    criteria: null,
    ...overrides,
  }) as AdminMission;

describe('AdminMissionFormPage — reversibility (P0-02)', () => {
  let fixture: ComponentFixture<AdminMissionFormPage>;
  let component: AdminMissionFormPage;
  let admin: jasmine.SpyObj<AdminService>;
  let root: HTMLElement;

  const toggle = () =>
    root.querySelector<HTMLInputElement>('[data-testid="mission-reversible-toggle"]')!;
  const streakWarning = () => root.querySelector<HTMLElement>('[data-testid="mission-streak-warning"]');
  const recommendation = () =>
    root.querySelector<HTMLElement>('[data-testid="mission-reversibility-recommendation"]');

  function selectMetric(key: string): void {
    const select = root.querySelector<HTMLSelectElement>('#m-metric')!;
    select.value = key;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function clickToggle(): void {
    toggle().click();
    fixture.detectChanges();
  }

  async function setup(missionId: string | null, mission?: AdminMission): Promise<void> {
    admin = jasmine.createSpyObj<AdminService>('AdminService', [
      'getMetrics',
      'getMission',
      'createMission',
      'updateMission',
    ]);
    admin.getMetrics.and.returnValue(of(METRICS));
    if (mission) admin.getMission.and.returnValue(of(mission));
    admin.createMission.and.returnValue(of(likeMission({ isReversible: false })));
    admin.updateMission.and.returnValue(of(likeMission()));

    const paramMap = of(convertToParamMap(missionId ? { id: missionId } : {}));
    await TestBed.configureTestingModule({
      imports: [AdminMissionFormPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap } },
        { provide: AdminService, useValue: admin },
        {
          provide: FeedbackService,
          useValue: jasmine.createSpyObj<FeedbackService>('FeedbackService', ['showSuccess', 'showError']),
        },
      ],
    }).compileComponents();

    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(AdminMissionFormPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  }

  describe('create', () => {
    beforeEach(async () => setup(null));

    it('defaults the reversible toggle to off (permanent)', () => {
      expect(component.isNew()).toBe(true);
      expect(component.form.controls.isReversible.value).toBe(false);
      expect(toggle().checked).toBe(false);
    });

    it('recommends permanent for reads (first metric) and shows no streak warning', () => {
      expect(component.form.controls.metricKey.value).toBe('total_reads');
      expect(streakWarning()).toBeNull();
      expect(recommendation()?.textContent).toContain('Recomendado: permanente.');
      expect(recommendation()?.textContent).toContain('check-ins por QR');
    });

    it('warns against reversibility for consecutive_reading_days, escalating to an alert when enabled', () => {
      selectMetric('consecutive_reading_days');

      const warning = streakWarning();
      expect(warning).not.toBeNull();
      expect(warning!.textContent).toContain('Não recomendado para sequências');
      expect(warning!.getAttribute('role')).toBeNull();
      expect(warning!.classList).not.toContain('reversible-warning--active');
      expect(recommendation()).toBeNull();

      clickToggle();

      expect(component.form.controls.isReversible.value).toBe(true);
      expect(streakWarning()!.getAttribute('role')).toBe('alert');
      expect(streakWarning()!.classList).toContain('reversible-warning--active');
    });

    it('recommends reversible for toggleable actions like likes', () => {
      selectMetric('total_likes');

      expect(streakWarning()).toBeNull();
      expect(recommendation()?.textContent).toContain('Recomendado: reversível.');
    });

    it('submits isReversible=false by default and true when the admin opts in', () => {
      component.form.patchValue({ key: 'read_50', title: 'Ler 50', target: 50 });

      component.onSubmit();
      expect(admin.createMission).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ key: 'read_50', metricKey: 'total_reads', isReversible: false })
      );

      admin.createMission.calls.reset();
      component.submitting.set(false);
      clickToggle();
      component.onSubmit();
      expect(admin.createMission).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ key: 'read_50', isReversible: true })
      );
    });
  });

  describe('edit', () => {
    beforeEach(async () => setup('m-like', likeMission()));

    it('keeps the stored reversible flag for like_10_posts and recommends reversible', () => {
      expect(admin.getMission).toHaveBeenCalledOnceWith('m-like');
      expect(component.form.controls.isReversible.value).toBe(true);
      expect(toggle().checked).toBe(true);
      expect(recommendation()?.textContent).toContain('Recomendado: reversível.');
    });
  });
});
