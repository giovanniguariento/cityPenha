import type { Config } from 'isomorphic-dompurify';
import { sanitizeWithPolicy } from './sanitize-html-policy';

/** Strict allowlist for short-post description (aligned with backend sanitize). */
const DESCRIPTION_HTML_CONFIG: Config = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a'],
  ALLOWED_ATTR: ['href', 'rel', 'target'],
  ALLOW_DATA_ATTR: false,
};

/** Article body allowlist (aligned with backend sanitizePostArticleHtml). */
const ARTICLE_HTML_CONFIG: Config = {
  ALLOWED_TAGS: [
    'p',
    'br',
    'strong',
    'b',
    'em',
    'i',
    'u',
    'ul',
    'ol',
    'li',
    'a',
    'h2',
    'h3',
    'blockquote',
    'hr',
    'img',
    'figure',
    'video',
    'iframe',
  ],
  ALLOWED_ATTR: [
    'href',
    'rel',
    'target',
    'src',
    'alt',
    'loading',
    'class',
    'controls',
    'poster',
    'preload',
    'width',
    'height',
    'title',
    'allow',
    'allowfullscreen',
    'referrerpolicy',
    'frameborder',
  ],
  ALLOW_DATA_ATTR: false,
};

/**
 * Sanitizes description HTML before POST /post/create (video caption).
 * Does not allow iframe/video (unlike full WordPress content sanitizer).
 */
export function sanitizePostDescriptionHtml(html: string): string {
  if (!html) return '';
  return sanitizeWithPolicy(html, DESCRIPTION_HTML_CONFIG);
}

/**
 * Sanitizes TipTap article HTML before POST /post/create (type=article).
 * Aligned with backend: only https YouTube/Vimeo iframe hosts.
 */
export function sanitizePostArticleHtml(html: string): string {
  if (!html) return '';
  return sanitizeWithPolicy(html, ARTICLE_HTML_CONFIG, { restrictIframeHosts: true });
}

/** True when TipTap/HTML has no meaningful plain text and no media. */
export function isEmptyPostHtml(html: string): boolean {
  if (!html?.trim()) return true;
  if (/<(img|video|iframe)\b[^>]*\ssrc=["'][^"']+["']/i.test(html)) {
    return false;
  }
  const plain = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return !plain;
}

export function plainTextFromPostHtml(html: string): string {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
