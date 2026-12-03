import {
  HTML5_MAX_DELTA_SECONDS,
  isValidPlaybackDelta,
  loadYoutubeIframeApi,
  requiredWatchSeconds,
  resetYoutubeIframeApiLoaderForTests,
  VideoWatchTracker,
  YOUTUBE_API_FALLBACK_SECONDS,
  YOUTUBE_API_LOAD_TIMEOUT_MS,
  YOUTUBE_MAX_DELTA_SECONDS,
  YOUTUBE_POLL_MS,
  type YtNamespace,
  type YtPlayerLike,
} from './video-watch-tracker';

describe('video-watch-tracker helpers', () => {
  describe('requiredWatchSeconds', () => {
    it('uses 80% for ultra-short clips under 10s', () => {
      expect(requiredWatchSeconds(5)).toBeCloseTo(4, 5);
      expect(requiredWatchSeconds(8)).toBeCloseTo(6.4, 5);
    });

    it('clamps to min 10s and max 30s for longer videos', () => {
      expect(requiredWatchSeconds(20)).toBe(10);
      expect(requiredWatchSeconds(40)).toBe(20);
      expect(requiredWatchSeconds(120)).toBe(30);
      expect(requiredWatchSeconds(15)).toBe(10);
    });

    it('falls back to 10s when duration is missing or non-finite', () => {
      expect(requiredWatchSeconds(0)).toBe(10);
      expect(requiredWatchSeconds(-1)).toBe(10);
      expect(requiredWatchSeconds(NaN)).toBe(10);
      expect(requiredWatchSeconds(Infinity)).toBe(10);
    });
  });

  describe('isValidPlaybackDelta', () => {
    it('accepts small positive deltas and rejects scrub jumps', () => {
      expect(isValidPlaybackDelta(0.5, HTML5_MAX_DELTA_SECONDS)).toBe(true);
      expect(isValidPlaybackDelta(1.5, HTML5_MAX_DELTA_SECONDS)).toBe(true);
      expect(isValidPlaybackDelta(1.51, HTML5_MAX_DELTA_SECONDS)).toBe(false);
      expect(isValidPlaybackDelta(118, HTML5_MAX_DELTA_SECONDS)).toBe(false);
      expect(isValidPlaybackDelta(0, HTML5_MAX_DELTA_SECONDS)).toBe(false);
      expect(isValidPlaybackDelta(-1, HTML5_MAX_DELTA_SECONDS)).toBe(false);
      expect(isValidPlaybackDelta(2.0, YOUTUBE_MAX_DELTA_SECONDS)).toBe(true);
      expect(isValidPlaybackDelta(2.1, YOUTUBE_MAX_DELTA_SECONDS)).toBe(false);
    });
  });
});

