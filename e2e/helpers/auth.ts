import { type Page, expect } from '@playwright/test';
import { E2E_USERS } from './users';

export async function loginWithEmail(
  page: Page,
  persona: keyof typeof E2E_USERS = 'user'
): Promise<void> {
  const creds = E2E_USERS[persona];
  await page.goto('/login/email');
  await page.locator('input[formcontrolname="email"]').fill(creds.email);
  await page.locator('input[formcontrolname="password"]').fill(creds.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/home/, { timeout: 30_000 });
}

export async function expectHomeFeed(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'CityPenha Digital' })).toBeAttached();
  await expect(page.locator('app-card-noticia').first()).toBeVisible({ timeout: 20_000 });
}
