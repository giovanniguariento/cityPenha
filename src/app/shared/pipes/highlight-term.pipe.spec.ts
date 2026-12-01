import { ɵunwrapSafeValue as unwrapSafeValue } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HighlightTermPipe } from './highlight-term.pipe';

describe('HighlightTermPipe', () => {
  let pipe: HighlightTermPipe;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    pipe = TestBed.runInInjectionContext(() => new HighlightTermPipe());
  });

  /** Raw HTML string the pipe hands to `[innerHTML]` (SafeHtml is unwrapped, not re-sanitised). */
  function render(text: string | null | undefined, term: string | null | undefined): string {
    return String(unwrapSafeValue(pipe.transform(text, term)));
  }

  /** Renders the pipe output the way `[innerHTML]` would, in an inert container. */
  function toDom(html: string): HTMLElement {
    const container = document.createElement('div');
    container.innerHTML = html;
    return container;
  }

  describe('highlighting', () => {
    it('wraps every case-insensitive match in <mark class="dsearch__mark">', () => {
      const out = render('Festa na praça, FESTA no bairro', 'festa');
      const marks = toDom(out).querySelectorAll('mark.dsearch__mark');

      expect(marks.length).toBe(2);
      expect(Array.from(marks).map((m) => m.textContent)).toEqual(['Festa', 'FESTA']);
    });

    it('matches regardless of accents in either text or term', () => {
      expect(toDom(render('Ação na Penha', 'acao')).querySelector('mark')?.textContent).toBe('Ação');
      expect(toDom(render('Acao na Penha', 'AÇÃO')).querySelector('mark')?.textContent).toBe('Acao');
    });

    it('does not highlight terms shorter than 2 characters or blank terms', () => {
      expect(render('abc', 'a')).toBe('abc');
      expect(render('abc', ' a ')).toBe('abc');
      expect(render('abc', '')).toBe('abc');
      expect(render('abc', null)).toBe('abc');
      expect(render('abc', undefined)).toBe('abc');
    });

    it('handles null/undefined text', () => {
      expect(render(null, 'ab')).toBe('');
      expect(render(undefined, 'ab')).toBe('');
    });

    it('treats regex metacharacters in the term literally', () => {
      expect(() => render('a.b (c) [d] *', '.*')).not.toThrow();
      const marks = toDom(render('a.b (c) a+b', 'a+b')).querySelectorAll('mark');

      expect(marks.length).toBe(1);
      expect(marks[0].textContent).toBe('a+b');
    });
  });

  describe('HTML escaping of raw input', () => {
    it('escapes <img src=x onerror=alert(1)> before highlighting (no element is created)', () => {
      const payload = '<img src=x onerror=alert(1)>';

      for (const term of [null, 'xx', 'onerror', 'alert', 'src']) {
        const out = render(payload, term);
        const dom = toDom(out);

        expect(dom.querySelector('img')).withContext(`term=${term} → ${out}`).toBeNull();
        expect(out).withContext(`term=${term}`).not.toContain('<img');
        expect(out).withContext(`term=${term}`).toContain('&lt;');
        expect(dom.textContent).withContext(`term=${term}`).toBe(payload);
      }
    });

    it('escapes <script> and keeps it inert when the term matches the tag name', () => {
      const payload = '<script>alert(1)</script>';
      const out = render(payload, 'script');
      const dom = toDom(out);

      expect(dom.querySelector('script')).toBeNull();
      expect(dom.textContent).toBe(payload);
      expect(dom.querySelectorAll('mark').length).toBe(2);
    });

    it('cannot break out of the mark wrapper with a crafted term', () => {
      const payload = '<img src=x onerror=alert(1)>';
      const out = render(`${payload} alert(1) here`, payload);

      expect(toDom(out).querySelector('img')).toBeNull();
      expect(out).not.toContain('<img');
      expect(toDom(out).textContent).toBe(`${payload} alert(1) here`);
    });

    it('escapes ampersands and angle brackets in plain text', () => {
      expect(render('a < b & c > d', null)).toBe('a &lt; b &amp; c &gt; d');
    });
  });

  describe('HTML entities are not corrupted by highlighting', () => {
    it('searching "lt" does not match inside the &lt; entity', () => {
      const input = 'a < b';
      const out = render(input, 'lt');

      expect(out).withContext(`output: ${out}`).not.toContain('&<mark');
      expect(out).withContext(`output: ${out}`).toContain('&lt;');
      expect(toDom(out).textContent).withContext(`rendered text from: ${out}`).toBe(input);
    });

    it('searching "amp" does not match inside the &amp; entity', () => {
      const input = 'Tom & Jerry';
      const out = render(input, 'amp');

      expect(out).withContext(`output: ${out}`).not.toContain('&<mark');
      expect(out).withContext(`output: ${out}`).toContain('&amp;');
      expect(toDom(out).textContent).withContext(`rendered text from: ${out}`).toBe(input);
    });

    it('searching "gt" does not match inside the &gt; entity', () => {
      const input = 'a > b';
      const out = render(input, 'gt');

      expect(out).withContext(`output: ${out}`).not.toContain('&<mark');
      expect(toDom(out).textContent).withContext(`rendered text from: ${out}`).toBe(input);
    });

    it('a term that overlaps an entity boundary ("&l") does not split it', () => {
      const input = 'x < y';
      const out = render(input, '&l');
      const dom = toDom(out);

      expect(out).withContext(`output: ${out}`).not.toMatch(/<mark[^>]*>&l<\/mark>t;/);
      expect(dom.textContent).withContext(`rendered text from: ${out}`).toBe(input);
    });

    it('still highlights real occurrences of "lt" in ordinary text next to an escaped ampersand', () => {
      const input = 'result & default';
      const dom = toDom(render(input, 'lt'));
      const marks = Array.from(dom.querySelectorAll('mark')).map((m) => m.textContent);

      expect(marks).toEqual(['lt', 'lt']);
      expect(dom.textContent).toBe(input);
    });
  });
});
