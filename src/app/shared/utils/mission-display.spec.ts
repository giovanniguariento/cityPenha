import {
  apiMissionToMissionCard,
  formatMissionDeadlineChip,
  formatMissionRewards,
  routeForMissionMetricKey,
} from './mission-display';
import { MissionApiItem } from '../interface/home.interface';

function mission(partial: Partial<MissionApiItem> & Pick<MissionApiItem, 'id' | 'title'>): MissionApiItem {
  return {
    key: partial.key ?? partial.id,
    description: null,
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

describe('mission-display helpers', () => {
  describe('routeForMissionMetricKey', () => {
    it('routes QR and experience metrics to /experiencias', () => {
      expect(routeForMissionMetricKey('total_qr_scans')).toBe('/experiencias');
      expect(routeForMissionMetricKey('total_experience_likes')).toBe('/experiencias');
      expect(routeForMissionMetricKey('distinct_qr_events')).toBe('/experiencias');
    });

    it('routes consecutive_reading_days to /frequencia', () => {
      expect(routeForMissionMetricKey('consecutive_reading_days')).toBe('/frequencia');
    });

    it('routes read/like/comment/save metrics and unknowns to /home', () => {
      expect(routeForMissionMetricKey('total_reads')).toBe('/home');
      expect(routeForMissionMetricKey('total_likes')).toBe('/home');
      expect(routeForMissionMetricKey('total_saves')).toBe('/home');
      expect(routeForMissionMetricKey('unknown_metric')).toBe('/home');
      expect(routeForMissionMetricKey(null)).toBe('/home');
    });
  });

  describe('formatMissionRewards', () => {
    it('omits zero axes and keeps XP / moedas vocabulary', () => {
      expect(formatMissionRewards(20, 50)).toBe('+20 XP · +50 moedas');
      expect(formatMissionRewards(20, 0)).toBe('+20 XP');
      expect(formatMissionRewards(0, 50)).toBe('+50 moedas');
      expect(formatMissionRewards(0, 0)).toBe('');
    });
  });

  describe('formatMissionDeadlineChip', () => {
    const noonBrApprox = new Date('2026-12-01T15:00:00.000Z'); // still 01/12 in BR

    it('formats today / 1 day / N days using BR calendar days', () => {
      expect(formatMissionDeadlineChip('2026-12-01T23:00:00.000Z', noonBrApprox)).toBe('Termina hoje');
      expect(formatMissionDeadlineChip('2026-12-02T23:00:00.000Z', noonBrApprox)).toBe('Termina em 1 dia');
      expect(formatMissionDeadlineChip('2026-12-05T23:00:00.000Z', noonBrApprox)).toBe('Termina em 4 dias');
    });

    it('returns null when endsAt is missing or already past', () => {
      expect(formatMissionDeadlineChip(null, noonBrApprox)).toBeNull();
      expect(formatMissionDeadlineChip('2026-11-30T12:00:00.000Z', noonBrApprox)).toBeNull();
    });
  });

  describe('apiMissionToMissionCard', () => {
    it('maps metricKey route/icon and surface fields without title guessing', () => {
      const card = apiMissionToMissionCard(
        mission({
          id: 'm1',
          title: 'Escanear QR',
          metricKey: 'total_qr_scans',
          xpReward: 15,
          coinReward: 0,
          progress: 2,
          target: 5,
          isReversible: true,
          endsAt: '2026-12-05T23:00:00.000Z',
        }),
        new Date('2026-12-01T15:00:00.000Z')
      );
      expect(card.route).toBe('/experiencias');
      expect(card.icon).toBe('qr');
      expect(card.rewardsLabel).toBe('+15 XP');
      expect(card.deadlineChip).toBe('Termina em 4 dias');
      expect(card.progressPercent).toBe(40);
      expect(card.isReversible).toBe(true);
    });
  });
});
