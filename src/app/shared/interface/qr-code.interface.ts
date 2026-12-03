/** Status calculado de um QR (admin e criador). */
export type CreatorQrCodeStatus = 'active' | 'expired' | 'revoked' | 'event_unavailable';

export interface CreatorQrCodeExperience {
  id: string;
  slug: string;
  title: string;
  status: string;
}

/** GET/POST/PATCH/DELETE /qr-codes e /qr-codes/mine*. */
export interface CreatorQrCode {
  id: string;
  code: string;
  label: string;
  xpReward: number;
  coinReward: number;
  expiresAt: string;
  revokedAt: string | null;
  status: CreatorQrCodeStatus;
  scanCount: number;
  experience: CreatorQrCodeExperience | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatorQrCodeCreate {
  experienceId: string;
  label: string;
  xpReward: number;
  coinReward?: number;
  expiresAt: string;
}

export type CreatorQrCodePatch = Partial<{
  label: string;
  xpReward: number;
  coinReward: number;
  expiresAt: string;
}>;

/** Resposta de GET /qr-codes/:code/preview. */
export interface QrCodePreviewExperience {
  title: string;
  slug: string;
  venue: string;
  coverImageUrl: string;
}

export interface QrCodePreview {
  code: string;
  xpReward: number;
  coinReward: number;
  experience: QrCodePreviewExperience | null;
}

/** Resposta de POST /qr-codes/scan. */
export type QrScanStatus = 'granted' | 'already_scanned_today';

export interface QrScanExperience {
  id: string;
  slug: string;
  title: string;
  venue?: string;
}

export interface QrScanResult {
  status: QrScanStatus;
  xpGranted: number;
  coinsGranted: number;
  /** Brazil calendar day (`YYYY-MM-DD`, America/Sao_Paulo) for this grant. */
  scanDay?: string;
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