describe('VideoWatchTracker HTML5', () => {
  let container: HTMLElement;
  let video: HTMLVideoElement;
  let onThresholdMet: jasmine.Spy;
  let videoState: {
    currentTime: number;
    duration: number;
    paused: boolean;
    seeking: boolean;
  };

  function bindVideoProps(): void {
    Object.defineProperty(video, 'duration', {
      configurable: true,
      get: () => videoState.duration,
    });
    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => videoState.currentTime,
      set: (v: number) => {
        videoState.currentTime = v;
      },
    });
    Object.defineProperty(video, 'paused', {
      configurable: true,
      get: () => videoState.paused,
    });
    Object.defineProperty(video, 'seeking', {
      configurable: true,
      get: () => videoState.seeking,
    });
  }

  function fireTimeUpdate(currentTime: number): void {
    videoState.currentTime = currentTime;
    video.dispatchEvent(new Event('timeupdate'));
  }

  beforeEach(() => {
    onThresholdMet = jasmine.createSpy('onThresholdMet');
    container = document.createElement('div');
    video = document.createElement('video');
    videoState = { currentTime: 0, duration: 20, paused: false, seeking: false };
    bindVideoProps();
    container.appendChild(video);
    document.body.appendChild(container);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });

  afterEach(() => {
    container.remove();
  });

  it('accumulates real timeupdate deltas and fires once at threshold (20s → 10s required)', () => {
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();

    for (let t = 1; t <= 10; t++) {
      fireTimeUpdate(t);
    }

    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBeGreaterThanOrEqual(10);

    fireTimeUpdate(11);
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    tracker.destroy();
  });

  it('uses 80% threshold for short videos under 10s', () => {
    videoState.duration = 5;
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();

    fireTimeUpdate(1);
    fireTimeUpdate(2);
    fireTimeUpdate(3);
    expect(onThresholdMet).not.toHaveBeenCalled();
    fireTimeUpdate(4);
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    tracker.destroy();
  });

  it('caps required watch at 30s for long videos', () => {
    videoState.duration = 120;
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();

    for (let t = 1; t <= 29; t++) {
      fireTimeUpdate(t);
    }
    expect(onThresholdMet).not.toHaveBeenCalled();
    fireTimeUpdate(30);
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    tracker.destroy();
  });

  it('adds 0 watched seconds when scrubbing from 2s to 120s', () => {
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();

    fireTimeUpdate(1);
    fireTimeUpdate(2);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBeCloseTo(2, 5);

    fireTimeUpdate(120);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBeCloseTo(2, 5);
    expect(onThresholdMet).not.toHaveBeenCalled();
    tracker.destroy();
  });

  it('does not count while paused, seeking, or hidden', () => {
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();

    videoState.paused = true;
    fireTimeUpdate(1);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBe(0);

    videoState.paused = false;
    videoState.seeking = true;
    fireTimeUpdate(2);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBe(0);

    videoState.seeking = false;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    fireTimeUpdate(3);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBe(0);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    fireTimeUpdate(4);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBeCloseTo(1, 5);
    tracker.destroy();
  });

  it('updates lastTime on seeked so playback after a seek resumes counting', () => {
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();

    fireTimeUpdate(1);
    videoState.currentTime = 50;
    video.dispatchEvent(new Event('seeked'));
    fireTimeUpdate(51);
    expect(tracker.getHtml5WatchedSecondsForTests()).toBeCloseTo(2, 5);
    tracker.destroy();
  });

  it('clean teardown stops further callbacks', () => {
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();
    fireTimeUpdate(1);
    tracker.destroy();
    fireTimeUpdate(2);
    fireTimeUpdate(3);
    expect(onThresholdMet).not.toHaveBeenCalled();
    expect(tracker.getHtml5WatchedSecondsForTests()).toBe(0);
  });

  it('does not inject the YouTube iframe_api when only HTML5 video is present', () => {
    const before = document.querySelectorAll(
      'script[src="https://www.youtube.com/iframe_api"]'
    ).length;
    const tracker = new VideoWatchTracker({ container, onThresholdMet });
    tracker.start();
    const after = document.querySelectorAll(
      'script[src="https://www.youtube.com/iframe_api"]'
    ).length;
    expect(after).toBe(before);
    tracker.destroy();
  });
});

