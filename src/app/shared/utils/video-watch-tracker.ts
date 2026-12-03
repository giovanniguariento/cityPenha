import { isYoutubeEmbedSrc } from './classify-post-content';

/** Max HTML5 timeupdate delta (seconds) that still counts as real playback. */
export const HTML5_MAX_DELTA_SECONDS = 1.5;
/** Max YouTube poll delta (seconds) that still counts as real playback. */
export const YOUTUBE_MAX_DELTA_SECONDS = 2.0;
/** Fallback dwell when the YouTube IFrame API never loads. */
export const YOUTUBE_API_FALLBACK_SECONDS = 10;
/** How long to wait for the YouTube IFrame API before falling back. */
export const YOUTUBE_API_LOAD_TIMEOUT_MS = 5000;
/** Poll interval for YouTube currentTime while PLAYING. */
export const YOUTUBE_POLL_MS = 1000;

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

/** Minimal YT.Player surface used by the tracker (and by unit mocks). */
export interface YtPlayerLike {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}

export interface YtNamespace {
  Player: new (
    element: HTMLElement | string,
    options?: {
      events?: {
        onReady?: (event: { target: YtPlayerLike }) => void;
        onError?: (event: unknown) => void;
      };
    }
  ) => YtPlayerLike;
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number; BUFFERING: number; CUED: number; UNSTARTED: number };
}

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface VideoWatchTrackerOptions {
  /** Root that contains `<video>` / YouTube `<iframe>` players. */
  container: HTMLElement;
  /** Fired once when any player reaches its watch threshold. */
  onThresholdMet: () => void;
  /**
   * Optional injectable document (tests). Defaults to `globalThis.document`.
   * Must expose `visibilityState` and `addEventListener`/`removeEventListener`.
   */
  doc?: Document;
  /** Override YouTube API loader (tests). */
  loadYoutubeApi?: () => Promise<YtNamespace>;
  /** Override timers (tests). */
  now?: () => number;
}

interface Html5TrackState {
  video: HTMLVideoElement;
  lastTime: number;
  watched: number;
  required: number;
  onTimeUpdate: () => void;
  onPlay: () => void;
  onPause: () => void;
  onSeeking: () => void;
  onSeeked: () => void;
  onEnded: () => void;
}

interface YoutubeTrackState {
  iframe: HTMLIFrameElement;
  player: YtPlayerLike | null;
  lastTime: number;
  watched: number;
  required: number;
  pollId: ReturnType<typeof setInterval> | null;
}

/**
 * Shared watch threshold:
 * - duration < 10 → 80% of duration
 * - otherwise → clamp(duration * 0.5, 10, 30)
 * - missing / non-finite duration → 10s
 */
export function requiredWatchSeconds(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) {
    return 10;
  }
  if (duration < 10) {
    return duration * 0.8;
  }
  return Math.min(Math.max(duration * 0.5, 10), 30);
}

/** Anti-scrub gate shared by HTML5 / YouTube paths. */
export function isValidPlaybackDelta(delta: number, maxDelta: number): boolean {
  return delta > 0 && delta <= maxDelta;
}

// --- Singleton YouTube IFrame API loader (browser-only) --------------------

let youtubeApiPromise: Promise<YtNamespace> | null = null;

/**
 * Lazily injects `https://www.youtube.com/iframe_api` once per page lifetime.
 * Safe to call only when a YouTube embed is present.
 */
