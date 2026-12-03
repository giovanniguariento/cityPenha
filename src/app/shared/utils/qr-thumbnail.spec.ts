import { renderQrThumbnailDataUrl } from './qr-thumbnail';

describe('renderQrThumbnailDataUrl', () => {
  it('returns a PNG data URL for a deeplink', async () => {
    const dataUrl = await renderQrThumbnailDataUrl('https://citypenhadigital.com.br/qr/abc123', 96);
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(dataUrl.length).toBeGreaterThan(100);
  });
});
