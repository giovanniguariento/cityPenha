import QRCode from 'qrcode';

/** Native size of `assets/marketing/citypenha-qr-promo-flyer.jpg`. */
export const QR_PROMO_FLYER_SIZE = { width: 864, height: 1152 } as const;

/**
 * White QR slot on the promo flyer (native JPG pixels).
 * Measured from the design asset — keep in sync if the JPG changes.
 */
export const QR_PROMO_FLYER_SLOT = { x: 154, y: 150, width: 557, height: 557 } as const;

/** Inset inside the white slot so the QR keeps quiet zone and clears the gray stroke. */
export const QR_PROMO_FLYER_SLOT_INSET = 20;

export const QR_PROMO_FLYER_ASSET = 'assets/marketing/citypenha-qr-promo-flyer.jpg';

export interface QrPromoFlyerResult {
  dataUrl: string;
  width: number;
  height: number;
  /** Dest rect used to draw the QR (after inset). */
  qrRect: { x: number; y: number; width: number; height: number };
}

function loadFlyerImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load QR promo flyer'));
    img.src = src;
  });
}

export interface QrPromoFlyerSlot {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Destination rect for the QR inside the flyer slot (square, centered with inset). */
export function qrPromoFlyerQrRect(
  slot: QrPromoFlyerSlot = QR_PROMO_FLYER_SLOT,
  inset: number = QR_PROMO_FLYER_SLOT_INSET
): QrPromoFlyerSlot {
  const pad = Math.max(0, Math.min(inset, Math.floor(Math.min(slot.width, slot.height) / 2) - 1));
  const size = Math.min(slot.width, slot.height) - pad * 2;
  return {
    x: slot.x + pad,
    y: slot.y + pad,
    width: size,
    height: size,
  };
}

/**
 * Composites a QR deeplink onto the CityPenha promo flyer white slot.
 */
export async function composeQrPromoFlyer(
  deeplinkUrl: string,
  options?: { flyerSrc?: string }
): Promise<QrPromoFlyerResult> {
  const flyerSrc = options?.flyerSrc ?? QR_PROMO_FLYER_ASSET;
  const qrRect = qrPromoFlyerQrRect();

  const [flyer, qrCanvas] = await Promise.all([
    loadFlyerImage(flyerSrc),
    QRCode.toCanvas(deeplinkUrl, {
      width: qrRect.width,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    }),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = QR_PROMO_FLYER_SIZE.width;
  canvas.height = QR_PROMO_FLYER_SIZE.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D unavailable');
  }

  ctx.drawImage(flyer, 0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrRect.x, qrRect.y, qrRect.width, qrRect.height);
  ctx.drawImage(qrCanvas, qrRect.x, qrRect.y, qrRect.width, qrRect.height);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    qrRect,
  };
}