export function loadYoutubeIframeApi(): Promise<YtNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (youtubeApiPromise) {
    return youtubeApiPromise;
  }

  youtubeApiPromise = new Promise<YtNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prevReady?.();
      } catch {
        // ignore prior handler errors
      }
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YT.Player missing after iframe_api ready'));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`
    );
    if (existing) {
      existing.addEventListener('error', () => reject(new Error('YouTube iframe_api script error')), {
        once: true,
      });
      // Script already injected — ready callback (above) or existing YT will settle.
      if (window.YT?.Player) {
        resolve(window.YT);
      }
      return;
    }

    const script = document.createElement('script');
    script.src = YOUTUBE_IFRAME_API_SRC;
    script.async = true;
    script.onerror = () => reject(new Error('YouTube iframe_api failed to load'));
    document.head.appendChild(script);
  });

  // Allow a later retry after a hard failure (adblocker).
  youtubeApiPromise.catch(() => {
    youtubeApiPromise = null;
  });

  return youtubeApiPromise;
}

/** Test-only: clears the singleton so the next load injects again. */
export function resetYoutubeIframeApiLoaderForTests(): void {
  youtubeApiPromise = null;
  if (typeof window !== 'undefined') {
    delete window.onYouTubeIframeAPIReady;
  }
}

/**
 * Observes HTML5 `<video>` and YouTube embeds inside a container and fires
 * `onThresholdMet` once when anti-scrub real watch time crosses the threshold.
 * SSR-safe when never constructed on the server (caller must guard).
 */
export class VideoWatchTracker {
  private readonly container: HTMLElement;
  private readonly onThresholdMet: () => void;
  private readonly doc: Document;
  private readonly loadYoutubeApi: () => Promise<YtNamespace>;
  private readonly now: () => number;

  private destroyed = false;
  private completed = false;
  private readonly html5Tracks: Html5TrackState[] = [];
  private readonly youtubeTracks: YoutubeTrackState[] = [];
  private visibilityHandler: (() => void) | null = null;

  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private fallbackWatched = 0;
  private fallbackLastTick: number | null = null;
  private apiTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private usingFallback = false;

  constructor(options: VideoWatchTrackerOptions) {
    this.container = options.container;
    this.onThresholdMet = options.onThresholdMet;
    this.doc = options.doc ?? document;
    this.loadYoutubeApi = options.loadYoutubeApi ?? loadYoutubeIframeApi;
    this.now = options.now ?? (() => Date.now());
  }

  /** Attach listeners / start YouTube polling. Idempotent until destroy(). */
  start(): void {
    if (this.destroyed || this.completed) return;

    const videos = Array.from(this.container.querySelectorAll('video'));
    for (const video of videos) {
      this.attachHtml5(video);
    }

    const iframes = Array.from(this.container.querySelectorAll('iframe')).filter((el) =>
      isYoutubeEmbedSrc(el.getAttribute('src'))
    );

    this.visibilityHandler = () => this.onVisibilityChange();
    this.doc.addEventListener('visibilitychange', this.visibilityHandler);

    if (iframes.length > 0) {
      for (const iframe of iframes) {
        this.youtubeTracks.push({
          iframe,
          player: null,
          lastTime: 0,
          watched: 0,
          required: 10,
          pollId: null,
        });
      }
      this.bootstrapYoutube(iframes);
    }
  }

  /** Removes all listeners, intervals, and YT.Player instances. */
  destroy(): void {
    this.destroyed = true;
    this.clearApiTimeout();
    this.stopFallbackDwell();

    if (this.visibilityHandler) {
      this.doc.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }

    for (const track of this.html5Tracks) {
      track.video.removeEventListener('timeupdate', track.onTimeUpdate);
      track.video.removeEventListener('play', track.onPlay);
      track.video.removeEventListener('pause', track.onPause);
      track.video.removeEventListener('seeking', track.onSeeking);
      track.video.removeEventListener('seeked', track.onSeeked);
      track.video.removeEventListener('ended', track.onEnded);
    }
    this.html5Tracks.length = 0;

    for (const track of this.youtubeTracks) {
      if (track.pollId != null) {
        clearInterval(track.pollId);
        track.pollId = null;
      }
      try {
        track.player?.destroy();
      } catch {
        // YT.Player.destroy can throw if the iframe is already gone
      }
      track.player = null;
    }
    this.youtubeTracks.length = 0;
  }

