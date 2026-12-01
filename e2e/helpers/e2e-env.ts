/**
 * DB + Auth defaults aligned with e2e/scripts/stack-env.sh.
 * Ensures e2e-prepare hits the same MariaDB the API stack uses
 * (citypenha_test:3308), not cityPenha-back/.env (often wordpress:3307).
 */
export function e2ePrepareEnv(
  extra: Record<string, string | undefined> = {}
): NodeJS.ProcessEnv {
  const host = process.env.DATABASE_HOST || '127.0.0.1';
  const port = process.env.DATABASE_PORT || '3308';
  const user = process.env.DATABASE_USER || 'citypenha';
  const password = process.env.DATABASE_PASSWORD || 'citypenha';
  const name = process.env.DATABASE_NAME || 'citypenha_test';
  const url =
    process.env.DATABASE_URL ||
    `mysql://${user}:${password}@${host}:${port}/${name}`;

  return {
    ...process.env,
    FIREBASE_AUTH_EMULATOR_HOST:
      process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099',
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || 'citypenha',
    DATABASE_HOST: host,
    DATABASE_PORT: port,
    DATABASE_USER: user,
    DATABASE_PASSWORD: password,
    DATABASE_NAME: name,
    DATABASE_URL: url,
    ...extra,
  };
}
