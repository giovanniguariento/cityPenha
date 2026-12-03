import { buildOnboardingSteps } from './onboarding-steps';

describe('buildOnboardingSteps', () => {
  it('includes a QR scanner tour step with honest check-in copy', () => {
    const steps = buildOnboardingSteps(false);
    const qr = steps.find((s) => s.element === '[data-tour="nav-qr"]');
    expect(qr).toBeTruthy();
    expect(qr?.description.toLowerCase()).toContain('escaneie o qr code');
    expect(qr?.description).toContain('XP e moedas');
  });

  it('uses em breve redemption copy for anonymous account CTA', () => {
    const steps = buildOnboardingSteps(false);
    const account = steps[steps.length - 1];
    expect(account.description.toLowerCase()).toContain('em breve');
    expect(account.description).toContain('comércios locais');
    expect(account.description).not.toContain('descontos reais');
  });

  it('keeps XP/moedas vocabulary without pontos', () => {
    const steps = buildOnboardingSteps(true, {
      firstPost: { slug: 'a', categorySlug: 'b' },
    });
    const joined = steps.map((s) => `${s.title} ${s.description}`).join(' ');
    expect(joined.toLowerCase()).not.toContain('pontos');
    expect(joined).toContain('XP');
  });
});
