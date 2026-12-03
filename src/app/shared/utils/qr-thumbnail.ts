import QRCode from 'qrcode';

const DEFAULT_SIZE = 144;

/**
 * Small client-side QR PNG for list thumbnails.
 * Cheap vs full promo flyer (~864×1152): no JPG load, tiny canvas.
 */
export async function renderQrThumbnailDataUrl(
  deeplinkUrl: string,
  size = DEFAULT_SIZE
): Promise<string> {
  return QRCode.toDataURL(deeplinkUrl, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
}
