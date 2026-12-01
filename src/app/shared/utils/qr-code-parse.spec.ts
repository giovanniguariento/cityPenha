import { SITE_URL } from '../constants/site-url';
import { extractCityPenhaQrCode, isOnExperiencePage } from './qr-code-parse';

const CODE = 'abcdef1234567890';

describe('qr-code-parse', () => {
  describe('extractCityPenhaQrCode — accepted payloads', () => {
    it('extracts code from absolute CityPenha URL', () => {
      expect(extractCityPenhaQrCode('https://citypenhadigital.com.br/qr/abcdef1234567890')).toBe(CODE);
    });

    it('extracts code from a same-origin URL built from SITE_URL (trailing slash, query, hash)', () => {
      expect(extractCityPenhaQrCode(`${SITE_URL}/qr/${CODE}`)).toBe(CODE);
      expect(extractCityPenhaQrCode(`${SITE_URL}/qr/${CODE}/`)).toBe(CODE);
      expect(extractCityPenhaQrCode(`${SITE_URL}/qr/${CODE}?utm=x#frag`)).toBe(CODE);
    });

    it('extracts code from path-only payload', () => {
      expect(extractCityPenhaQrCode('/qr/abcdef1234567890')).toBe(CODE);
      expect(extractCityPenhaQrCode(`qr/${CODE}`)).toBe(CODE);
    });

    it('accepts bare codes (8–64 chars of [A-Za-z0-9_-]) and trims whitespace', () => {
      expect(extractCityPenhaQrCode('abcdef1234567890')).toBe(CODE);
      expect(extractCityPenhaQrCode(`  ${CODE}\n`)).toBe(CODE);
      expect(extractCityPenhaQrCode('A_b-C_d-')).toBe('A_b-C_d-');
      expect(extractCityPenhaQrCode('a'.repeat(64))).toBe('a'.repeat(64));
    });
  });

  describe('extractCityPenhaQrCode — rejected payloads', () => {
    it('returns null for empty, too short / too long, or malformed codes', () => {
      expect(extractCityPenhaQrCode('')).toBeNull();
      expect(extractCityPenhaQrCode('   ')).toBeNull();
      expect(extractCityPenhaQrCode(null as unknown as string)).toBeNull();
      expect(extractCityPenhaQrCode('short')).toBeNull();
      expect(extractCityPenhaQrCode('a'.repeat(65))).toBeNull();
      expect(extractCityPenhaQrCode('has space in it 123')).toBeNull();
      expect(extractCityPenhaQrCode(`/qr/${'a'.repeat(65)}`)).toBeNull();
    });

    it('returns null when the URL path is not /qr/<code>, even on a foreign host', () => {
      expect(extractCityPenhaQrCode('https://evil.example/not-qr')).toBeNull();
      expect(extractCityPenhaQrCode(`${SITE_URL}/experiencias/${CODE}`)).toBeNull();
      expect(extractCityPenhaQrCode(`${SITE_URL}/qr/${CODE}/extra`)).toBeNull();
    });

    it('rejects URLs on a foreign host even when the path is /qr/<code>', () => {
      const foreign = [
        `https://example.com/qr/${CODE}`,
        `https://evil.com/qr/${CODE}`,
        `http://evil.com/qr/${CODE}`,
        `https://${SITE_URL.replace(/^https?:\/\//, '')}.evil.com/qr/${CODE}`,
        `https://evil.com/${SITE_URL}/qr/${CODE}`,
        `//evil.com/qr/${CODE}`,
      ];

      for (const payload of foreign) {
        expect(extractCityPenhaQrCode(payload))
          .withContext(`foreign-host payload must be rejected: ${payload}`)
          .toBeNull();
      }
    });
  });

  describe('isOnExperiencePage', () => {
    it('detects experience page for redirect skip', () => {
      expect(isOnExperiencePage('/experiencias/festa-na-praca', 'festa-na-praca')).toBe(true);
      expect(isOnExperiencePage('/experiencias/festa-na-praca?x=1', 'festa-na-praca')).toBe(true);
      expect(isOnExperiencePage('/home', 'festa-na-praca')).toBe(false);
      expect(isOnExperiencePage('/experiencias/outra', 'festa-na-praca')).toBe(false);
    });
  });
});
