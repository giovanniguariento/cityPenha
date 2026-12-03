import { test, expect } from '@playwright/test';
import { loginWithEmail } from './helpers/auth';
import { resetE2eData } from './helpers/reset';
import { articlePath, E2E_POST } from './helpers/users';

test.beforeAll(() => {
  resetE2eData();
});

test.describe('like + save favorites', () => {
  test('likes and saves article into library', async ({ page }) => {
    await loginWithEmail(page, 'user');
    await page.goto(articlePath());
    await expect(page.getByRole('heading', { name: E2E_POST.title })).toBeVisible({
      timeout: 20_000,
    });

    await Promise.all([
      page.waitForResponse(
        (res) =>
          /\/user\/me\/folders\/[^/]+\/posts\/101/.test(res.url()) &&
          res.request().method() === 'POST' &&
          res.ok()
      ),
      page.getByRole('button', { name: 'Salvar' }).click(),
    ]);

    const like = page.getByRole('button', { name: 'Curtir esta notícia' });
    await like.scrollIntoViewIfNeeded();
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/post/101/like') &&
          res.request().method() === 'POST' &&
          res.ok()
      ),
      like.click(),
    ]);
    await expect(
      page.getByRole('button', { name: 'Remover curtida desta notícia' })
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Obrigado pelo feedback!')).toBeVisible();

    await page.goto('/favorites');
    await expect(page.getByRole('heading', { name: 'Biblioteca' })).toBeVisible({
      timeout: 15_000,
    });
    // Avoid getByText('Salvos'): nav + guest CTA + folder card all match substrings.
    const salvosCard = page.locator('.card', {
      has: page.locator('.card-title', { hasText: /^Salvos$/ }),
    });
    await expect(salvosCard).toBeVisible({ timeout: 15_000 });
    await salvosCard.click();
    await expect(page.getByText(E2E_POST.title)).toBeVisible({ timeout: 15_000 });
  });
});
