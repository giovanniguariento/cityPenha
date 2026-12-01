import { SITE_URL } from '../constants/site-url';

const CODE_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const PROTOCOL_RELATIVE_RE = /^[\\/]{2}/;
const FALLBACK_SITE_URL = 'https://citypenhadigital.com.br';

function resolveSiteOrigin(): string {
  try {
    return new URL(SITE_URL).origin;
  } catch {
    return new URL(FALLBACK_SITE_URL).origin;
  }
}

/**
 * Extrai o `code` de um payload lido pela câmera.
 * Aceita URL absoluta do CityPenha (`…/qr/<code>`), path `/qr/<code>` ou o code puro.
 * URLs absolutas (ou protocol-relative) de outra origem são rejeitadas.
 */
export function extractCityPenhaQrCode(raw: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;

  if (CODE_RE.test(trimmed) && !trimmed.includes('/')) {
    return trimmed;
  }

  if (PROTOCOL_RELATIVE_RE.test(trimmed)) return null;

  try {
    const siteOrigin = resolveSiteOrigin();
    const url = SCHEME_RE.test(trimmed)
      ? new URL(trimmed)
      : new URL(trimmed.startsWith('/') ? trimmed : `/${trimmed}`, siteOrigin);
    if (url.origin !== siteOrigin) return null;

    const path = url.pathname.replace(/\/+$/, '');
    const match = path.match(/\/qr\/([^/]+)$/i);
    if (!match?.[1]) return null;
    const code = decodeURIComponent(match[1]).trim();
    return CODE_RE.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** True se a rota atual já é a página do evento deste slug. */
export function isOnExperiencePage(currentUrl: string, slug: string): boolean {
  const path = (currentUrl || '').split('?')[0].replace(/\/+$/, '');
  return path === `/experiencias/${slug}` || path.endsWith(`/experiencias/${slug}`);
}
