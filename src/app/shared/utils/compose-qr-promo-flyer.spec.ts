import {
  QR_PROMO_FLYER_SIZE,
  QR_PROMO_FLYER_SLOT,
  QR_PROMO_FLYER_SLOT_INSET,
  composeQrPromoFlyer,
  qrPromoFlyerQrRect,
} from './compose-qr-promo-flyer';

function solidFlyerDataUrl(color = '#ff0000'): string {
  const canvas = document.createElement('canvas');
  canvas.width = QR_PROMO_FLYER_SIZE.width;
  canvas.height = QR_PROMO_FLYER_SIZE.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

function samplePixel(
  dataUrl: string,
  x: number,
  y: number
): Promise<{ r: number; g: number; b: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('no 2d'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      resolve({ r, g, b });
    };
    img.onerror = () => reject(new Error('sample load failed'));
    img.src = dataUrl;
  });
}

describe('compose-qr-promo-flyer', () => {
  describe('qrPromoFlyerQrRect', () => {
    it('applies the default inset inside the measured white slot', () => {
      const rect = qrPromoFlyerQrRect();
      expect(rect).toEqual({
        x: QR_PROMO_FLYER_SLOT.x + QR_PROMO_FLYER_SLOT_INSET,
        y: QR_PROMO_FLYER_SLOT.y + QR_PROMO_FLYER_SLOT_INSET,
        width: QR_PROMO_FLYER_SLOT.width - QR_PROMO_FLYER_SLOT_INSET * 2,
        height: QR_PROMO_FLYER_SLOT.height - QR_PROMO_FLYER_SLOT_INSET * 2,
      });
    });

    it('clamps inset so the QR size stays positive', () => {
      const rect = qrPromoFlyerQrRect({ x: 0, y: 0, width: 10, height: 10 }, 100);
      expect(rect.width).toBeGreaterThan(0);
      expect(rect.height).toBe(rect.width);
    });
  });

  describe('composeQrPromoFlyer', () => {
    it('returns a PNG data URL at flyer dimensions with the QR drawn in the slot', async () => {
      const flyerSrc = solidFlyerDataUrl('#ff0000');
      const result = await composeQrPromoFlyer('https://citypenhadigital.com.br/qr/testcode01', {
        flyerSrc,
      });

      expect(result.dataUrl.startsWith('data:image/png')).toBeTrue();
      expect(result.width).toBe(QR_PROMO_FLYER_SIZE.width);
      expect(result.height).toBe(QR_PROMO_FLYER_SIZE.height);
      expect(result.qrRect).toEqual(qrPromoFlyerQrRect());

      const outside = await samplePixel(result.dataUrl, 10, 10);
      expect(outside).toEqual({ r: 255, g: 0, b: 0 });

      const cx = Math.floor(result.qrRect.x + result.qrRect.width / 2);
      const cy = Math.floor(result.qrRect.y + result.qrRect.height / 2);
      const center = await samplePixel(result.dataUrl, cx, cy);
      // QR modules are black or white — not the red flyer fill.
      expect(center.r === center.g && center.g === center.b).toBeTrue();
      expect(center.r === 0 || center.r === 255).toBeTrue();
    });

    it('rejects when the flyer image fails to load', async () => {
      await expectAsync(
        composeQrPromoFlyer('https://citypenhadigital.com.br/qr/testcode01', {
          flyerSrc: 'data:image/png;base64,not-a-valid-image',
        })
      ).toBeRejected();
    });
  });
});
