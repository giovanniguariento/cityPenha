import { sanitizeWordpressHtml } from './sanitize-wordpress-html';

/** Parses sanitizer output into an inert DOM (template content never runs scripts/handlers). */
function parse(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}

function eventHandlerAttributes(root: ParentNode): string[] {
  const found: string[] = [];
  root.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.toLowerCase().startsWith('on')) {
        found.push(`${el.tagName.toLowerCase()}[${attr.name}]`);
      }
    }
  });
  return found;
}

function executableUrls(root: ParentNode): string[] {
  const found: string[] = [];
  root.querySelectorAll('[href],[src],[xlink\\:href],[action],[formaction],[srcdoc]').forEach((el) => {
    for (const name of ['href', 'src', 'xlink:href', 'action', 'formaction', 'srcdoc']) {
      const value = el.getAttribute(name);
      if (value !== null && /^\s*(javascript|vbscript):/i.test(value.replace(/[\u0000-\u0020]/g, ''))) {
        found.push(`${el.tagName.toLowerCase()}[${name}]=${value}`);
      }
    }
  });
  return found;
}

describe('sanitizeWordpressHtml', () => {
  describe('empty input', () => {
    it('returns an empty string for empty/falsy input', () => {
      expect(sanitizeWordpressHtml('')).toBe('');
      expect(sanitizeWordpressHtml(undefined as unknown as string)).toBe('');
      expect(sanitizeWordpressHtml(null as unknown as string)).toBe('');
    });
  });

  describe('script execution vectors are neutralised', () => {
    it('removes <script> elements and their payload text', () => {
      const out = sanitizeWordpressHtml('<p>ok</p><script>alert(1)</script>');
      const dom = parse(out);

      expect(dom.querySelector('script')).toBeNull();
      expect(out).not.toContain('alert(1)');
      expect(dom.querySelector('p')?.textContent).toBe('ok');
    });

    it('removes nested/obfuscated script tags', () => {
      const out = sanitizeWordpressHtml('<scr<script>ipt>alert(1)</scr</script>ipt>');

      expect(parse(out).querySelector('script')).toBeNull();
      expect(eventHandlerAttributes(parse(out))).toEqual([]);
    });

    it('strips onerror from <img src=x onerror=alert(1)> but keeps the image', () => {
      const out = sanitizeWordpressHtml('<img src=x onerror=alert(1)>');
      const img = parse(out).querySelector('img');

      expect(img).not.toBeNull();
      expect(img?.hasAttribute('onerror')).toBe(false);
      expect(out).not.toContain('alert(1)');
    });

    it('drops <svg onload=alert(1)> (SVG is outside the html profile)', () => {
      const out = sanitizeWordpressHtml('<svg onload=alert(1)><circle r="1"/></svg>');
      const dom = parse(out);

      expect(dom.querySelector('svg')).toBeNull();
      expect(eventHandlerAttributes(dom)).toEqual([]);
      expect(out).not.toContain('alert(1)');
    });

    it('strips inline event handlers from otherwise allowed tags', () => {
      const out = sanitizeWordpressHtml(
        '<p onclick="alert(1)" onmouseover="alert(2)">x</p><a href="https://ok.example" onfocus="alert(3)">l</a>'
      );

      expect(eventHandlerAttributes(parse(out))).toEqual([]);
      expect(out).not.toMatch(/alert\(\d\)/);
    });

    it('resists mXSS via math/mglyph/style namespace confusion', () => {
      const out = sanitizeWordpressHtml(
        '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>'
      );
      const dom = parse(out);

      expect(dom.querySelector('script')).toBeNull();
      expect(eventHandlerAttributes(dom)).toEqual([]);
      expect(dom.querySelector('style')).toBeNull();
    });
  });

  describe('URL schemes', () => {
    it('strips javascript: hrefs (including case/whitespace/entity obfuscation)', () => {
      const payloads = [
        '<a href="javascript:alert(1)">x</a>',
        '<a href="JaVaScRiPt:alert(1)">x</a>',
        '<a href=" \tjavascript:alert(1)">x</a>',
        '<a href="&#106;avascript:alert(1)">x</a>',
        '<a href="java\nscript:alert(1)">x</a>',
      ];

      for (const payload of payloads) {
        const out = sanitizeWordpressHtml(payload);
        expect(executableUrls(parse(out)))
          .withContext(`payload: ${payload} → ${out}`)
          .toEqual([]);
        expect(out).withContext(payload).not.toMatch(/javascript:/i);
      }
    });

    it('strips data: URIs from links and iframes', () => {
      const out = sanitizeWordpressHtml(
        '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>' +
          '<iframe src="data:text/html,<script>alert(1)</script>"></iframe>'
      );
      const dom = parse(out);

      expect(dom.querySelector('a')?.hasAttribute('href')).toBe(false);
      expect(dom.querySelector('iframe')?.hasAttribute('src') ?? false).toBe(false);
      expect(out).not.toContain('data:text/html');
    });

    it('keeps https links and images untouched', () => {
      const out = sanitizeWordpressHtml(
        '<p><a href="https://citypenhadigital.com.br/x">link</a><img src="https://cdn.example/a.jpg" alt="foto"></p>'
      );
      const dom = parse(out);

      expect(dom.querySelector('a')?.getAttribute('href')).toBe('https://citypenhadigital.com.br/x');
      expect(dom.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example/a.jpg');
      expect(dom.querySelector('img')?.getAttribute('alt')).toBe('foto');
    });

    it('strips protocol-relative //evil.example hrefs (audit R8)', () => {
      const out = sanitizeWordpressHtml('<a href="//evil.example/phish">click</a>');
      const href = parse(out).querySelector('a')?.getAttribute('href') ?? null;

      expect(href).withContext(`sanitized output: ${out}`).not.toMatch(/^\/\//);
    });

    it('forces rel="noopener" on target=_blank links (audit R8)', () => {
      const out = sanitizeWordpressHtml(
        '<a href="https://external.example" target="_blank">ext</a>'
      );
      const rel = parse(out).querySelector('a')?.getAttribute('rel') ?? '';

      expect(rel.split(/\s+/)).withContext(`sanitized output: ${out}`).toContain('noopener');
    });
  });

  describe('forbidden tags', () => {
    it('removes <style> blocks together with their CSS', () => {
      const out = sanitizeWordpressHtml(
        '<style>body{background:url(javascript:alert(1))}</style><p>texto</p>'
      );

      expect(parse(out).querySelector('style')).toBeNull();
      expect(out).not.toContain('background:url');
      expect(parse(out).querySelector('p')?.textContent).toBe('texto');
    });

    it('removes form controls, object and embed', () => {
      const out = sanitizeWordpressHtml(
        '<form action="https://evil.example"><input name="pw"><button>go</button><textarea></textarea><select></select></form>' +
          '<object data="https://evil.example/x.swf"></object><embed src="https://evil.example/x.swf">'
      );
      const dom = parse(out);

      for (const tag of ['form', 'input', 'button', 'textarea', 'select', 'object', 'embed']) {
        expect(dom.querySelector(tag)).withContext(`<${tag}> must be removed`).toBeNull();
      }
    });
  });

  describe('iframes', () => {
    it('preserves a legitimate YouTube embed with its allowed attributes', () => {
      const out = sanitizeWordpressHtml(
        '<iframe src="https://www.youtube.com/embed/abc123" allowfullscreen frameborder="0" loading="lazy"></iframe>'
      );
      const iframe = parse(out).querySelector('iframe');

      expect(iframe?.getAttribute('src')).toBe('https://www.youtube.com/embed/abc123');
      expect(iframe?.hasAttribute('allowfullscreen')).toBe(true);
      expect(iframe?.getAttribute('loading')).toBe('lazy');
    });

    it('does not keep an iframe whose host is a YouTube look-alike (youtube.com.evil)', () => {
      const out = sanitizeWordpressHtml(
        '<iframe src="https://youtube.com.evil.example/embed/abc"></iframe>'
      );
      const src = parse(out).querySelector('iframe')?.getAttribute('src') ?? '';

      expect(src).withContext(`sanitized output: ${out}`).not.toContain('evil.example');
    });

    it('drops srcdoc on iframes', () => {
      const out = sanitizeWordpressHtml(
        '<iframe srcdoc="<script>alert(1)</script>" src="https://www.youtube.com/embed/x"></iframe>'
      );

      expect(parse(out).querySelector('iframe')?.hasAttribute('srcdoc') ?? false).toBe(false);
    });
  });

  describe('benign WordPress markup is preserved', () => {
    it('keeps paragraphs, headings, lists, emphasis and entities', () => {
      const html =
        '<h2>Título</h2><p>Olá <strong>mundo</strong> &amp; <em>região</em> &lt;3</p><ul><li>um</li><li>dois</li></ul>';
      const dom = parse(sanitizeWordpressHtml(html));

      expect(dom.querySelector('h2')?.textContent).toBe('Título');
      expect(dom.querySelector('p')?.textContent).toBe('Olá mundo & região <3');
      expect(dom.querySelectorAll('li').length).toBe(2);
      expect(dom.querySelector('strong')?.textContent).toBe('mundo');
    });

    it('keeps figure/figcaption/picture/source and responsive image attributes', () => {
      const out = sanitizeWordpressHtml(
        '<figure><picture><source srcset="https://cdn.example/a.webp 1x" type="image/webp">' +
          '<img src="https://cdn.example/a.jpg" srcset="https://cdn.example/a2.jpg 2x" sizes="100vw" loading="lazy" decoding="async" alt="a"></picture>' +
          '<figcaption>legenda</figcaption></figure>'
      );
      const dom = parse(out);

      expect(dom.querySelector('figure picture source')?.getAttribute('srcset')).toContain('a.webp');
      expect(dom.querySelector('img')?.getAttribute('sizes')).toBe('100vw');
      expect(dom.querySelector('img')?.getAttribute('loading')).toBe('lazy');
      expect(dom.querySelector('figcaption')?.textContent).toBe('legenda');
    });

    it('keeps video with controls and a safe source', () => {
      const out = sanitizeWordpressHtml(
        '<video controls poster="https://cdn.example/p.jpg"><source src="https://cdn.example/v.mp4" type="video/mp4"></video>'
      );
      const dom = parse(out);

      expect(dom.querySelector('video')?.hasAttribute('controls')).toBe(true);
      expect(dom.querySelector('video source')?.getAttribute('src')).toBe('https://cdn.example/v.mp4');
    });

    it('keeps data-* attributes (ALLOW_DATA_ATTR) but never as an execution vector', () => {
      const out = sanitizeWordpressHtml('<div data-block="gallery" data-onclick="alert(1)">x</div>');
      const div = parse(out).querySelector('div');

      expect(div?.getAttribute('data-block')).toBe('gallery');
      expect(eventHandlerAttributes(parse(out))).toEqual([]);
    });

    it('keeps already-escaped markup as inert text, not as elements', () => {
      const out = sanitizeWordpressHtml('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
      const dom = parse(out);

      expect(dom.querySelector('script')).toBeNull();
      expect(dom.querySelector('p')?.textContent).toBe('<script>alert(1)</script>');
    });
  });
});
