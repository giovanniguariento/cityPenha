import { buildRevocationMessage } from './revocation-feedback';

describe('buildRevocationMessage', () => {
  it('returns null for missing, empty or granted-only rewards', () => {
    expect(buildRevocationMessage(undefined)).toBeNull();
    expect(buildRevocationMessage(null)).toBeNull();
    expect(buildRevocationMessage([])).toBeNull();
    expect(
      buildRevocationMessage([{ source: 'COMMENT_XP:c1', reason: 'granted', coinsDelta: 0, xpDelta: 1 }])
    ).toBeNull();
  });

  it('ignores revoked entries without a negative delta or without a source', () => {
    expect(
      buildRevocationMessage([
        { source: 'COMMENT_XP:c1', reason: 'revoked', coinsDelta: 0, xpDelta: 0 },
        { reason: 'revoked', coinsDelta: -5, xpDelta: -5 },
      ])
    ).toBeNull();
  });

  it('formats a comment XP revocation', () => {
    expect(
      buildRevocationMessage([{ source: 'COMMENT_XP:c1', reason: 'revoked', coinsDelta: 0, xpDelta: -1 }])
    ).toBe('−1 XP (comentário removido)');
  });

  it('sums cascaded comment revocations (root + own replies) into one line', () => {
    expect(
      buildRevocationMessage([
        { source: 'EXPERIENCE_COMMENT_XP:root', reason: 'revoked', coinsDelta: 0, xpDelta: -1 },
        { source: 'EXPERIENCE_COMMENT_XP:reply', reason: 'revoked', coinsDelta: 0, xpDelta: -1 },
      ])
    ).toBe('−2 XP (comentário removido)');
  });

  it('formats coins-only mission revocation, with and without a known title', () => {
    const rewards = [{ source: 'MISSION:m1', reason: 'revoked', coinsDelta: -50, xpDelta: 0 }];
    expect(buildRevocationMessage(rewards)).toBe('−50 moedas (missão revertida)');
    expect(buildRevocationMessage(rewards, [{ id: 'm1', title: 'Curtir 10 publicações' }])).toBe(
      '−50 moedas (missão “Curtir 10 publicações” revertida)'
    );
  });

  it('uses singular "moeda" and lists XP before coins', () => {
    expect(
      buildRevocationMessage([{ source: 'MISSION:m1', reason: 'revoked', coinsDelta: -1, xpDelta: -3 }])
    ).toBe('−3 XP · −1 moeda (missão revertida)');
  });

  it('joins different revocation kinds in first-seen order', () => {
    expect(
      buildRevocationMessage([
        { source: 'EXPERIENCE_LIKE_XP:e1', reason: 'revoked', coinsDelta: 0, xpDelta: -2 },
        { source: 'MISSION:m1', reason: 'revoked', coinsDelta: -30, xpDelta: 0 },
        { source: 'LEGACY:x', reason: 'revoked', coinsDelta: 0, xpDelta: -4 },
      ])
    ).toBe('−2 XP (curtida removida); −30 moedas (missão revertida); −4 XP (ajuste de pontos)');
  });
});
