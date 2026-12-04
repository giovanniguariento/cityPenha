import { test, expect } from '@playwright/test';
import { articlePath, E2E_POST } from './helpers/users';

test.describe('SSR public smoke', () => {
  test('home returns SSR content', async ({ request }) => {
    const res = await request.get('/home');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toMatch(/CityPenha|citypenha/i);
    expect(html).toMatch(/property=["']og:site_name["']/i);
    // Static tokens above also exist in index.html (CSR fallback); the seeded feed post only
    // appears in the raw HTML if the home page was really rendered on the server.
    expect(html).toContain(E2E_POST.title);
  });

  test('article returns SSR content with title, OG meta, and body', async ({ request }) => {
    const res = await request.get(articlePath());
    expect(res.status()).toBe(200);
    const html = await res.text();

    expect(html).toContain(E2E_POST.title);
    expect(html).toMatch(new RegExp(`property=["']og:title["'][^>]*content=["'][^"']*${escapeRegExp(E2E_POST.title)}`, 'i'));
    expect(html).toMatch(/property=["']og:type["'][^>]*content=["']article["']/i);
    expect(html).toMatch(/property=["']og:description["']/i);
    // Article body from WP stub (not just title length smoke).
    expect(html).toContain('Parágrafo E2E 1.');
    expect(html).toMatch(/application\/ld\+json/i);
  });

  test('legal page returns SSR content', async ({ request }) => {
    const res = await request.get('/politica-de-privacidade');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html.length).toBeGreaterThan(200);
    expect(html).toMatch(/privacidade|privacy|CityPenha/i);
  });

  test('como-funciona, experiencias and qr deep links return HTTP 200', async ({ request }) => {
    for (const path of ['/como-funciona', '/experiencias', '/qr/e2e-preview-code']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const html = await res.text();
      expect(html.length, path).toBeGreaterThan(100);
    }
  });
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
