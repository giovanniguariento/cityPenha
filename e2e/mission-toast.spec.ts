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
  resetE2eData({ seedReadOneMission: true });
});

test.describe('mission completed toast', () => {
  test('read completing e2e_read_1_post shows mission toast after XP queue', async ({
    page,
  }) => {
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
    await waitForAuthenticatedArticle(page);

    const res = await readPostResponse(page, () => scrollArticleToEnd(page));
    const body = await res.json();
    const data = body?.data ?? body;
    expect(data.alreadyRead).toBeFalsy();
    expect(
      (data.missions || []).some(
        (m: { key?: string; completed?: boolean }) =>
          m.key === 'e2e_read_1_post' && m.completed === true
      )
    ).toBeTruthy();

    // Celebration queue shows XP first, then mission. Wait for mission toast.
    await expect(page.getByText('Missão concluída!')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText('E2E Ler 1 post')).toBeVisible();
    // After mission snack is up, the prior XP toast has already dismissed.
    await expect(page.getByTestId('read-reward-toast')).toHaveCount(0);
  });
});