describe('VideoWatchTracker YouTube', () => {
  let container: HTMLElement;
  let iframe: HTMLIFrameElement;
  let onThresholdMet: jasmine.Spy;
  let mockPlayer: YtPlayerLike;
  let playerState: number;
  let currentTime: number;
  let duration: number;
  let loadApi: jasmine.Spy;
  let YT: YtNamespace;

  const PLAYING = 1;
  const PAUSED = 2;

  beforeEach(() => {
    jasmine.clock().install();
    resetYoutubeIframeApiLoaderForTests();
    onThresholdMet = jasmine.createSpy('onThresholdMet');
    container = document.createElement('div');
    iframe = document.createElement('iframe');
    iframe.setAttribute('src', 'https://www.youtube.com/embed/abcdefghijk?enablejsapi=1');
    container.appendChild(iframe);
    document.body.appendChild(container);

    playerState = PLAYING;
    currentTime = 0;
    duration = 20;

    mockPlayer = {
      getCurrentTime: () => currentTime,
      getDuration: () => duration,
      getPlayerState: () => playerState,
      destroy: jasmine.createSpy('destroy'),
    };

    YT = {
      Player: function (
        this: void,
        _el: HTMLElement | string,
        options?: { events?: { onReady?: (e: { target: YtPlayerLike }) => void } }
      ) {
        // Synchronous ready so tests don't depend on microtasks under jasmine.clock.
        options?.events?.onReady?.({ target: mockPlayer });
        return mockPlayer;
      } as unknown as YtNamespace['Player'],
      PlayerState: {
        UNSTARTED: -1,
        ENDED: 0,
        PLAYING,
        PAUSED,
        BUFFERING: 3,
        CUED: 5,
      },
    };

    loadApi = jasmine.createSpy('loadYoutubeApi').and.returnValue(Promise.resolve(YT));

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });

  afterEach(() => {
    container.remove();
    resetYoutubeIframeApiLoaderForTests();
    jasmine.clock().uninstall();
  });

  async function flushApi(): Promise<void> {
    // Resolve the loadYoutubeApi promise under the real microtask queue.
    await Promise.resolve();
    await Promise.resolve();
    jasmine.clock().tick(0);
  }

  function youtubeWatched(tracker: VideoWatchTracker): number {
    return (
      tracker as unknown as { youtubeTracks: Array<{ watched: number }> }
    ).youtubeTracks[0]?.watched ?? 0;
  }

  it('does not inject youtube.com/iframe_api when no YouTube iframe is present', async () => {
    container.innerHTML = '<p>texto</p>';
    const before = document.querySelectorAll(
      'script[src="https://www.youtube.com/iframe_api"]'
    ).length;
    const tracker = new VideoWatchTracker({
      container,
      onThresholdMet,
      loadYoutubeApi: loadApi,
    });
    tracker.start();
    expect(loadApi).not.toHaveBeenCalled();
    const after = document.querySelectorAll(
      'script[src="https://www.youtube.com/iframe_api"]'
    ).length;
    expect(after).toBe(before);
    tracker.destroy();
  });

  it('counts PLAYING deltas via poll, ignores scrub jumps, and fires once', async () => {
    const tracker = new VideoWatchTracker({
      container,
      onThresholdMet,
      loadYoutubeApi: loadApi,
    });
    tracker.start();
    await flushApi();

    for (let t = 1; t <= 10; t++) {
      currentTime = t;
      jasmine.clock().tick(YOUTUBE_POLL_MS);
    }
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    expect(youtubeWatched(tracker)).toBeGreaterThanOrEqual(10);

    currentTime = 11;
    jasmine.clock().tick(YOUTUBE_POLL_MS);
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    tracker.destroy();
  });

  it('ignores scrubbing jumps and does not count when paused or hidden', async () => {
    const tracker = new VideoWatchTracker({
      container,
      onThresholdMet,
      loadYoutubeApi: loadApi,
    });
    tracker.start();
    await flushApi();

    currentTime = 1;
    jasmine.clock().tick(YOUTUBE_POLL_MS);
    expect(youtubeWatched(tracker)).toBeCloseTo(1, 5);

    currentTime = 100;
    jasmine.clock().tick(YOUTUBE_POLL_MS);
    expect(youtubeWatched(tracker)).toBeCloseTo(1, 5);

    playerState = PAUSED;
    currentTime = 101;
    jasmine.clock().tick(YOUTUBE_POLL_MS);
    expect(youtubeWatched(tracker)).toBeCloseTo(1, 5);

    playerState = PLAYING;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    currentTime = 102;
    jasmine.clock().tick(YOUTUBE_POLL_MS);
    expect(youtubeWatched(tracker)).toBeCloseTo(1, 5);
    expect(onThresholdMet).not.toHaveBeenCalled();
    tracker.destroy();
  });

  it('falls back to 10s visible-tab dwell when the API fails to load', async () => {
    loadApi.and.returnValue(Promise.reject(new Error('blocked')));
    let now = 1_000_000;
    const tracker = new VideoWatchTracker({
      container,
      onThresholdMet,
      loadYoutubeApi: loadApi,
      now: () => now,
    });
    tracker.start();
    await flushApi();

    expect(tracker.isUsingYoutubeFallbackForTests()).toBe(true);

    for (let i = 0; i < 39; i++) {
      now += 250;
      jasmine.clock().tick(250);
    }
    expect(onThresholdMet).not.toHaveBeenCalled();

    now += 250;
    jasmine.clock().tick(250);
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    tracker.destroy();
  });

  it('pauses fallback dwell while the tab is hidden', async () => {
    loadApi.and.returnValue(Promise.reject(new Error('blocked')));
    let now = 1_000_000;
    let visibility: DocumentVisibilityState = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });

    const tracker = new VideoWatchTracker({
      container,
      onThresholdMet,
      loadYoutubeApi: loadApi,
      now: () => now,
    });
    tracker.start();
    await flushApi();

    for (let i = 0; i < 20; i++) {
      now += 250;
      jasmine.clock().tick(250);
    }
    expect(onThresholdMet).not.toHaveBeenCalled();

    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    for (let i = 0; i < 40; i++) {
      now += 250;
      jasmine.clock().tick(250);
    }
    expect(onThresholdMet).not.toHaveBeenCalled();

    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    for (let i = 0; i < Math.ceil(YOUTUBE_API_FALLBACK_SECONDS / 0.25); i++) {
      now += 250;
      jasmine.clock().tick(250);
    }
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    tracker.destroy();
  });

  it('falls back after the API load timeout (~5s)', () => {
    loadApi.and.returnValue(new Promise<YtNamespace>(() => undefined));
    let now = 1_000_000;
    const tracker = new VideoWatchTracker({
      container,
      onThresholdMet,
      loadYoutubeApi: loadApi,
      now: () => now,
    });
    tracker.start();

    expect(tracker.isUsingYoutubeFallbackForTests()).toBe(false);
    jasmine.clock().tick(YOUTUBE_API_LOAD_TIMEOUT_MS);
    expect(tracker.isUsingYoutubeFallbackForTests()).toBe(true);

    for (let i = 0; i < Math.ceil(YOUTUBE_API_FALLBACK_SECONDS / 0.25); i++) {
      now += 250;
      jasmine.clock().tick(250);
    }
    expect(onThresholdMet).toHaveBeenCalledTimes(1);
    tracker.destroy();
  });

  it('destroy clears YT.Player and stops further poll callbacks', async () => {
    const tracker = new VideoWatchTracker({
      container,
      onThresholdMet,
      loadYoutubeApi: loadApi,
    });
    tracker.start();
    await flushApi();
    tracker.destroy();
    expect(mockPlayer.destroy).toHaveBeenCalled();

    currentTime = 50;
    jasmine.clock().tick(YOUTUBE_POLL_MS * 5);
    expect(onThresholdMet).not.toHaveBeenCalled();
  });
});

describe('loadYoutubeIframeApi singleton', () => {
  afterEach(() => {
    resetYoutubeIframeApiLoaderForTests();
    document
      .querySelectorAll('script[src="https://www.youtube.com/iframe_api"]')
      .forEach((s) => s.remove());
    window.YT = undefined;
  });

  it('injects the script only once across concurrent callers', async () => {
    const p1 = loadYoutubeIframeApi();
    const p2 = loadYoutubeIframeApi();
    const scripts = document.querySelectorAll(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    expect(scripts.length).toBe(1);

    window.YT = {
      Player: function () {
        return {
          getCurrentTime: () => 0,
          getDuration: () => 0,
          getPlayerState: () => -1,
          destroy: () => undefined,
        };
      } as unknown as YtNamespace['Player'],
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
    };
    window.onYouTubeIframeAPIReady?.();

    await expectAsync(p1).toBeResolved();
    await expectAsync(p2).toBeResolved();
  });
});