  /** Test helper: current accumulated watch seconds for the first HTML5 track. */
  getHtml5WatchedSecondsForTests(): number {
    return this.html5Tracks[0]?.watched ?? 0;
  }

  /** Test helper: whether the YouTube API fallback dwell is active. */
  isUsingYoutubeFallbackForTests(): boolean {
    return this.usingFallback;
  }

  // --- HTML5 ----------------------------------------------------------------

  private attachHtml5(video: HTMLVideoElement): void {
    const track: Html5TrackState = {
      video,
      lastTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
      watched: 0,
      required: requiredWatchSeconds(video.duration),
      onTimeUpdate: () => this.onHtml5TimeUpdate(track),
      onPlay: () => {
        track.lastTime = Number.isFinite(video.currentTime) ? video.currentTime : track.lastTime;
        if (Number.isFinite(video.duration) && video.duration > 0) {
          track.required = requiredWatchSeconds(video.duration);
        }
      },
      onPause: () => {
        track.lastTime = Number.isFinite(video.currentTime) ? video.currentTime : track.lastTime;
      },
      onSeeking: () => {
        /* seeking flag is read on timeupdate; keep lastTime until seeked */
      },
      onSeeked: () => {
        track.lastTime = Number.isFinite(video.currentTime) ? video.currentTime : track.lastTime;
      },
      onEnded: () => {
        track.lastTime = Number.isFinite(video.currentTime) ? video.currentTime : track.lastTime;
      },
    };

    video.addEventListener('timeupdate', track.onTimeUpdate);
    video.addEventListener('play', track.onPlay);
    video.addEventListener('pause', track.onPause);
    video.addEventListener('seeking', track.onSeeking);
    video.addEventListener('seeked', track.onSeeked);
    video.addEventListener('ended', track.onEnded);
    this.html5Tracks.push(track);

    // Duration may already be known.
    if (Number.isFinite(video.duration) && video.duration > 0) {
      track.required = requiredWatchSeconds(video.duration);
    }
  }

  private onHtml5TimeUpdate(track: Html5TrackState): void {
    if (this.destroyed || this.completed) return;

    const video = track.video;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      track.required = requiredWatchSeconds(video.duration);
    }

    const current = Number.isFinite(video.currentTime) ? video.currentTime : track.lastTime;
    const delta = current - track.lastTime;
    track.lastTime = current;

    if (video.paused || video.seeking) return;
    if (this.doc.visibilityState !== 'visible') return;
    if (!isValidPlaybackDelta(delta, HTML5_MAX_DELTA_SECONDS)) return;

