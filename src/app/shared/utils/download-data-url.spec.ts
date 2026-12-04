import { downloadDataUrlImage } from './download-data-url';

describe('downloadDataUrlImage', () => {
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  it('uses Web Share with a File when available', async () => {
    const share = jasmine.createSpy('share').and.resolveTo(undefined);
    const shareDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'share');
    const canShareDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'canShare');
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: share,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: () => true,
    });

    try {
      const mode = await downloadDataUrlImage(png, 'qr.png');

      expect(mode).toBe('shared');
      expect(share).toHaveBeenCalled();
      const arg = share.calls.mostRecent().args[0] as { files: File[] };
      expect(arg.files[0].name).toBe('qr.png');
    } finally {
      if (shareDesc) {
        Object.defineProperty(navigator, 'share', shareDesc);
      } else {
        delete (navigator as { share?: unknown }).share;
      }
      if (canShareDesc) {
        Object.defineProperty(navigator, 'canShare', canShareDesc);
      } else {
        delete (navigator as { canShare?: unknown }).canShare;
      }
    }
  });

  it('falls back to anchor download when share is unavailable', async () => {
    const click = jasmine.createSpy('click');
    spyOn(document.body, 'appendChild').and.callFake(<T extends Node>(node: T) => node);
    spyOn(HTMLAnchorElement.prototype, 'remove').and.stub();
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(click);

    const mode = await downloadDataUrlImage(png, 'flyer.png');

    expect(mode).toBe('downloaded');
    expect(click).toHaveBeenCalled();
  });
});
