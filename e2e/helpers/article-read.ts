import type { Page, Response } from '@playwright/test';

/**
 * Ensure the article page has a restored session before scrolling to mark-as-read.
 * `userId` is written at login; a short pause covers Firebase Auth hydration after SSR.
 */
export async function waitForAuthenticatedArticle(page: Page): Promise<void> {
  await page.waitForFunction(() => !!localStorage.getItem('userId'), null, {
    timeout: 15_000,
  });
  await page.waitForTimeout(400);
}

export async function scrollArticleToEnd(page: Page): Promise<void> {
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const height = Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight
    );
    for (let y = 0; y <= height; y += Math.max(80, Math.floor(height / 12))) {
      window.scrollTo(0, y);
      window.dispatchEvent(new Event('scroll'));
      await delay(40);
    }
    window.scrollTo(0, height);
    window.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(500);
}

export async function readPostResponse(
  page: Page,
  scroll: () => Promise<void>
): Promise<Response> {
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes('/user/read/101') &&
        r.request().method() === 'POST' &&
        r.ok(),
      { timeout: 30_000 }
    ),
    scroll(),
  ]);
  return res;
}
