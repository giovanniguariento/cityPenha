import { getOrCreateVisitorId } from './visitor-id';

describe('getOrCreateVisitorId', () => {
  const storageKey = 'citypenha_visitor_id';

  beforeEach(() => {
    localStorage.removeItem(storageKey);
  });

  it('creates and persists a UUID v4', () => {
    const id = getOrCreateVisitorId();
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    expect(localStorage.getItem(storageKey)).toBe(id);
  });

  it('returns the same id on subsequent calls', () => {
    const first = getOrCreateVisitorId();
    const second = getOrCreateVisitorId();
    expect(second).toBe(first);
  });

  it('returns empty string when localStorage throws (private mode / quota)', () => {
    const getItem = spyOn(localStorage, 'getItem').and.callFake(() => {
      throw new Error('QuotaExceededError');
    });

    expect(getOrCreateVisitorId()).toBe('');
    expect(getItem).toHaveBeenCalledWith(storageKey);
  });

  it('returns empty string when localStorage is unavailable (SSR / no storage)', () => {
    const previous = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => undefined,
    });

    try {
      expect(getOrCreateVisitorId()).toBe('');
    } finally {
      if (previous) {
        Object.defineProperty(window, 'localStorage', previous);
      }
    }
  });
});
