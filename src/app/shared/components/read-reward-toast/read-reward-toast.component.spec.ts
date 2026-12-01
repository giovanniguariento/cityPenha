import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_SNACK_BAR_DATA } from '@angular/material/snack-bar';
import { ReadRewardToastComponent } from './read-reward-toast.component';

describe('ReadRewardToastComponent', () => {
  async function setup(data: { points?: number }): Promise<ComponentFixture<ReadRewardToastComponent>> {
    await TestBed.configureTestingModule({
      imports: [ReadRewardToastComponent],
      providers: [{ provide: MAT_SNACK_BAR_DATA, useValue: data }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ReadRewardToastComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows points from data', async () => {
    const fixture = await setup({ points: 15 });
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Você ganhou 15 pontos!');
  });

  it('defaults to 10 points when data.points is missing', async () => {
    const fixture = await setup({});
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Você ganhou 10 pontos!');
  });
});
