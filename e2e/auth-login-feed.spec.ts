import { test, expect } from '@playwright/test';
import { expectHomeFeed, loginWithEmail } from './helpers/auth';

test.describe('login email → feed', () => {
  test('logs in with email and shows home feed', async ({ page }) => {
    await loginWithEmail(page, 'user');
    await expectHomeFeed(page);
    await expect(page.locator('swiper-container.mySwiper')).toBeVisible();
  });
});
