import {
  COMMENT_XP_SOURCE_PREFIXES,
  EXPERIENCE_LIKE_XP_PREFIX,
  EXPERIENCE_SHARE_XP_PREFIX,
  commentXpPoints,
  experienceActionXpPoints,
  findGrantedXpReward,
  readXpToastPoints,
  shouldShowReadXpToastAfterWrite,
} from './write-xp-feedback';
import { ReadPostResult } from '../interface/home.interface';

describe('findGrantedXpReward', () => {
  it('returns undefined for empty rewards', () => {
    expect(findGrantedXpReward([], COMMENT_XP_SOURCE_PREFIXES)).toBeUndefined();
    expect(findGrantedXpReward(undefined, COMMENT_XP_SOURCE_PREFIXES)).toBeUndefined();
  });

  it('matches COMMENT_XP and EXPERIENCE_COMMENT_XP prefixes', () => {
    const comment = findGrantedXpReward(
      [{ source: 'COMMENT_XP:abc', reason: 'granted', xpDelta: 1 }],
      COMMENT_XP_SOURCE_PREFIXES
    );
    expect(comment?.xpDelta).toBe(1);

    const expComment = findGrantedXpReward(
      [{ source: 'EXPERIENCE_COMMENT_XP:xyz', reason: 'granted', xpDelta: 2 }],
      COMMENT_XP_SOURCE_PREFIXES
    );
    expect(expComment?.xpDelta).toBe(2);
  });

  it('ignores xpDelta <= 0', () => {
    expect(
      findGrantedXpReward(
        [{ source: 'COMMENT_XP:1', reason: 'granted', xpDelta: 0 }],
        COMMENT_XP_SOURCE_PREFIXES
      )
    ).toBeUndefined();
  });
});

describe('commentXpPoints / experienceActionXpPoints', () => {
  it('commentXpPoints returns delta or null', () => {
    expect(
      commentXpPoints([{ source: 'COMMENT_XP:1', reason: 'granted', xpDelta: 3 }])
    ).toBe(3);
    expect(commentXpPoints([{ source: 'READ_XP:1', reason: 'granted', xpDelta: 10 }])).toBeNull();
  });

  it('experienceActionXpPoints matches like/share prefixes', () => {
    expect(
      experienceActionXpPoints(
        [{ source: 'EXPERIENCE_LIKE_XP:e1', reason: 'granted', xpDelta: 5 }],
        EXPERIENCE_LIKE_XP_PREFIX
      )
    ).toBe(5);
    expect(
      experienceActionXpPoints(
        [{ source: 'EXPERIENCE_SHARE_XP:e1', reason: 'granted', xpDelta: 7 }],
        EXPERIENCE_SHARE_XP_PREFIX
      )
    ).toBe(7);
    expect(
      experienceActionXpPoints(
        [{ source: 'EXPERIENCE_LIKE_XP:e1', reason: 'granted', xpDelta: 5 }],
        EXPERIENCE_SHARE_XP_PREFIX
      )
    ).toBeNull();
  });
});

describe('shouldShowReadXpToastAfterWrite', () => {
  const granted: ReadPostResult = {
    rewards: [{ source: 'READ_XP:10', reason: 'granted', coinsDelta: 0, xpDelta: 10 }],
  };

  it('returns false when a mission completed in the same response', () => {
    expect(
      shouldShowReadXpToastAfterWrite({
        hadNewMission: true,
        res: granted,
        postId: 10,
        postViewed: false,
      })
    ).toBe(false);
  });

  it('returns true when no new mission and read XP was granted', () => {
    expect(
      shouldShowReadXpToastAfterWrite({
        hadNewMission: false,
        res: granted,
        postId: 10,
        postViewed: false,
      })
    ).toBe(true);
  });

  it('returns false when already viewed even without new mission', () => {
    expect(
      shouldShowReadXpToastAfterWrite({
        hadNewMission: false,
        res: granted,
        postId: 10,
        postViewed: true,
      })
    ).toBe(false);
  });

  it('readXpToastPoints delegates to readRewardPoints', () => {
    expect(readXpToastPoints(granted, 10)).toBe(10);
    expect(readXpToastPoints({})).toBe(10);
  });
});
