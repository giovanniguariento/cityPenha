import {
  isEmptyPostHtml,
  plainTextFromPostHtml,
  sanitizePostArticleHtml,
  sanitizePostDescriptionHtml,
} from './sanitize-post-description-html';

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
  root.querySelectorAll('[href],[src],[poster]').forEach((el) => {
    for (const name of ['href', 'src', 'poster']) {
      const value = el.getAttribute(name);
      if (value !== null && /^(javascript|vbscript):/i.test(value.replace(/[\u0000-\u0020]/g, ''))) {
        found.push(`${el.tagName.toLowerCase()}[${name}]=${value}`);
      }
    }
  });
  return found;
}

describe('sanitizePostDescriptionHtml', () => {
  it('returns an empty string for empty/falsy input', () => {
    expect(sanitizePostDescriptionHtml('')).toBe('');
    expect(sanitizePostDescriptionHtml(undefined as unknown as string)).toBe('');
    expect(sanitizePostDescriptionHtml(null as unknown as string)).toBe('');
  });

  describe('XSS payload corpus', () => {
    it('removes <script> and its payload text', () => {
      const out = sanitizePostDescriptionHtml('<p>ok</p><script>alert(1)</script>');

      expect(parse(out).querySelector('script')).toBeNull();
      expect(out).not.toContain('alert(1)');
      expect(parse(out).querySelector('p')?.textContent).toBe('ok');
    });

    it('removes <img src=x onerror=alert(1)> entirely (img is not allowed)', () => {
      const out = sanitizePostDescriptionHtml('<img src=x onerror=alert(1)>');

      expect(parse(out).querySelector('img')).toBeNull();
      expect(out).not.toContain('onerror');
      expect(out).not.toContain('alert(1)');
    });

    it('removes <svg onload=alert(1)>', () => {
      const out = sanitizePostDescriptionHtml('<svg onload=alert(1)><circle r="1"/></svg>');

      expect(parse(out).querySelector('svg')).toBeNull();
      expect(eventHandlerAttributes(parse(out))).toEqual([]);
      expect(out).not.toContain('alert(1)');
    });

    it('strips javascript: hrefs (case/whitespace/entity obfuscation) but keeps the link text', () => {
      const payloads = [
        '<a href="javascript:alert(1)">x</a>',
        '<a href="JaVaScRiPt:alert(1)">x</a>',
        '<a href=" \tjavascript:alert(1)">x</a>',
        '<a href="&#106;avascript:alert(1)">x</a>',
        '<a href="java\nscript:alert(1)">x</a>',
      ];

      for (const payload of payloads) {
        const out = sanitizePostDescriptionHtml(payload);
        expect(executableUrls(parse(out))).withContext(`${payload} → ${out}`).toEqual([]);
        expect(out).withContext(payload).not.toMatch(/javascript:/i);
        expect(parse(out).textContent).withContext(payload).toBe('x');
      }
    });

    it('strips data: hrefs', () => {
      const out = sanitizePostDescriptionHtml(
        '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>'
      );

      expect(parse(out).querySelector('a')?.hasAttribute('href')).toBe(false);
      expect(out).not.toContain('data:');
    });

    it('removes iframes (not allowed in a description), including YouTube look-alikes', () => {
      const out = sanitizePostDescriptionHtml(
        '<iframe src="https://youtube.com.evil.example/embed/x"></iframe>' +
          '<iframe src="https://www.youtube.com/embed/x"></iframe>'
      );

      expect(parse(out).querySelector('iframe')).toBeNull();
      expect(out).not.toContain('evil.example');
    });

    it('removes <style> together with its CSS contents', () => {
      const out = sanitizePostDescriptionHtml('<style>p{background:url(//evil.example/x)}</style><p>texto</p>');

      expect(parse(out).querySelector('style')).toBeNull();
      expect(out).not.toContain('evil.example');
      expect(parse(out).querySelector('p')?.textContent).toBe('texto');
    });

    it('strips event handlers, style and data-* attributes from allowed tags', () => {
      const out = sanitizePostDescriptionHtml(
        '<p onclick="alert(1)" style="position:fixed" data-x="1">x</p><a href="https://ok.example" onmouseover="alert(2)">l</a>'
      );

      expect(eventHandlerAttributes(parse(out))).toEqual([]);
      expect(parse(out).querySelector('p')?.hasAttribute('style')).toBe(false);
      expect(parse(out).querySelector('p')?.hasAttribute('data-x')).toBe(false);
    });

    it('resists mXSS via math/mglyph/style namespace confusion', () => {
      const out = sanitizePostDescriptionHtml(
        '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>'
      );
      const dom = parse(out);

      expect(dom.querySelector('img')).toBeNull();
      expect(dom.querySelector('style')).toBeNull();
      expect(eventHandlerAttributes(dom)).toEqual([]);
    });

    it('strips protocol-relative //evil.example hrefs (audit R8)', () => {
      const out = sanitizePostDescriptionHtml('<a href="//evil.example/phish">click</a>');
      const href = parse(out).querySelector('a')?.getAttribute('href') ?? null;

      expect(href).withContext(`sanitized output: ${out}`).not.toMatch(/^\/\//);
    });

    it('forces rel="noopener" on target=_blank links (audit R8)', () => {
      const out = sanitizePostDescriptionHtml(
        '<a href="https://external.example" target="_blank">ext</a>'
      );
      const rel = parse(out).querySelector('a')?.getAttribute('rel') ?? '';

      expect(rel.split(/\s+/)).withContext(`sanitized output: ${out}`).toContain('noopener');
    });
  });

  describe('benign markup is preserved', () => {
    it('keeps paragraphs, line breaks, emphasis and lists', () => {
      const out = sanitizePostDescriptionHtml(
        '<p>Olá <strong>mundo</strong><br><em>região</em> <u>u</u> <b>b</b> <i>i</i></p><ul><li>um</li></ul><ol><li>dois</li></ol>'
      );
      const dom = parse(out);

      expect(dom.querySelector('p strong')?.textContent).toBe('mundo');
      expect(dom.querySelector('p br')).not.toBeNull();
      expect(dom.querySelector('ul li')?.textContent).toBe('um');
      expect(dom.querySelector('ol li')?.textContent).toBe('dois');
    });

    it('keeps safe https/mailto links with href, rel and target', () => {
      const out = sanitizePostDescriptionHtml(
        '<a href="https://citypenhadigital.com.br/x" rel="noopener noreferrer" target="_blank">site</a>' +
          '<a href="mailto:contato@citypenha.com">mail</a>'
      );
      const links = parse(out).querySelectorAll('a');

      expect(links[0].getAttribute('href')).toBe('https://citypenhadigital.com.br/x');
      expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
      expect(links[0].getAttribute('target')).toBe('_blank');
      expect(links[1].getAttribute('href')).toBe('mailto:contato@citypenha.com');
    });

    it('unwraps disallowed-but-harmless tags while keeping their text', () => {
      const out = sanitizePostDescriptionHtml('<div><span>texto</span> <h2>título</h2></div>');

      expect(parse(out).textContent).toBe('texto título');
      expect(parse(out).querySelector('div,span,h2')).toBeNull();
    });

    it('keeps escaped markup as inert text', () => {
      const out = sanitizePostDescriptionHtml('<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; fim</p>');

      expect(parse(out).querySelector('script')).toBeNull();
      expect(parse(out).querySelector('p')?.textContent).toBe('<script>alert(1)</script> & fim');
    });
  });
});

describe('sanitizePostArticleHtml', () => {
  it('returns an empty string for empty/falsy input', () => {
    expect(sanitizePostArticleHtml('')).toBe('');
    expect(sanitizePostArticleHtml(undefined as unknown as string)).toBe('');
  });

  describe('XSS payload corpus', () => {
    it('removes <script> and its payload text', () => {
      const out = sanitizePostArticleHtml('<p>ok</p><script>alert(1)</script>');

      expect(parse(out).querySelector('script')).toBeNull();
      expect(out).not.toContain('alert(1)');
    });

    it('strips onerror from <img src=x onerror=alert(1)> but keeps the image', () => {
      const out = sanitizePostArticleHtml('<img src=x onerror=alert(1)>');
      const img = parse(out).querySelector('img');

      expect(img).not.toBeNull();
      expect(img?.hasAttribute('onerror')).toBe(false);
      expect(out).not.toContain('alert(1)');
    });

    it('removes <svg onload=alert(1)>', () => {
      const out = sanitizePostArticleHtml('<svg onload=alert(1)><circle r="1"/></svg>');

      expect(parse(out).querySelector('svg')).toBeNull();
      expect(eventHandlerAttributes(parse(out))).toEqual([]);
    });

    it('strips javascript: from href/src/poster', () => {
      const out = sanitizePostArticleHtml(
        '<a href="javascript:alert(1)">a</a><img src="javascript:alert(2)"><video poster="javascript:alert(3)" src="javascript:alert(4)"></video>'
      );

      expect(executableUrls(parse(out))).withContext(out).toEqual([]);
      expect(out).not.toMatch(/javascript:/i);
    });

    it('strips data:text/html from links and iframes', () => {
      const out = sanitizePostArticleHtml(
        '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>' +
          '<iframe src="data:text/html,<script>alert(1)</script>"></iframe>'
      );

      expect(parse(out).querySelector('iframe')).toBeNull();
      expect(out).not.toContain('data:text/html');
    });

    it('removes <style> together with its CSS contents', () => {
      const out = sanitizePostArticleHtml('<style>body{display:none}</style><p>texto</p>');

      expect(parse(out).querySelector('style')).toBeNull();
      expect(out).not.toContain('display:none');
    });

    it('strips event handlers from allowed tags and from video/iframe', () => {
      const out = sanitizePostArticleHtml(
        '<video controls onloadstart="alert(1)" src="https://cdn.example/v.mp4"></video>' +
          '<iframe src="https://www.youtube.com/embed/abc" onload="alert(2)"></iframe>'
      );

      expect(eventHandlerAttributes(parse(out))).toEqual([]);
    });

    it('strips protocol-relative //evil.example hrefs (audit R8)', () => {
      const out = sanitizePostArticleHtml('<a href="//evil.example/phish">click</a>');
      const href = parse(out).querySelector('a')?.getAttribute('href') ?? null;

      expect(href).withContext(`sanitized output: ${out}`).not.toMatch(/^\/\//);
    });

    it('forces rel="noopener" on target=_blank links in articles (audit R8)', () => {
      const out = sanitizePostArticleHtml('<a href="https://external.example" target="_blank">ext</a>');
      const rel = parse(out).querySelector('a')?.getAttribute('rel') ?? '';

      expect(rel.split(/\s+/)).withContext(`sanitized output: ${out}`).toContain('noopener');
    });
  });

  describe('iframe host allowlist (YouTube/Vimeo, https only)', () => {
    const allowed = [
      'https://www.youtube.com/embed/abc123',
      'https://youtube.com/embed/abc123',
      'https://www.youtube-nocookie.com/embed/abc123',
      'https://player.vimeo.com/video/123',
    ];

    allowed.forEach((src) => {
      it(`keeps ${src}`, () => {
        const out = sanitizePostArticleHtml(`<iframe src="${src}" allowfullscreen></iframe>`);

        expect(parse(out).querySelector('iframe')?.getAttribute('src')).toBe(src);
      });
    });

    const blocked = [
      'https://youtube.com.evil.example/embed/abc',
      'https://www.youtube.com.evil.example/embed/abc',
      'https://evil.example/www.youtube.com/embed/abc',
      'https://evil.example/?u=https://www.youtube.com/embed/abc',
      'http://www.youtube.com/embed/abc',
      'https://notyoutube.com/embed/abc',
      '//www.youtube.com/embed/abc',
      'https://www.youtube.com@evil.example/embed/abc',
    ];

    blocked.forEach((src) => {
      it(`removes iframe with src ${src}`, () => {
        const out = sanitizePostArticleHtml(`<p>antes</p><iframe src="${src}"></iframe><p>depois</p>`);

        expect(parse(out).querySelector('iframe')).withContext(out).toBeNull();
        expect(parse(out).querySelectorAll('p').length).toBe(2);
      });
    });

    it('removes iframes without any src', () => {
      expect(parse(sanitizePostArticleHtml('<iframe></iframe>')).querySelector('iframe')).toBeNull();
    });

    it('only removes the offending iframe when a safe one sits next to it', () => {
      const out = sanitizePostArticleHtml(
        '<iframe src="https://youtube.com.evil.example/x"></iframe><iframe src="https://player.vimeo.com/video/1"></iframe>'
      );
      const iframes = parse(out).querySelectorAll('iframe');

      expect(iframes.length).toBe(1);
      expect(iframes[0].getAttribute('src')).toBe('https://player.vimeo.com/video/1');
    });
  });

  describe('benign article markup is preserved', () => {
    it('keeps headings, blockquote, hr, lists, figure and safe images', () => {
      const out = sanitizePostArticleHtml(
        '<h2>T</h2><h3>S</h3><blockquote><p>cit</p></blockquote><hr>' +
          '<figure><img src="https://cdn.example/a.jpg" alt="foto" loading="lazy" width="10" height="5"></figure>' +
          '<ul><li>a</li></ul>'
      );
      const dom = parse(out);

      expect(dom.querySelector('h2')?.textContent).toBe('T');
      expect(dom.querySelector('h3')?.textContent).toBe('S');
      expect(dom.querySelector('blockquote p')?.textContent).toBe('cit');
      expect(dom.querySelector('hr')).not.toBeNull();
      expect(dom.querySelector('figure img')?.getAttribute('src')).toBe('https://cdn.example/a.jpg');
      expect(dom.querySelector('figure img')?.getAttribute('alt')).toBe('foto');
      expect(dom.querySelector('ul li')?.textContent).toBe('a');
    });

    it('keeps video with controls and https src', () => {
      const out = sanitizePostArticleHtml(
        '<video controls preload="metadata" poster="https://cdn.example/p.jpg" src="https://cdn.example/v.mp4"></video>'
      );
      const video = parse(out).querySelector('video');

      expect(video?.hasAttribute('controls')).toBe(true);
      expect(video?.getAttribute('src')).toBe('https://cdn.example/v.mp4');
      expect(video?.getAttribute('poster')).toBe('https://cdn.example/p.jpg');
    });

    it('drops tags outside the allowlist (h1, span, table, form) but keeps their text', () => {
      const out = sanitizePostArticleHtml('<h1>H</h1><span>s</span><table><tr><td>c</td></tr></table><form><input></form>');

      expect(parse(out).querySelector('h1,span,table,form,input')).toBeNull();
      expect(parse(out).textContent).toContain('H');
    });
  });
});

describe('post HTML helpers', () => {
  it('isEmptyPostHtml: blank / tag-only / whitespace-only is empty', () => {
    expect(isEmptyPostHtml('')).toBe(true);
    expect(isEmptyPostHtml('   ')).toBe(true);
    expect(isEmptyPostHtml('<p><br></p>')).toBe(true);
  });

  it('isEmptyPostHtml: text or media makes the post non-empty', () => {
    expect(isEmptyPostHtml('<p>oi</p>')).toBe(false);
    expect(isEmptyPostHtml('<img src="https://cdn.example/a.jpg">')).toBe(false);
    expect(isEmptyPostHtml('<video src="https://cdn.example/v.mp4"></video>')).toBe(false);
    expect(isEmptyPostHtml('<iframe src="https://www.youtube.com/embed/x"></iframe>')).toBe(false);
  });

  it('plainTextFromPostHtml strips tags and collapses whitespace', () => {
    expect(plainTextFromPostHtml('<p>Olá   <strong>mundo</strong></p>\n<p>fim</p>')).toBe('Olá mundo fim');
    expect(plainTextFromPostHtml('')).toBe('');
  });
});
