import { articleWordCount } from './article-word-count';

/** Read-XP content shape used by NewsPage video-watch tracking. */
export type PostContentType = 'article' | 'video' | 'mixed';

/** Posts at or above this plain-word count with video are treated as mixed. */
export const VIDEO_MIXED_WORD_THRESHOLD = 80;

const YOUTUBE_EMBED_HOST =
  /^(?:https?:)?\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\//i;

/**
 * True when `src` is a YouTube or youtube-nocookie embed URL
 * (`/embed/` path), ignoring look-alike hosts.
 */
export function isYoutubeEmbedSrc(src: string | null | undefined): boolean {
  if (!src) return false;
  try {
    const url = new URL(src, 'https://example.invalid');
    const host = url.hostname.toLowerCase();
    if (host !== 'youtube.com' && host !== 'www.youtube.com' && host !== 'youtube-nocookie.com' && host !== 'www.youtube-nocookie.com') {
      return false;
    }
    return /^\/embed\//i.test(url.pathname);
  } catch {
    return YOUTUBE_EMBED_HOST.test(src.trim());
  }
}

/** Detects self-hosted `<video>` tags in HTML (case-insensitive). */
export function htmlHasSelfHostedVideo(html: string): boolean {
  return /<video\b/i.test(html);
}

/** Detects YouTube / youtube-nocookie embed iframes in HTML. */
export function htmlHasYoutubeEmbed(html: string): boolean {
  if (!/<iframe\b/i.test(html)) return false;
  const srcRe = /<iframe\b[^>]*\ssrc=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = srcRe.exec(html)) !== null) {
    if (isYoutubeEmbedSrc(match[1])) return true;
  }
  return false;
}

/**
 * Appends `enablejsapi=1` (and optional `origin`) to a YouTube embed URL
 * while preserving existing query params. Idempotent when already present.
 */
export function appendYoutubeJsApiParams(src: string, origin?: string): string {
  if (!isYoutubeEmbedSrc(src)) return src;
  try {
    const url = new URL(src);
    if (url.searchParams.get('enablejsapi') !== '1') {
      url.searchParams.set('enablejsapi', '1');
    }
    if (origin && !url.searchParams.has('origin')) {
      url.searchParams.set('origin', origin);
    }
    return url.toString();
  } catch {
    return src;
  }
}

/**
 * Rewrites YouTube iframe `src` values in article HTML so the IFrame API
 * can control them. Non-YouTube iframes are left untouched.
 */
export function ensureYoutubeEmbedJsApi(html: string, origin?: string): string {
  if (!html || !/<iframe\b/i.test(html)) return html;

  return html.replace(/<iframe\b[^>]*>/gi, (tag) => {
    const srcMatch = /\ssrc=(["'])([^"']*)\1/i.exec(tag);
    if (!srcMatch) return tag;
    const quote = srcMatch[1];
    const rawSrc = srcMatch[2];
    if (!isYoutubeEmbedSrc(rawSrc)) return tag;
    const next = appendYoutubeJsApiParams(rawSrc, origin);
    if (next === rawSrc) return tag;
    return tag.replace(srcMatch[0], ` src=${quote}${next}${quote}`);
  });
}

export interface PostContentClassification {
  type: PostContentType;
  wordCount: number;
  hasVideo: boolean;
  hasSelfHostedVideo: boolean;
  hasYoutubeEmbed: boolean;
}

/**
 * Classifies rendered post HTML for read-XP tracking:
 * - `video`  — has `<video>` or YouTube iframe AND wordCount < 80
 * - `mixed`  — has video AND wordCount >= 80
 * - `article` — no video present
 */
export function classifyPostContent(html: string | null | undefined): PostContentClassification {
  const safe = html ?? '';
  const wordCount = articleWordCount(safe);
  const hasSelfHostedVideo = htmlHasSelfHostedVideo(safe);
  const hasYoutubeEmbed = htmlHasYoutubeEmbed(safe);
  const hasVideo = hasSelfHostedVideo || hasYoutubeEmbed;

  let type: PostContentType = 'article';
  if (hasVideo) {
    type = wordCount < VIDEO_MIXED_WORD_THRESHOLD ? 'video' : 'mixed';
  }

  return { type, wordCount, hasVideo, hasSelfHostedVideo, hasYoutubeEmbed };
}
