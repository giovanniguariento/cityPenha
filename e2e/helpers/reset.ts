import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { e2ePrepareEnv } from './e2e-env';

const BACK_DIR = process.env.E2E_BACK_DIR || resolve(__dirname, '../../../cityPenha-back');

export type ResetE2eOptions = {
  /** Ativa missão e2e_read_1_post (target=1) — usado pelo mission-toast.spec */
  seedReadOneMission?: boolean;
};

/** Re-seed DB + Auth Emulator users (isolates specs that mutate reads/likes). */
export function resetE2eData(opts: ResetE2eOptions = {}): void {
  execFileSync('npx', ['tsx', 'scripts/e2e-prepare.ts'], {
    cwd: BACK_DIR,
    stdio: 'inherit',
    env: e2ePrepareEnv({
      E2E_SEED_READ_ONE_MISSION: opts.seedReadOneMission ? '1' : '0',
    }),
  });
}
