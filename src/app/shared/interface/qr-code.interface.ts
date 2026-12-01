/** Resposta de POST /qr-codes/scan. */
export type QrScanStatus = 'granted' | 'already_scanned_today';

export interface QrScanExperience {
  id: string;
  slug: string;
  title: string;
}

export interface QrScanResult {
  status: QrScanStatus;
  xpGranted: number;
  coinsGranted: number;
  experience: QrScanExperience;
  missions?: unknown[];
  badges?: unknown[];
  level?: unknown | null;
  user?: { id: string; xp: number; coins: number };
  completedMissionsCount?: number;
  rewards?: { source: string; reason: string; coinsDelta: number; xpDelta: number }[];
}

/** Resultado fechado pelo dialog do scanner. */
export type QrScannerDialogResult =
  | { kind: 'scanned'; raw: string }
  | { kind: 'cancelled' };
