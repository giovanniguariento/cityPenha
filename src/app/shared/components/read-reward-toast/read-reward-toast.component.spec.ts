import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_SNACK_BAR_DATA } from '@angular/material/snack-bar';
import { ReadRewardToastComponent } from './read-reward-toast.component';

describe('ReadRewardToastComponent', () => {
  async function setup(data: {
    points?: number;
    streakDays?: number;
    subtitle?: string;
  }): Promise<ComponentFixture<ReadRewardToastComponent>> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ReadRewardToastComponent],
      providers: [{ provide: MAT_SNACK_BAR_DATA, useValue: data }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ReadRewardToastComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows XP vocabulary from data', async () => {
    const fixture = await setup({ points: 15 });
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Você ganhou +15 XP!');
    expect(text.toLowerCase()).not.toContain('pontos');
    expect(text).not.toContain('✨');
  });

  it('defaults to +10 XP when data.points is missing', async () => {
    const fixture = await setup({});
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Você ganhou +10 XP!');
    expect(text.toLowerCase()).not.toContain('pontos');
  });

  it('appends streak days when streakDays is provided', async () => {
    const fixture = await setup({ points: 10, streakDays: 4 });
    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('+10 XP');
    expect(el.querySelector('[data-testid="read-reward-streak-text"]')?.textContent?.trim()).toBe(
      '4 dias'
    );
    expect(el.querySelector('[data-testid="read-reward-streak-icon"]')).toBeTruthy();
    expect(text).not.toContain('🔥');
    expect(text).not.toContain('✨');
    expect(text.toLowerCase()).not.toContain('pontos');
  });

  it('keeps spark icon, XP value, and streak icon/value on a shared flex center axis', async () => {
    const fixture = await setup({ points: 10, streakDays: 4 });
    const el = fixture.nativeElement as HTMLElement;
    const root = el.querySelector('.toast-root') as HTMLElement;
    const text = el.querySelector('.text') as HTMLElement;
    const streak = el.querySelector('[data-testid="read-reward-streak"]') as HTMLElement;
    const icon = el.querySelector('[data-testid="read-reward-streak-icon"]') as HTMLElement;
    const value = el.querySelector('[data-testid="read-reward-streak-text"]') as HTMLElement;

    expect(getComputedStyle(root).alignItems).toBe('center');
    expect(getComputedStyle(text).display).toBe('flex');
    expect(getComputedStyle(text).alignItems).toBe('center');
    expect(getComputedStyle(streak).display).toBe('flex');
    expect(getComputedStyle(streak).alignItems).toBe('center');
    expect(streak.contains(icon)).toBeTrue();
    expect(streak.contains(value)).toBeTrue();
    expect(icon.nextElementSibling).toBe(value);
  });

  it('renders the optional near-miss subtitle below the XP label', async () => {
    const fixture = await setup({
      points: 10,
      subtitle: 'Falta 1 ação para concluir “Ler” (+20 moedas)',
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.text')?.textContent?.trim()).toBe('Você ganhou +10 XP!');
    expect(el.querySelector('[data-testid="read-reward-subtitle"]')?.textContent?.trim()).toBe(
      'Falta 1 ação para concluir “Ler” (+20 moedas)'
    );
    expect((el.textContent ?? '').toLowerCase()).not.toContain('pontos');
  });

  it('renders the subtitle together with the streak label', async () => {
    const fixture = await setup({ points: 10, streakDays: 2, subtitle: 'Falta 1 missão para o Nível 3' });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="read-reward-streak-text"]')?.textContent?.trim()).toBe(
      '2 dias'
    );
    expect(el.querySelector('[data-testid="read-reward-subtitle"]')?.textContent).toContain(
      'Falta 1 missão para o Nível 3'
    );
  });

  it('does not render a subtitle element when subtitle is missing or blank', async () => {
    const missing = await setup({ points: 10 });
    expect(
      (missing.nativeElement as HTMLElement).querySelector('[data-testid="read-reward-subtitle"]')
    ).toBeNull();
    const blank = await setup({ points: 10, subtitle: '   ' });
    expect(
      (blank.nativeElement as HTMLElement).querySelector('[data-testid="read-reward-subtitle"]')
    ).toBeNull();
  });
});
