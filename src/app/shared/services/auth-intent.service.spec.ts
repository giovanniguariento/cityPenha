import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthIntentService } from './auth-intent.service';

describe('AuthIntentService', () => {
  let service: AuthIntentService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }],
    });
    service = TestBed.inject(AuthIntentService);
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  describe('sanitizeReturnUrl', () => {
    it('rejects open redirects and auth loops, falling back to /home', () => {
      expect(service.sanitizeReturnUrl('https://evil.com')).toBe('/home');
      expect(service.sanitizeReturnUrl('http://evil.com/x')).toBe('/home');
      expect(service.sanitizeReturnUrl('//evil.com')).toBe('/home');
      expect(service.sanitizeReturnUrl('/\\evil.com')).toBe('/home');
      expect(service.sanitizeReturnUrl('javascript:alert(1)')).toBe('/home');
      expect(service.sanitizeReturnUrl('/login')).toBe('/home');
      expect(service.sanitizeReturnUrl('/login/email')).toBe('/home');
      expect(service.sanitizeReturnUrl('/signup')).toBe('/home');
      expect(service.sanitizeReturnUrl(null)).toBe('/home');
      expect(service.sanitizeReturnUrl('')).toBe('/home');
      expect(service.sanitizeReturnUrl('artigos/x')).toBe('/home');
    });

    it('preserves valid relative paths including query params', () => {
      expect(service.sanitizeReturnUrl('/qr/abc123')).toBe('/qr/abc123');
      expect(service.sanitizeReturnUrl('/artigos/cidade/slug?x=1')).toBe(
        '/artigos/cidade/slug?x=1'
      );
      expect(service.sanitizeReturnUrl('/favorites')).toBe('/favorites');
    });
  });

  describe('pendingAction', () => {
    it('stores and one-shot consumes a pending action', () => {
      service.setPendingAction({ type: 'qr-checkin', code: 'abc' });
      expect(service.peekPendingAction()).toEqual({ type: 'qr-checkin', code: 'abc' });
      expect(service.consumePendingAction()).toEqual({ type: 'qr-checkin', code: 'abc' });
      expect(service.consumePendingAction()).toBeNull();
      expect(service.peekPendingAction()).toBeNull();
    });

    it('expires pending actions after the TTL', () => {
      service.setPendingAction({ type: 'like', postId: 42 });
      const raw = sessionStorage.getItem('citypenha.auth.pendingAction');
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!);
      parsed.expiresAt = Date.now() - 1;
      sessionStorage.setItem('citypenha.auth.pendingAction', JSON.stringify(parsed));

      expect(service.consumePendingAction()).toBeNull();
      expect(sessionStorage.getItem('citypenha.auth.pendingAction')).toBeNull();
    });

    it('does not touch sessionStorage on the server platform', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
      });
      const ssr = TestBed.inject(AuthIntentService);
      ssr.setPendingAction({ type: 'save', postId: 1 });
      expect(ssr.consumePendingAction()).toBeNull();
      expect(sessionStorage.getItem('citypenha.auth.pendingAction')).toBeNull();
    });
  });
});
