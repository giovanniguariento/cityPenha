import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { e2ePrepareEnv } from './helpers/e2e-env';

const BACK_DIR = process.env.E2E_BACK_DIR || resolve(__dirname, '../../cityPenha-back');

async function waitFor(url: string, label: string, timeoutMs = 90_000): Promise<void> {
  const start = Date.now();
  let lastErr = '';
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { method: 'GET' });
      // Auth emulator health is any response; WP stub and API should be OK-ish
      if (res.status < 500) {
        return;
      }
      lastErr = `${res.status}`;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}: ${lastErr}`);
}

export default async function globalSetup(): Promise<void> {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
  const wpBase =
    process.env.ENV_API_WORDPRESS || 'http://127.0.0.1:4010/wp-json/wp/v2';
  const apiBase = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

  await waitFor(`http://${authHost}/`, 'Firebase Auth Emulator');
  await waitFor(`${wpBase}/categories`, 'WordPress stub');
  await waitFor(`${apiBase}/home`, 'Backend API');

  execFileSync('npx', ['tsx', 'scripts/e2e-prepare.ts'], {
    cwd: BACK_DIR,
    stdio: 'inherit',
    env: e2ePrepareEnv({
      FIREBASE_AUTH_EMULATOR_HOST: authHost,
    }),
  });
}
