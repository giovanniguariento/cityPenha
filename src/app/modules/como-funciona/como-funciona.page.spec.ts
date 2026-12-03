import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { SeoService } from '../../shared/services/seo.service';
import { HomeService } from '../home/services/home.service';
import {
  ComoFuncionaPage,
  FALLBACK_XP_PER_COMMENT,
  FALLBACK_XP_PER_READ,
} from './como-funciona.page';

describe('ComoFuncionaPage', () => {
  let home: jasmine.SpyObj<Pick<HomeService, 'getGamificationRules'>>;
  let seo: { setPage: jasmine.Spy };

  async function setup(
    rules: { xpPerRead: unknown; xpPerComment: unknown } | 'error'
  ): Promise<{ component: ComoFuncionaPage; fixture: ComponentFixture<ComoFuncionaPage>; el: HTMLElement }> {
    TestBed.resetTestingModule();
    home = jasmine.createSpyObj('HomeService', ['getGamificationRules']);
    seo = { setPage: jasmine.createSpy('setPage') };
    if (rules === 'error') {
      home.getGamificationRules.and.returnValue(throwError(() => ({ status: 500 })));
    } else {
      home.getGamificationRules.and.returnValue(
        of({ ...rules, xpPerExperienceComment: 1 }) as unknown as ReturnType<
          HomeService['getGamificationRules']
        >
      );
    }
    await TestBed.configureTestingModule({
      imports: [ComoFuncionaPage],
      providers: [
        provideRouter([]),
        { provide: HomeService, useValue: home },
        { provide: SeoService, useValue: seo },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ComoFuncionaPage);
    fixture.detectChanges();
    return { component: fixture.componentInstance, fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('shows the real xpPerRead / xpPerComment from GET /gamification/rules', async () => {
    const { component, el } = await setup({ xpPerRead: 25, xpPerComment: 3 });

    expect(home.getGamificationRules).toHaveBeenCalledTimes(1);
    expect(component.xpPerRead()).toBe(25);
    expect(component.xpPerComment()).toBe(3);
    expect(el.querySelector('[data-testid="xp-per-read"]')?.textContent?.trim()).toBe('+25 XP');
    expect(el.querySelector('[data-testid="xp-per-comment"]')?.textContent?.trim()).toBe('+3 XP');
  });

  it('falls back to safe defaults when the rules request fails', async () => {
    const { component, el } = await setup('error');

    expect(component.xpPerRead()).toBe(FALLBACK_XP_PER_READ);
    expect(component.xpPerComment()).toBe(FALLBACK_XP_PER_COMMENT);
    expect(el.querySelector('[data-testid="xp-per-read"]')?.textContent?.trim()).toBe('+10 XP');
    expect(el.querySelector('[data-testid="xp-per-comment"]')?.textContent?.trim()).toBe('+1 XP');
  });

  it('falls back per-field when the API returns invalid values (0, negative, NaN, string)', async () => {
    for (const bad of [0, -5, Number.NaN, '10', null]) {
      const { component } = await setup({ xpPerRead: bad, xpPerComment: bad });
      expect(component.xpPerRead()).toBe(FALLBACK_XP_PER_READ);
      expect(component.xpPerComment()).toBe(FALLBACK_XP_PER_COMMENT);
    }
  });

  it('uses XP and Moedas vocabulary and never "pontos"', async () => {
    const { el } = await setup({ xpPerRead: 10, xpPerComment: 1 });
    const text = el.textContent ?? '';

    expect(text).toContain('XP');
    expect(text).toContain('Moedas');
    expect(text.toLowerCase()).not.toContain('pontos');
  });

  it('keeps redemption as "Em breve" instead of promising it today', async () => {
    const { el } = await setup({ xpPerRead: 10, xpPerComment: 1 });
    const soon = el.querySelector('[data-testid="redemption-soon"]');

    expect(soon?.textContent).toContain('Resgate de Moedas');
    expect(soon?.querySelector('.coming-soon-badge')?.textContent?.trim()).toBe('Em breve');
  });

  it('explains missões reversíveis, sequência (fuso de Brasília, 1 dia de tolerância) and QR check-in', async () => {
    const { el } = await setup({ xpPerRead: 10, xpPerComment: 1 });

    expect(el.querySelector('[data-testid="section-missoes"]')?.textContent).toContain('reversíveis');
    expect(el.querySelector('[data-testid="section-missoes"]')?.textContent).toContain('Revertido');
    const streak = el.querySelector('[data-testid="section-sequencia"]')?.textContent ?? '';
    expect(streak).toContain('fuso de Brasília');
    expect(streak).toContain('1 dia de tolerância');
    expect(el.querySelector('[data-testid="section-qr"]')?.textContent).toContain('QR code');
  });

  it('sets indexable SEO metadata for /como-funciona and links back home', async () => {
    const { el } = await setup({ xpPerRead: 10, xpPerComment: 1 });

    const cfg = seo.setPage.calls.mostRecent().args[0];
    expect(cfg.title).toBe('Como funciona');
    expect(cfg.url).toContain('/como-funciona');
    expect(cfg.noindex).toBeUndefined();
    expect(el.querySelector('a[aria-label="Voltar ao início"]')?.getAttribute('href')).toBe('/home');
  });
});
