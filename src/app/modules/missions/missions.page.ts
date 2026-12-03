import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { NavComponent } from '../../shared/components/nav/nav.component';
import { LegalFooterComponent } from '../../shared/components/legal-footer/legal-footer.component';
import { HomeService } from '../home/services/home.service';
import { MissionApiItem } from '../../shared/interface/home.interface';
import { MissionFeedbackService } from '../../shared/services/mission-feedback.service';
import { SeoService } from '../../shared/services/seo.service';
import { SITE_URL } from '../../shared/constants/site-url';
import {
  MappedMissionCard,
  apiMissionToMissionCard,
} from '../../shared/utils/mission-display';

export type Mission = MappedMissionCard;

/** @deprecated Prefer `apiMissionToMissionCard` — kept as a thin alias for existing imports/tests. */
export function apiMissionToMission(item: MissionApiItem): Mission {
  return apiMissionToMissionCard(item);
}

function formatMissionCount(count: number): string {
  if (count === 1) return '1 missão';
  return `${count} missões`;
}

@Component({
  selector: 'app-missions',
  standalone: true,
  imports: [RouterLink, NavComponent, LegalFooterComponent],
  templateUrl: './missions.page.html',
  styleUrl: './missions.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MissionsPage implements OnInit {
  private readonly homeService = inject(HomeService);
  private readonly missionFeedback = inject(MissionFeedbackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seoService = inject(SeoService);

  readonly missions = signal<Mission[]>([]);
  readonly badgeName = signal<string | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly introText = computed(() => {
    if (this.loading()) {
      return 'Carregando missões…';
    }
    const list = this.missions();
    if (list.length === 0) {
      return 'Complete missões ativas para ganhar XP, moedas e medalhas.';
    }
    const countLabel = formatMissionCount(list.length);
    const badge = this.badgeName();
    if (badge) {
      return `Complete as ${countLabel} e desbloqueie a insígnia de ${badge}.`;
    }
    return `Complete as ${countLabel} ativas para ganhar XP, moedas e medalhas.`;
  });

  ngOnInit(): void {
    this.seoService.setNoIndexPage({
      title: 'Missões',
      description: 'Complete missões, ganhe XP e suba de nível lendo notícias no CityPenha.',
      url: `${SITE_URL}/missions`,
    });

    this.homeService
      .getMissions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (missions) => {
          this.loading.set(false);
          this.missionFeedback.seed(missions);
          const mapped = Array.isArray(missions)
            ? missions.map((item) => apiMissionToMissionCard(item))
            : [];
          this.missions.set(mapped);
          this.badgeName.set(null);
          this.error.set(null);
        },
        error: () => {
          this.loading.set(false);
          this.error.set('Não foi possível carregar as missões.');
        },
      });
  }
}
