import DOMPurify, { type Config } from 'isomorphic-dompurify';

/** YouTube/Vimeo iframe hosts (aligned with backend sanitizePostArticleHtml). */
const EMBED_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  'player.vimeo.com',
]);

const URL_ATTRS = ['href', 'src'] as const;

/** True for an `https://` iframe src whose hostname is exactly one of the allowed embed hosts. */
function isSafeEmbedSrc(src: string): boolean {
  if (!src.startsWith('https://')) return false;
  try {
    return EMBED_HOSTS.has(new URL(src).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * True when the browser would resolve the URL against another host (`//host`, `/\host`, `\\host`),
 * accounting for leading C0/space chars it trims and tab/newline chars it strips anywhere.
 */
function isProtocolRelativeUrl(value: string): boolean {
  const normalized = value.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, '');
  return /^[\\/]{2}/.test(normalized);
}

function enforceNoopener(anchor: Element): void {
  const tokens = (anchor.getAttribute('rel') ?? '')
    .split(/\s+/)
    .filter((token) => token && token.toLowerCase() !== 'opener');
  const lower = tokens.map((token) => token.toLowerCase());
  for (const required of ['noopener', 'noreferrer']) {
    if (!lower.includes(required)) tokens.push(required);
  }
  anchor.setAttribute('rel', tokens.join(' '));
}

export interface SanitizePolicyOptions {
  /** Remove `<iframe>` elements whose src is not an https YouTube/Vimeo embed. */
  restrictIframeHosts?: boolean;
}

/**
 * DOMPurify with the shared link policy: strips protocol-relative href/src, forces
 * `rel="noopener noreferrer"` on `target="_blank"` links and (optionally) enforces the
 * iframe host allowlist. Hooks are global on the DOMPurify singleton, so they are
 * registered only for the duration of this synchronous call.
 */
export function sanitizeWithPolicy(
  html: string,
  config: Config,
  options: SanitizePolicyOptions = {}
): string {
  try {
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.nodeType !== 1) return;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();

      if (options.restrictIframeHosts && tag === 'iframe') {
        if (!isSafeEmbedSrc(el.getAttribute('src')?.trim() ?? '')) {
          el.remove();
          return;
        }
      }

      for (const attr of URL_ATTRS) {
        const value = el.getAttribute(attr);
        if (value !== null && isProtocolRelativeUrl(value)) {
          el.removeAttribute(attr);
        }
      }

      if (tag === 'a' && el.getAttribute('target')?.trim().toLowerCase() === '_blank') {
        enforceNoopener(el);
      }
    });
    return DOMPurify.sanitize(html, config);
  } finally {
    DOMPurify.removeAllHooks();
  }
}
