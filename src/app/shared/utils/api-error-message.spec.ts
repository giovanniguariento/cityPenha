import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage, isInvalidOrExpiredTokenError } from './api-error-message';

describe('isInvalidOrExpiredTokenError', () => {
  it('returns true only for 401 UNAUTHORIZED with Invalid or expired token', () => {
    expect(
      isInvalidOrExpiredTokenError(
        new HttpErrorResponse({
          status: 401,
          error: { error: 'UNAUTHORIZED', message: 'Invalid or expired token' },
        })
      )
    ).toBe(true);
  });

  it('returns false for other 401 payloads', () => {
    expect(
      isInvalidOrExpiredTokenError(
        new HttpErrorResponse({
          status: 401,
          error: { error: 'UNAUTHORIZED', message: 'User not registered' },
        })
      )
    ).toBe(false);
    expect(
      isInvalidOrExpiredTokenError(
        new HttpErrorResponse({ status: 401, error: 'Unauthorized' })
      )
    ).toBe(false);
  });

  it('returns false for non-401 or non-HttpErrorResponse', () => {
    expect(
      isInvalidOrExpiredTokenError(
        new HttpErrorResponse({
          status: 403,
          error: { error: 'UNAUTHORIZED', message: 'Invalid or expired token' },
        })
      )
    ).toBe(false);
    expect(isInvalidOrExpiredTokenError(new Error('Invalid or expired token'))).toBe(false);
    expect(isInvalidOrExpiredTokenError(null)).toBe(false);
  });
});

describe('apiErrorMessage', () => {
  it('sanitizes 5xx and never returns the raw server body', () => {
    const spy = spyOn(console, 'error');
    const msg = apiErrorMessage(
      new HttpErrorResponse({
        status: 503,
        error: 'pool timeout connecting to db host=prod',
      })
    );
    expect(msg).toBe('O servidor está indisponível. Tente novamente em instantes.');
    expect(msg).not.toContain('pool timeout');
    expect(spy).toHaveBeenCalled();
  });

  it('returns the fixed 413 payload-too-large message', () => {
    expect(
      apiErrorMessage(
        new HttpErrorResponse({
          status: 413,
          error: { error: 'PAYLOAD_TOO_LARGE', message: 'too big' },
        })
      )
    ).toBe('O ficheiro é demasiado grande. Use no máximo 100 MB.');
  });

  it('maps network / auth / not-found statuses to pt-BR copy', () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 0 }))).toBe(
      'Sem ligação à internet. Verifique a rede e tente de novo.'
    );
    expect(apiErrorMessage(new HttpErrorResponse({ status: 401 }))).toBe(
      'Sessão inválida ou sem permissão. Faça login novamente.'
    );
    expect(apiErrorMessage(new HttpErrorResponse({ status: 403 }))).toBe(
      'Sessão inválida ou sem permissão. Faça login novamente.'
    );
    expect(apiErrorMessage(new HttpErrorResponse({ status: 404 }))).toBe(
      'Conteúdo não encontrado.'
    );
  });

  it('prefers backend 4xx message when present', () => {
    expect(
      apiErrorMessage(
        new HttpErrorResponse({
          status: 400,
          error: { error: 'BAD_REQUEST', message: '  UUID inválido  ', details: null },
        })
      )
    ).toBe('UUID inválido');
    expect(
      apiErrorMessage(new HttpErrorResponse({ status: 409, error: 'E-mail já cadastrado' }))
    ).toBe('E-mail já cadastrado');
  });

  it('uses Error.message or the provided fallback', () => {
    expect(apiErrorMessage(new Error('  falhou  '))).toBe('falhou');
    expect(apiErrorMessage({ weird: true }, 'Mensagem customizada.')).toBe(
      'Mensagem customizada.'
    );
    expect(apiErrorMessage(undefined)).toBe(
      'Algo deu errado. Tente novamente em instantes.'
    );
  });
});
