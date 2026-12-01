import { shouldShowReadReward, readRewardPoints } from './read-reward';
import { ReadPostResult } from '../interface/home.interface';

describe('shouldShowReadReward', () => {
  it('returns false when post was already viewed', () => {
    expect(shouldShowReadReward({}, 1, true)).toBe(false);
  });

  it('returns false when alreadyRead is true', () => {
    expect(shouldShowReadReward({ alreadyRead: true }, 1)).toBe(false);
  });

  it('returns false when already is true (legacy)', () => {
    expect(shouldShowReadReward({ already: true }, 1)).toBe(false);
  });

  it('returns false when rewards is empty', () => {
    expect(shouldShowReadReward({ rewards: [] }, 42)).toBe(false);
  });

  it('returns true when rewards has granted READ_XP for this post', () => {
    const res: ReadPostResult = {
      rewards: [{ source: 'READ_XP:42', reason: 'granted', coinsDelta: 0, xpDelta: 10 }],
    };
    expect(shouldShowReadReward(res, 42)).toBe(true);
  });

  it('returns false when READ_XP grant is for another post', () => {
    const res: ReadPostResult = {
      rewards: [{ source: 'READ_XP:99', reason: 'granted', coinsDelta: 0, xpDelta: 10 }],
    };
    expect(shouldShowReadReward(res, 42)).toBe(false);
  });

  it('returns true when no duplicate signals (legacy shape without rewards array)', () => {
    expect(shouldShowReadReward({ missions: [] }, 1)).toBe(true);
  });

  it('returns false when rewards has only non-READ_XP grants', () => {
    const res: ReadPostResult = {
      rewards: [{ source: 'MISSION:abc', reason: 'granted', coinsDelta: 50, xpDelta: 0 }],
    };
    expect(shouldShowReadReward(res, 1)).toBe(false);
  });

  it('returns false when READ_XP reason is not granted', () => {
    const res: ReadPostResult = {
      rewards: [{ source: 'READ_XP:1', reason: 'revoked', coinsDelta: 0, xpDelta: -10 }],
    };
    expect(shouldShowReadReward(res, 1)).toBe(false);
  });

  it('returns false when res is null/undefined', () => {
    expect(shouldShowReadReward(null, 1)).toBe(false);
    expect(shouldShowReadReward(undefined, 1)).toBe(false);
  });
});

describe('readRewardPoints', () => {
  it('uses xpDelta from READ_XP reward', () => {
    const res: ReadPostResult = {
      rewards: [{ source: 'READ_XP:1', reason: 'granted', coinsDelta: 0, xpDelta: 15 }],
    };
    expect(readRewardPoints(res, 1)).toBe(15);
  });

  it('defaults to 10 without rewards', () => {
    expect(readRewardPoints({})).toBe(10);
  });

  it('defaults to 10 when READ_XP grant has non-positive xpDelta', () => {
    const res: ReadPostResult = {
      rewards: [{ source: 'READ_XP:1', reason: 'granted', coinsDelta: 0, xpDelta: 0 }],
    };
    expect(readRewardPoints(res, 1)).toBe(10);
  });

  it('ignores READ_XP for a different postId when selecting points', () => {
    const res: ReadPostResult = {
      rewards: [{ source: 'READ_XP:99', reason: 'granted', coinsDelta: 0, xpDelta: 20 }],
    };
    expect(readRewardPoints(res, 1)).toBe(10);
  });
});
