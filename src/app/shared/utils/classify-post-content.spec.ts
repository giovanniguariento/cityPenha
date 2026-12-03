import {
  appendYoutubeJsApiParams,
  classifyPostContent,
  ensureYoutubeEmbedJsApi,
  htmlHasSelfHostedVideo,
  htmlHasYoutubeEmbed,
  isYoutubeEmbedSrc,
  VIDEO_MIXED_WORD_THRESHOLD,
} from './classify-post-content';

function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `palavra${i}`).join(' ');
}

describe('classify-post-content', () => {
  describe('isYoutubeEmbedSrc', () => {
    it('accepts youtube.com and youtube-nocookie.com /embed/ URLs', () => {
      expect(isYoutubeEmbedSrc('https://www.youtube.com/embed/abcdefghijk')).toBe(true);
      expect(isYoutubeEmbedSrc('https://youtube.com/embed/abcdefghijk?si=abc')).toBe(true);
      expect(isYoutubeEmbedSrc('https://www.youtube-nocookie.com/embed/abcdefghijk')).toBe(true);
    });

    it('rejects non-embed YouTube URLs and look-alikes', () => {
      expect(isYoutubeEmbedSrc('https://www.youtube.com/watch?v=abcdefghijk')).toBe(false);
      expect(isYoutubeEmbedSrc('https://youtube.com.evil.example/embed/abcdefghijk')).toBe(false);
      expect(isYoutubeEmbedSrc('https://player.vimeo.com/video/123')).toBe(false);
      expect(isYoutubeEmbedSrc('')).toBe(false);
      expect(isYoutubeEmbedSrc(null)).toBe(false);
    });
  });

  describe('classifyPostContent', () => {
    it('classifies plain text as article', () => {
      const result = classifyPostContent(`<p>${words(40)}</p>`);
      expect(result.type).toBe('article');
      expect(result.hasVideo).toBe(false);
      expect(result.wordCount).toBe(40);
    });

    it('classifies <video> + 20 words as video', () => {
      const html = `<p>${words(20)}</p><video src="https://cdn.example/v.mp4"></video>`;
      const result = classifyPostContent(html);
      expect(result.type).toBe('video');
      expect(result.hasSelfHostedVideo).toBe(true);
      expect(result.hasYoutubeEmbed).toBe(false);
      expect(result.wordCount).toBe(20);
    });

    it('classifies YouTube iframe + 20 words as video', () => {
      const html = `<p>${words(20)}</p><iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe>`;
      const result = classifyPostContent(html);
      expect(result.type).toBe('video');
      expect(result.hasYoutubeEmbed).toBe(true);
      expect(result.wordCount).toBe(20);
    });

    it('classifies youtube-nocookie + 120 words as mixed', () => {
      const html = `<p>${words(120)}</p><iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk"></iframe>`;
      const result = classifyPostContent(html);
      expect(result.type).toBe('mixed');
      expect(result.hasYoutubeEmbed).toBe(true);
      expect(result.wordCount).toBe(120);
      expect(result.wordCount).toBeGreaterThanOrEqual(VIDEO_MIXED_WORD_THRESHOLD);
    });

    it('treats wordCount exactly at the threshold with video as mixed', () => {
      const html = `<video src="https://cdn.example/v.mp4"></video><p>${words(80)}</p>`;
      expect(classifyPostContent(html).type).toBe('mixed');
    });

    it('treats wordCount 79 with video as video', () => {
      const html = `<video src="https://cdn.example/v.mp4"></video><p>${words(79)}</p>`;
      expect(classifyPostContent(html).type).toBe('video');
    });

    it('ignores non-YouTube iframes for video detection', () => {
      const html = `<p>${words(10)}</p><iframe src="https://player.vimeo.com/video/1"></iframe>`;
      expect(htmlHasYoutubeEmbed(html)).toBe(false);
      expect(classifyPostContent(html).type).toBe('article');
    });

    it('handles empty / null HTML as article', () => {
      expect(classifyPostContent('').type).toBe('article');
      expect(classifyPostContent(null).type).toBe('article');
      expect(classifyPostContent(undefined).type).toBe('article');
    });
  });

  describe('htmlHasSelfHostedVideo / htmlHasYoutubeEmbed', () => {
    it('detects video tags case-insensitively', () => {
      expect(htmlHasSelfHostedVideo('<VIDEO src="x.mp4"></VIDEO>')).toBe(true);
      expect(htmlHasSelfHostedVideo('<p>no media</p>')).toBe(false);
    });
  });

  describe('appendYoutubeJsApiParams / ensureYoutubeEmbedJsApi', () => {
    it('appends enablejsapi=1 while preserving existing query params', () => {
      const src = 'https://www.youtube.com/embed/abcdefghijk?si=abc&start=12&rel=0';
      const next = appendYoutubeJsApiParams(src);
      expect(next).toContain('enablejsapi=1');
      expect(next).toContain('si=abc');
      expect(next).toContain('start=12');
      expect(next).toContain('rel=0');
    });

    it('is idempotent when enablejsapi is already present', () => {
      const src = 'https://www.youtube.com/embed/abcdefghijk?enablejsapi=1&si=x';
      const once = appendYoutubeJsApiParams(src);
      const twice = appendYoutubeJsApiParams(once);
      expect(once).toBe(twice);
      expect((once.match(/enablejsapi=1/g) ?? []).length).toBe(1);
    });

    it('adds origin when provided and missing', () => {
      const next = appendYoutubeJsApiParams(
        'https://www.youtube.com/embed/abcdefghijk',
        'https://citypenha.example'
      );
      expect(next).toContain('enablejsapi=1');
      expect(next).toContain('origin=https%3A%2F%2Fcitypenha.example');
    });

    it('does not overwrite an existing origin param', () => {
      const src = 'https://www.youtube.com/embed/abcdefghijk?origin=https%3A%2F%2Fold.example';
      const next = appendYoutubeJsApiParams(src, 'https://new.example');
      expect(next).toContain('origin=https%3A%2F%2Fold.example');
      expect(next).not.toContain('new.example');
    });

    it('leaves non-YouTube iframes untouched', () => {
      const html =
        '<iframe src="https://player.vimeo.com/video/1"></iframe>' +
        '<iframe src="https://www.youtube.com/embed/abcdefghijk?si=1"></iframe>';
      const out = ensureYoutubeEmbedJsApi(html, 'https://app.example');
      expect(out).toContain('src="https://player.vimeo.com/video/1"');
      expect(out).not.toMatch(/vimeo\.com\/video\/1[^"]*enablejsapi/);
      expect(out).toMatch(/youtube\.com\/embed\/abcdefghijk\?[^"]*enablejsapi=1/);
      expect(out).toContain('origin=https%3A%2F%2Fapp.example');
    });

    it('normalizes youtube-nocookie embeds', () => {
      const html = '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk"></iframe>';
      const out = ensureYoutubeEmbedJsApi(html);
      expect(out).toContain('youtube-nocookie.com/embed/abcdefghijk');
      expect(out).toContain('enablejsapi=1');
    });

    it('returns unchanged HTML when there are no iframes', () => {
      const html = '<p>texto</p><video src="https://cdn.example/v.mp4"></video>';
      expect(ensureYoutubeEmbedJsApi(html)).toBe(html);
    });
  });
});
