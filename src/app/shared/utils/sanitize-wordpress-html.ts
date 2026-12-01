import type { Config } from 'isomorphic-dompurify';
import { sanitizeWithPolicy } from './sanitize-html-policy';

/** Allowed tags/attrs for WordPress post HTML rendered in the news page. */
const WP_HTML_CONFIG: Config = {
  USE_PROFILES: { html: true },
  ADD_TAGS: ['iframe', 'figure', 'figcaption', 'picture', 'source', 'video', 'audio', 'track'],
  ADD_ATTR: [
    'target',
    'allow',
    'allowfullscreen',
    'frameborder',
    'scrolling',
    'loading',
    'decoding',
    'srcset',
    'sizes',
  ],
  FORBID_TAGS: ['script', 'style', 'form', 'input', 'button', 'textarea', 'select', 'object', 'embed'],
  ALLOW_DATA_ATTR: true,
};

/**
 * Sanitizes WordPress HTML before Angular TrustHtml / innerHTML binding.
 * Iframes are limited to https YouTube/Vimeo embeds.
 * Safe for SSR (isomorphic-dompurify).
 */
export function sanitizeWordpressHtml(html: string): string {
  if (!html) return '';
  return sanitizeWithPolicy(html, WP_HTML_CONFIG, { restrictIframeHosts: true });
}
