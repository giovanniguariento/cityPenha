import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { MissionApiItem } from '../../shared/interface/home.interface';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { HomeService } from '../home/services/home.service';
import { MissionsPage, apiMissionToMission } from './missions.page';

@Component({ selector: 'app-nav', standalone: true, template: '' })
class NavStub {}

function mission(
  partial: Partial<MissionApiItem> & Pick<MissionApiItem, 'id' | 'title'>
): MissionApiItem {
  return {
    key: partial.key ?? partial.id,
    description: partial.description ?? 'desc',
    iconUrl: null,
    category: null,
    metricKey: partial.metricKey ?? 'total_reads',
    target: partial.target ?? 10,
    coinReward: partial.coinReward ?? 0,
    xpReward: partial.xpReward ?? 0,
    progress: partial.progress ?? 0,
    completed: partial.completed ?? false,
    completedAt: null,
    isReversible: false,
    startsAt: null,
    endsAt: null,
    ...partial,
  };
}

describe('MissionsPage', () => {
  let home: jasmine.SpyObj<Pick<HomeService, 'getMissions'>>;
  let missionFeedback: jasmine.SpyObj<Pick<MissionFeedbackService, 'seed'>>;

  async function setup(missions: MissionApiItem[] | 'error'): Promise<{
    component: MissionsPage;
    fixture: ComponentFixture<MissionsPage>;
  }> {
    TestBed.resetTestingModule();
    home = jasmine.createSpyObj('HomeService', ['getMissions']);
    missionFeedback = jasmine.createSpyObj('MissionFeedbackService', ['seed']);
    if (missions === 'error') {
      home.getMissions.and.returnValue(throwError(() => ({ status: 500 })));
    } else {
      home.getMissions.and.returnValue(of(missions));
    }

    await TestBed.configureTestingModule({
      imports: [MissionsPage],
      providers: [
        provideRouter([]),
        { provide: HomeService, useValue: home },
        { provide: MissionFeedbackService, useValue: missionFeedback },
        { provide: SeoService, useValue: { setNoIndexPage: jasmine.createSpy('setNoIndexPage') } },
      ],
    })
      .overrideComponent(MissionsPage, {
        remove: { imports: [NavComponent] },
        add: { imports: [NavStub] },
      })
      .compileComponents();

    const fixture = TestBed.createComponent(MissionsPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    return { component, fixture };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('builds intro from the actual mission count instead of hardcoded quatro/Novo explorador', async () => {
    const { component, fixture } = await setup([
      mission({ id: '1', title: 'Ler 10 publicações' }),
      mission({ id: '2', title: 'Curtir 10 publicações' }),
      mission({ id: '3', title: 'Salvar 10 publicações' }),
    ]);

    expect(component.introText()).toContain('3 missões');
    expect(component.introText()).not.toContain('quatro');
    expect(component.introText()).not.toContain('Novo explorador');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('3 missões');
    expect(text).not.toContain('quatro missões');
    expect(text).not.toContain('Novo explorador');
  });

  it('uses a generic fallback when there are no missions', async () => {
    const { component } = await setup([]);
    expect(component.introText()).toContain('Complete missões ativas');
    expect(component.introText()).not.toContain('quatro');
  });

  it('renders progress, rewards, reversible note, completedAt and endsAt chip', async () => {
    const { fixture } = await setup([
      mission({
        id: 'active',
        title: 'Curtir 5',
        metricKey: 'total_likes',
        progress: 2,
        target: 5,
        xpReward: 20,
        coinReward: 50,
        isReversible: true,
        endsAt: '2099-12-31T23:59:59.000Z',
      }),
      mission({
        id: 'done',
        title: 'Ler 3',
        metricKey: 'total_reads',
        progress: 3,
        target: 3,
        completed: true,
        completedAt: '2026-12-01T12:00:00.000Z',
        xpReward: 10,
        coinReward: 0,
      }),
    ]);

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('2/5');
    expect(text).toContain('+20 XP');
    expect(text).toContain('+50 moedas');
    expect(text).toContain('Reversível se desfazer a ação');
    expect(text).toContain('Concluída em');
    expect(text).toMatch(/Termina em \d+ dias|Termina hoje|Termina em 1 dia/);
  });

  it('routes by metricKey via apiMissionToMission', () => {
    expect(apiMissionToMission(mission({ id: 'q', title: 'QR', metricKey: 'total_qr_scans' })).route).toBe(
      '/experiencias'
    );
    expect(
      apiMissionToMission(mission({ id: 'f', title: 'Freq', metricKey: 'consecutive_reading_days' })).route
    ).toBe('/frequencia');
    expect(apiMissionToMission(mission({ id: 'u', title: 'X', metricKey: 'weird' })).route).toBe('/home');
  });

  it('links to /como-funciona from the header and the footer note', async () => {
    const { fixture } = await setup([mission({ id: '1', title: 'Ler' })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="como-funciona-link"]')?.getAttribute('href')).toBe(
      '/como-funciona'
    );
    expect(
      el.querySelector('[data-testid="como-funciona-footer-link"]')?.getAttribute('href')
    ).toBe('/como-funciona');
  });
});
