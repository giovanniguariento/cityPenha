import {
  aspectRatioCss,
  extractPostVideoFromHtml,
  mediaOrientation,
  prepareWatchPageMediaHtml,
} from './extract-post-video';

describe('extract-post-video', () => {
  describe('aspectRatioCss', () => {
    it('formats positive dimensions for CSS aspect-ratio', () => {
      expect(aspectRatioCss(1080, 1920)).toBe('1080 / 1920');
      expect(aspectRatioCss(16.4, 9.2)).toBe('16 / 9');
    });

    it('returns undefined for missing or non-positive values', () => {
      expect(aspectRatioCss(undefined, 1920)).toBeUndefined();
      expect(aspectRatioCss(1080, undefined)).toBeUndefined();
      expect(aspectRatioCss(0, 1920)).toBeUndefined();
      expect(aspectRatioCss(1080, -1)).toBeUndefined();
      expect(aspectRatioCss(NaN, 1920)).toBeUndefined();
    });
  });

  describe('mediaOrientation', () => {
    it('classifies portrait and landscape', () => {
      expect(mediaOrientation(1080, 1920)).toBe('portrait');
      expect(mediaOrientation(1920, 1080)).toBe('landscape');
      expect(mediaOrientation(1000, 1000)).toBe('landscape');
    });

    it('returns undefined for invalid dimensions', () => {
      expect(mediaOrientation(undefined, 100)).toBeUndefined();
      expect(mediaOrientation(0, 100)).toBeUndefined();
    });
  });

  describe('extractPostVideoFromHtml', () => {
    it('reads self-hosted video src, poster, width and height', () => {
      const html =
        '<figure class="wp-block-video"><video src="https://cdn.example/v.mp4" poster="https://cdn.example/p.jpg" width="1080" height="1920"></video></figure>';
      expect(extractPostVideoFromHtml(html)).toEqual({
        contentUrl: 'https://cdn.example/v.mp4',
        thumbnailUrl: 'https://cdn.example/p.jpg',
        width: 1080,
        height: 1920,
      });
    });

    it('falls back to thumbnail when poster is missing', () => {
      const html = '<video src="https://cdn.example/v.mp4"></video>';
      expect(extractPostVideoFromHtml(html, 'https://cdn.example/fallback.jpg')).toEqual({
        contentUrl: 'https://cdn.example/v.mp4',
        thumbnailUrl: 'https://cdn.example/fallback.jpg',
      });
    });

    it('reads iframe embed dimensions', () => {
      const html =
        '<iframe src="https://www.youtube.com/embed/abcdefghijk" width="560" height="315"></iframe>';
      const video = extractPostVideoFromHtml(html);
      expect(video?.embedUrl).toBe('https://www.youtube.com/embed/abcdefghijk');
      expect(video?.width).toBe(560);
      expect(video?.height).toBe(315);
      expect(video?.thumbnailUrl).toContain('abcdefghijk');
    });
  });

  describe('prepareWatchPageMediaHtml', () => {
    it('adds poster and preload, strips lazy loading', () => {
      const html = '<video src="https://cdn.example/v.mp4" loading="lazy"></video>';
      const prepared = prepareWatchPageMediaHtml(html, 'https://cdn.example/p.jpg');
      expect(prepared).toContain('poster="https://cdn.example/p.jpg"');
      expect(prepared).toContain('preload="metadata"');
      expect(prepared).not.toContain('loading="lazy"');
    });
  });
});
