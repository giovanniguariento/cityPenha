import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { Params } from '@angular/router';

export type PendingAuthAction =
  | { type: 'qr-checkin'; code: string }
  | { type: 'like'; postId: number }
  | { type: 'save'; postId: number };

interface StoredPendingAction {
  action: PendingAuthAction;
  expiresAt: number;
}

const PENDING_ACTION_KEY = 'citypenha.auth.pendingAction';
const PENDING_ACTION_TTL_MS = 15 * 60 * 1000;
const DEFAULT_RETURN_URL = '/home';

/**
 * SSR-safe return-to-intent helpers for auth flows.
 * Validates returnUrl against open redirects and stores one-shot pending actions.
 */
@Injectable({ providedIn: 'root' })
export class AuthIntentService {
  private readonly platformId = inject(PLATFORM_ID);

  sanitizeReturnUrl(raw: unknown): string {
    if (typeof raw !== 'string') return DEFAULT_RETURN_URL;
    const value = raw.trim();
    if (!value) return DEFAULT_RETURN_URL;

    // Only allow a single-leading-slash relative app path.
    if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
      return DEFAULT_RETURN_URL;
    }
    const lower = value.toLowerCase();
    if (
      lower.startsWith('https:') ||
      lower.startsWith('http:') ||
      lower.startsWith('javascript:') ||
      lower.startsWith('data:')
    ) {
      return DEFAULT_RETURN_URL;
    }

    const pathOnly = value.split(/[?#]/, 1)[0] ?? value;
    if (pathOnly === '/login' || pathOnly.startsWith('/login/')) {
      return DEFAULT_RETURN_URL;
    }
    if (pathOnly === '/signup' || pathOnly.startsWith('/signup/')) {
      return DEFAULT_RETURN_URL;
    }

    return value;
  }

  returnUrlQueryParams(returnUrl: string | null | undefined): Params {
    const safe = this.sanitizeReturnUrl(returnUrl);
    if (safe === DEFAULT_RETURN_URL) return {};
    return { returnUrl: safe };
  }

  setPendingAction(action: PendingAuthAction): void {
    if (!this.canUseSessionStorage()) return;
    const payload: StoredPendingAction = {
      action,
      expiresAt: Date.now() + PENDING_ACTION_TTL_MS,
    };
    try {
      sessionStorage.setItem(PENDING_ACTION_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota / private-mode errors
    }
  }

  /**
   * One-shot consume: returns the pending action and clears storage.
   * Expired or malformed payloads are discarded.
   */
  consumePendingAction(): PendingAuthAction | null {
    if (!this.canUseSessionStorage()) return null;
    try {
      const raw = sessionStorage.getItem(PENDING_ACTION_KEY);
      sessionStorage.removeItem(PENDING_ACTION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredPendingAction;
      if (!parsed || typeof parsed !== 'object' || typeof parsed.expiresAt !== 'number') {
        return null;
      }
      if (parsed.expiresAt <= Date.now()) return null;
      if (!this.isValidPendingAction(parsed.action)) return null;
      return parsed.action;
    } catch {
      try {
        sessionStorage.removeItem(PENDING_ACTION_KEY);
      } catch {
        // ignore
      }
      return null;
    }
  }

  /** Peek without consuming (useful for diagnostics / tests). */
  peekPendingAction(): PendingAuthAction | null {
    if (!this.canUseSessionStorage()) return null;
    try {
      const raw = sessionStorage.getItem(PENDING_ACTION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredPendingAction;
      if (!parsed || typeof parsed.expiresAt !== 'number') return null;
      if (parsed.expiresAt <= Date.now()) return null;
      return this.isValidPendingAction(parsed.action) ? parsed.action : null;
    } catch {
      return null;
    }
  }

  clearPendingAction(): void {
    if (!this.canUseSessionStorage()) return;
    try {
      sessionStorage.removeItem(PENDING_ACTION_KEY);
    } catch {
      // ignore
    }
  }

  private canUseSessionStorage(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private isValidPendingAction(action: unknown): action is PendingAuthAction {
    if (!action || typeof action !== 'object') return false;
    const a = action as PendingAuthAction;
    if (a.type === 'qr-checkin') {
      return typeof a.code === 'string' && a.code.trim().length > 0;
    }
    if (a.type === 'like' || a.type === 'save') {
      return typeof a.postId === 'number' && Number.isFinite(a.postId) && a.postId > 0;
    }
    return false;
  }
}
