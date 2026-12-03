import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { PLATFORM_ID } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { ExperienceDetailPage } from './experience-detail.page';
import { ExperienceService } from '../services/experience.service';
import { CelebrationService } from '../../../shared/services/celebration.service';
import { FeedbackService } from '../../../shared/services/feedback.service';
import { QrCheckinService } from '../../../shared/services/qr-checkin.service';
import { HomeService } from '../../home/services/home.service';
import { ExperienceDetail } from '../../../shared/interface/experience.interface';
import { CommentsSectionComponent } from '../../news/components/comments/comments-section/comments-section.component';
import { NavComponent } from '../../../shared/components/nav/nav.component';
import { LegalFooterComponent } from '../../../shared/components/legal-footer/legal-footer.component';

@Component({
  selector: 'app-comments-section',
  standalone: true,
  template: '',
  inputs: ['experienceId', 'currentUserId', 'wordpressPostId'],
})
class CommentsSectionStub {}

@Component({ selector: 'app-nav', standalone: true, template: '' })
class NavStub {}

@Component({
  selector: 'app-legal-footer',
  standalone: true,
  template: '',
  inputs: ['aboveNav'],
})
class LegalFooterStub {}

function detail(partial: Partial<ExperienceDetail>): ExperienceDetail {
  return {
    id: 'e1',
    slug: 'festa',
    title: 'Festa',
    coverUrl: 'https://example.com/c.jpg',
    xpReward: 30,
    description: 'Desc',
    tags: [],
    meta: {
      venue: 'Praça',
      dateLabel: '1 dez',
      timeLabel: '18h',
    },
    likeCount: 0,
    hasActiveQrCode: false,
    activeQrCoinReward: 0,
    checkedInToday: false,
    ...partial,
  };
}

describe('ExperienceDetailPage check-in card', () => {
  let fixture: ComponentFixture<ExperienceDetailPage>;
  let getBySlug: jasmine.Spy;

  async function setup(exp: ExperienceDetail): Promise<void> {
    getBySlug = jasmine.createSpy('getBySlug').and.returnValue(of(exp));
    await TestBed.configureTestingModule({
      imports: [ExperienceDetailPage],
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ slug: exp.slug })),
            snapshot: { paramMap: convertToParamMap({ slug: exp.slug }) },
          },
        },
        {
          provide: ExperienceService,
          useValue: { getBySlug, toggleLike: () => of({}), registerShare: () => of({}) },
        },
        { provide: CelebrationService, useValue: jasmine.createSpyObj('CelebrationService', ['celebrateWrite']) },
        {
          provide: FeedbackService,
          useValue: jasmine.createSpyObj('FeedbackService', ['showError', 'showSuccess']),
        },
        { provide: QrCheckinService, useValue: jasmine.createSpyObj('QrCheckinService', ['openScanner']) },
        { provide: HomeService, useValue: { getMe: () => of({ user: { id: 'u1' } }) } },
        { provide: Auth, useValue: { currentUser: { uid: 'u1' } } },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
      ],
    })
      .overrideComponent(ExperienceDetailPage, {
        remove: { imports: [CommentsSectionComponent, NavComponent, LegalFooterComponent] },
        add: { imports: [CommentsSectionStub, NavStub, LegalFooterStub] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ExperienceDetailPage);
    fixture.detectChanges();
  }

  it('shows check-in guidance with XP + coins when hasActiveQrCode && !checkedInToday', async () => {
    await setup(
      detail({
        hasActiveQrCode: true,
        checkedInToday: false,
        xpReward: 30,
        activeQrCoinReward: 12,
      })
    );
    const card = fixture.nativeElement.querySelector(
      '[data-tour="experience-checkin-card"]'
    ) as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Escaneie o QR no local');
    expect(card.textContent).toContain('+30 XP');
    expect(card.textContent).toContain('+12 moedas');
    expect(card.textContent).toContain('Escanear QR');
  });

  it('switches to ✓ Check-in feito hoje when checkedInToday', async () => {
    await setup(
      detail({
        hasActiveQrCode: true,
        checkedInToday: true,
        xpReward: 30,
        activeQrCoinReward: 12,
      })
    );
    const card = fixture.nativeElement.querySelector(
      '[data-tour="experience-checkin-card"]'
    ) as HTMLElement;
    expect(card.textContent).toContain('✓ Check-in feito hoje');
    expect(card.querySelector('.exp-checkin-card__scan')).toBeNull();
  });

  it('hides check-in block when !hasActiveQrCode', async () => {
    await setup(detail({ hasActiveQrCode: false }));
    expect(fixture.nativeElement.querySelector('[data-tour="experience-checkin-card"]')).toBeNull();
  });
});
