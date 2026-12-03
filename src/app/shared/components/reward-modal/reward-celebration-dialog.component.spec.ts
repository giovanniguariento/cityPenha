import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import {
  RewardCelebrationDialogComponent,
  RewardCelebrationDialogData,
} from './reward-celebration-dialog.component';

describe('RewardCelebrationDialogComponent', () => {
  let fixture: ComponentFixture<RewardCelebrationDialogComponent>;
  let component: RewardCelebrationDialogComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<RewardCelebrationDialogComponent>>;

  async function setup(data: RewardCelebrationDialogData): Promise<void> {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    await TestBed.configureTestingModule({
      imports: [RewardCelebrationDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RewardCelebrationDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('renders level title and bonus', async () => {
    await setup({
      leveledUp: true,
      levelNumber: 3,
      levelTitle: 'Vizinho Ativo',
      levelIconUrl: null,
      levelUpBonusXp: 25,
      levelUpBonusCoins: 10,
      badges: [],
    });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Você subiu para o Nível 3!');
    expect(el.textContent).toContain('Vizinho Ativo');
    expect(el.textContent).toContain('+25 XP');
    expect(el.textContent).toContain('+10 moedas');
    expect(el.querySelector('[data-testid="celebration-level-fallback"] img')).toBeTruthy();
    expect(el.textContent).not.toContain('⭐');
    expect(el.querySelector('.btn-primary')).toBeTruthy();
    expect(el.querySelector('.btn-ghost')).toBeTruthy();
  });

  it('renders badge details', async () => {
    await setup({
      leveledUp: false,
      levelNumber: 1,
      levelTitle: null,
      levelIconUrl: null,
      levelUpBonusXp: 0,
      levelUpBonusCoins: 0,
      badges: [
        {
          key: 'constancia',
          title: 'Constância',
          description: '7 dias seguidos',
          iconUrl: null,
        },
      ],
    });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Constância');
    expect(el.textContent).toContain('7 dias seguidos');
    expect(el.querySelector('[data-testid="celebration-badge-fallback"] img')).toBeTruthy();
    expect(el.textContent).not.toContain('🏅');
  });

  it('share CTA uses Web Share when available', async () => {
    await setup({
      leveledUp: true,
      levelNumber: 2,
      levelTitle: 'Explorador',
      levelIconUrl: null,
      levelUpBonusXp: 0,
      levelUpBonusCoins: 0,
      badges: [],
    });
    const share = jasmine.createSpy('share').and.resolveTo(undefined);
    const shareDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'share');
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: share,
    });

    try {
      await component.share();
      expect(share).toHaveBeenCalled();
      expect(dialogRef.close).toHaveBeenCalledWith('shared');
    } finally {
      if (shareDesc) {
        Object.defineProperty(navigator, 'share', shareDesc);
      } else {
        delete (navigator as unknown as { share?: unknown }).share;
      }
    }
  });

  it('share falls back to clipboard when Web Share is unavailable', async () => {
    await setup({
      leveledUp: false,
      levelNumber: 1,
      levelTitle: null,
      levelIconUrl: null,
      levelUpBonusXp: 0,
      levelUpBonusCoins: 0,
      badges: [{ key: 'b', title: 'Badge', description: null, iconUrl: null }],
    });
    const shareDesc = Object.getOwnPropertyDescriptor(navigator, 'share');
    const protoShareDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'share');
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    const writeText = jasmine.createSpy('writeText').and.resolveTo(undefined);
    const clipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get: () => ({ writeText }) as unknown as Clipboard,
    });

    try {
      await component.share();
      expect(writeText).toHaveBeenCalled();
      expect(component.shareStatus).toBe('Copiado!');
    } finally {
      if (clipboardDesc) {
        Object.defineProperty(navigator, 'clipboard', clipboardDesc);
      }
      if (shareDesc) {
        Object.defineProperty(navigator, 'share', shareDesc);
      } else if (protoShareDesc) {
        delete (navigator as unknown as { share?: unknown }).share;
      }
    }
  });
});