    track.watched += delta;
    if (track.watched >= track.required) {
      this.complete();
    }
  }

  // --- YouTube --------------------------------------------------------------

  private bootstrapYoutube(iframes: HTMLIFrameElement[]): void {
    let settled = false;
    this.apiTimeoutId = setTimeout(() => {
      if (settled || this.destroyed || this.completed) return;
      settled = true;
      this.startFallbackDwell();
    }, YOUTUBE_API_LOAD_TIMEOUT_MS);

    this.loadYoutubeApi()
      .then((YT) => {
        if (settled || this.destroyed || this.completed) return;
        settled = true;
        this.clearApiTimeout();
        this.attachYoutubePlayers(YT, iframes);
      })
      .catch(() => {
        if (settled || this.destroyed || this.completed) return;
        settled = true;
        this.clearApiTimeout();
        this.startFallbackDwell();
      });
  }

  private attachYoutubePlayers(YT: YtNamespace, iframes: HTMLIFrameElement[]): void {
    iframes.forEach((iframe, index) => {
      const track = this.youtubeTracks[index];
      if (!track || this.destroyed) return;

      try {
        const player = new YT.Player(iframe, {
          events: {
            onReady: (event) => {
              if (this.destroyed || this.completed) return;
              track.player = event.target;
              const duration = event.target.getDuration();
              track.required = requiredWatchSeconds(duration);
              track.lastTime = event.target.getCurrentTime() || 0;
              this.ensureYoutubePoll(track, YT);
            },
            onError: () => {
              if (!this.usingFallback && !this.completed && !this.destroyed) {
                this.startFallbackDwell();
              }
            },
          },
        });
        track.player = player;
        this.ensureYoutubePoll(track, YT);
      } catch {
        if (!this.usingFallback) {
          this.startFallbackDwell();
        }
      }
    });
  }

  private ensureYoutubePoll(track: YoutubeTrackState, YT: YtNamespace): void {
    if (track.pollId != null || this.destroyed) return;
    track.pollId = setInterval(() => this.onYoutubePoll(track, YT), YOUTUBE_POLL_MS);
  }

  private onYoutubePoll(track: YoutubeTrackState, YT: YtNamespace): void {
    if (this.destroyed || this.completed || !track.player) return;

    let state: number;
    let current: number;
    let duration: number;
    try {
      state = track.player.getPlayerState();
      current = track.player.getCurrentTime();
      duration = track.player.getDuration();
    } catch {
      return;
    }

    if (Number.isFinite(duration) && duration > 0) {
      track.required = requiredWatchSeconds(duration);
    }

    const delta = current - track.lastTime;
    track.lastTime = current;

    if (state !== YT.PlayerState.PLAYING) return;
    if (this.doc.visibilityState !== 'visible') return;
    if (!isValidPlaybackDelta(delta, YOUTUBE_MAX_DELTA_SECONDS)) return;

    track.watched += delta;
    if (track.watched >= track.required) {
      this.complete();
    }
  }

  // --- Adblocker / API failure fallback -------------------------------------

  private startFallbackDwell(): void {
    if (this.usingFallback || this.destroyed || this.completed) return;
    this.usingFallback = true;
    this.fallbackWatched = 0;
    this.fallbackLastTick = this.now();
    this.fallbackTimer = setInterval(() => this.onFallbackTick(), 250);
  }

  private onFallbackTick(): void {
    if (this.destroyed || this.completed) return;
    const now = this.now();
    const last = this.fallbackLastTick ?? now;
    this.fallbackLastTick = now;

    if (this.doc.visibilityState !== 'visible') return;

    const deltaSec = (now - last) / 1000;
    if (!isValidPlaybackDelta(deltaSec, 2.0)) {
      // Large gap (e.g. tab slept) — don't credit the whole pause.
      return;
    }
    this.fallbackWatched += deltaSec;
    if (this.fallbackWatched >= YOUTUBE_API_FALLBACK_SECONDS) {
      this.complete();
    }
  }

  private stopFallbackDwell(): void {
    if (this.fallbackTimer != null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.fallbackLastTick = null;
  }

  private clearApiTimeout(): void {
    if (this.apiTimeoutId != null) {
      clearTimeout(this.apiTimeoutId);
      this.apiTimeoutId = null;
    }
  }

  private onVisibilityChange(): void {
    if (this.doc.visibilityState === 'visible') {
      // Resync lastTime so the first tick after returning doesn't invent a huge delta.
      for (const track of this.html5Tracks) {
        track.lastTime = Number.isFinite(track.video.currentTime)
          ? track.video.currentTime
          : track.lastTime;
      }
      for (const track of this.youtubeTracks) {
        if (track.player) {
          try {
            track.lastTime = track.player.getCurrentTime();
          } catch {
            /* ignore */
          }
        }
      }
      if (this.usingFallback) {
        this.fallbackLastTick = this.now();
      }
    }
  }

  private complete(): void {
    if (this.completed || this.destroyed) return;
    this.completed = true;
    this.stopFallbackDwell();
    this.clearApiTimeout();
    try {
      this.onThresholdMet();
    } catch {
      // Caller errors must not break cleanup paths.
    }
  }
}
