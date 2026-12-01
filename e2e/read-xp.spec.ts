import { test, expect } from '@playwright/test';
import { loginWithEmail } from './helpers/auth';
import { resetE2eData } from './helpers/reset';
import { articlePath } from './helpers/users';
import {
  readPostResponse,
  scrollArticleToEnd,
  waitForAuthenticatedArticle,
} from './helpers/article-read';

test.beforeAll(() => {
  resetE2eData();
});

test.describe('read article → XP', () => {
  test('grants read XP toast once', async ({ page }) => {
    const missionSeed = page
      .waitForResponse(
        (res) =>
          res.url().includes('/mission') &&
          res.request().method() === 'GET' &&
          res.ok(),
        { timeout: 15_000 }
      )
      .catch(() => undefined);
    await loginWithEmail(page, 'user');
    await missionSeed;

    await page.goto(articlePath());
    await expect(page.locator('[data-tour="article-content"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('heading', { name: 'Post E2E 101' })).toBeVisible();
    await waitForAuthenticatedArticle(page);

    const res = await readPostResponse(page, () => scrollArticleToEnd(page));
    const body = await res.json();
    const data = body?.data ?? body;
    expect(data.alreadyRead).toBeFalsy();
    expect(
      (data.rewards || []).some(
        (r: { source?: string; reason?: string; xpDelta?: number }) =>
          r.reason === 'granted' &&
          typeof r.source === 'string' &&
          r.source.startsWith('READ_XP') &&
          (r.xpDelta ?? 0) > 0
      )
    ).toBeTruthy();

    await expect(page.getByText(/Você ganhou \d+ pontos!/)).toBeVisible({
      timeout: 15_000,
    });

    // Second visit: the server must report the read as idempotent (no XP), and the UI must stay quiet.
    await page.goto('/home');
    await page.goto(articlePath());
    await expect(page.locator('[data-tour="article-content"]')).toBeVisible();
    await waitForAuthenticatedArticle(page);

    const secondRes = await readPostResponse(page, () => scrollArticleToEnd(page));
    expect(secondRes.status()).toBe(200);
    const secondBody = await secondRes.json();
    const secondData = secondBody?.data ?? secondBody;
    expect(secondData.alreadyRead).toBe(true);
    expect(
      (secondData.rewards || []).filter(
        (r: { reason?: string; xpDelta?: number }) =>
          r.reason === 'granted' && (r.xpDelta ?? 0) > 0
      )
    ).toEqual([]);

    // Let Angular process the response (two frames) instead of sleeping, then assert no XP toast.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    await expect(page.getByText(/Você ganhou \d+ pontos!/)).toHaveCount(0);
  });
});
