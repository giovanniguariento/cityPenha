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

    // Copy varies: plain "Você ganhou +N XP!" or streak "+N XP · N dia(s)".
    const xpToast = page.getByTestId('read-reward-toast');
    await expect(xpToast).toBeVisible({ timeout: 15_000 });
    await expect(xpToast).toContainText(/\+\d+\s*XP/);

    // Second visit: viewed is hydrated from the API, so the client skips POST /user/read.
    // If a POST still fires (cache miss), it must be idempotent with zero granted XP.
    await page.goto('/home');
    await page.goto(articlePath());
    await expect(page.locator('[data-tour="article-content"]')).toBeVisible();
    await waitForAuthenticatedArticle(page);

    const secondRead = page
      .waitForResponse(
        (r) =>
          r.url().includes('/user/read/101') &&
          r.request().method() === 'POST' &&
          r.ok(),
        { timeout: 3_000 }
      )
      .catch(() => null);

    await scrollArticleToEnd(page);
    const secondRes = await secondRead;
    if (secondRes) {
      const secondBody = await secondRes.json();
      const secondData = secondBody?.data ?? secondBody;
      expect(secondData.alreadyRead).toBe(true);
      expect(
        (secondData.rewards || []).filter(
          (r: { reason?: string; xpDelta?: number }) =>
            r.reason === 'granted' && (r.xpDelta ?? 0) > 0
        )
      ).toEqual([]);
    }

    // Let Angular settle (two frames) instead of sleeping, then assert no XP toast.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    await expect(page.getByTestId('read-reward-toast')).toHaveCount(0);
  });
});
