import { test, expect } from '@playwright/test';
import { loginWithEmail } from './helpers/auth';

test.describe('route guards', () => {
  test('anonymous favorites redirects to login', async ({ page }) => {
    await page.goto('/favorites');
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
  });

  test('common user blocked from admin and create hub', async ({ page }) => {
    await loginWithEmail(page, 'user');

    // The guard probes GET /admin/metrics; pin the denial to 403 so a 5xx cannot pass as "blocked".
    const metricsProbe = page.waitForResponse(
      (res) => /\/admin\/metrics(\?|$)/.test(res.url()) && res.request().method() === 'GET',
      { timeout: 20_000 }
    );
    await page.goto('/admin');
    const metricsRes = await metricsProbe;
    expect(metricsRes.status()).toBe(403);
    await expect(page).toHaveURL(/\/home/, { timeout: 20_000 });
    await expect(page.locator('nav.admin-nav')).toHaveCount(0);

    await page.goto('/criar-postagem');
    await expect(page).toHaveURL(/\/home/, { timeout: 20_000 });
  });

  test('admin user reaches admin shell', async ({ page }) => {
    await loginWithEmail(page, 'admin');
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin/, { timeout: 20_000 });
    await expect(page.locator('nav.admin-nav')).toBeVisible();
  });
});
