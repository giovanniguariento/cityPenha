import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_SNACK_BAR_DATA } from '@angular/material/snack-bar';
import {
  MissionCompletedToastComponent,
  MissionCompletedToastData,
} from './mission-completed-toast.component';

describe('MissionCompletedToastComponent', () => {
  async function setup(data: MissionCompletedToastData): Promise<ComponentFixture<MissionCompletedToastComponent>> {
    await TestBed.configureTestingModule({
      imports: [MissionCompletedToastComponent],
      providers: [{ provide: MAT_SNACK_BAR_DATA, useValue: data }],
    }).compileComponents();
    const fixture = TestBed.createComponent(MissionCompletedToastComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('renders title and mission name with role=status', async () => {
    const fixture = await setup({ title: 'Ler 1 post', coinReward: 0, xpReward: 0 });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.toast-root')?.getAttribute('role')).toBe('status');
    expect(el.textContent).toContain('Missão concluída!');
    expect(el.textContent).toContain('Ler 1 post');
    // Zero rewards: no numeric reward chips (hint may still mention XP/moedas vocabulary).
    expect(el.textContent).not.toContain('+0');
    expect(el.querySelector('.rewards')).toBeNull();
    expect(el.textContent).toContain('XP e moedas');
    expect(el.querySelector('[data-testid="mission-completed-icon"]')).toBeTruthy();
    expect(el.textContent).not.toContain('🏆');
  });

  it('hasRewards is true when coins or XP > 0', async () => {
    const fixture = await setup({ title: 'X', coinReward: 50, xpReward: 10 });
    expect(fixture.componentInstance.hasRewards).toBe(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('+50 moedas');
    expect(el.textContent).toContain('+10 XP');
  });
});
