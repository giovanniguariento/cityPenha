import { firebaseAuthErrorMessage } from './firebase-auth-error-message';

describe('firebaseAuthErrorMessage', () => {
  const mapped: Array<[string, string]> = [
    ['auth/email-already-in-use', 'Este e-mail já está em uso.'],
    ['auth/invalid-credential', 'E-mail ou senha incorretos.'],
    ['auth/invalid-email', 'E-mail inválido.'],
    ['auth/weak-password', 'A senha deve ter pelo menos 6 caracteres.'],
    ['auth/operation-not-allowed', 'Cadastro por e-mail não está disponível.'],
    ['auth/network-request-failed', 'Sem ligação à internet. Verifique a rede e tente de novo.'],
    ['auth/too-many-requests', 'Muitas tentativas. Aguarde e tente novamente.'],
    ['auth/user-not-found', 'Não encontrámos conta com este e-mail.'],
    ['auth/wrong-password', 'Senha incorreta.'],
    ['auth/user-disabled', 'Esta conta foi desativada.'],
  ];

  it('maps every known Firebase auth code to its pt-BR message', () => {
    for (const [code, message] of mapped) {
      expect(firebaseAuthErrorMessage({ code })).toBe(message);
    }
  });

  it('returns Error.message when code is unknown but message is present', () => {
    expect(firebaseAuthErrorMessage(new Error('  Falha customizada  '))).toBe('Falha customizada');
  });

  it('returns fallback for unknown codes and non-Error values', () => {
    expect(firebaseAuthErrorMessage({ code: 'auth/unknown-code' })).toBe(
      'Não foi possível concluir a operação. Tente novamente.'
    );
    expect(
      firebaseAuthErrorMessage({ code: 'auth/unknown-code' }, 'Mensagem customizada.')
    ).toBe('Mensagem customizada.');
    expect(firebaseAuthErrorMessage(null)).toBe(
      'Não foi possível concluir a operação. Tente novamente.'
    );
    expect(firebaseAuthErrorMessage('plain string')).toBe(
      'Não foi possível concluir a operação. Tente novamente.'
    );
  });
});
