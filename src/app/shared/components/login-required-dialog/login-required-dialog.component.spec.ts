import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { AuthIntentService } from '../../services/auth-intent.service';
import { LoginRequiredDialogComponent } from './login-required-dialog.component';

describe('LoginRequiredDialogComponent', () => {
  let fixture: ComponentFixture<LoginRequiredDialogComponent>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<LoginRequiredDialogComponent>>;
  let router: Router;

  async function setup(data: unknown): Promise<LoginRequiredDialogComponent> {
    TestBed.resetTestingModule();
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [LoginRequiredDialogComponent],
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
        AuthIntentService,
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    fixture = TestBed.createComponent(LoginRequiredDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => TestBed.resetTestingModule());

  it('uses XP vocabulary and honest redemption copy for reads', async () => {
    const component = await setup({ action: 'read', xpAmount: 17 });
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(component.mainText).toContain('+17 XP por leitura concluída');
    expect(text).toContain('Ganhe XP e moedas');
    expect(text).toContain('comércios locais em breve');
    expect(text.toLowerCase()).not.toContain('pontos');
    expect(text).not.toContain('produtos reais');
    expect(text).not.toContain('+50');
  });

  it('promises comment XP honestly without inventing like/follow rewards', async () => {
    await setup({ action: 'comment', xpAmount: 3 });
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('+3 XP por comentário');
    expect(text).not.toContain('+5');
    expect(text).not.toContain('+2');
    expect(text.toLowerCase()).not.toContain('pontos');
  });

  it('explains likes and saves as mission progress, not direct XP', async () => {
    await setup({ action: 'like' });
    let text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('missões que dão XP e moedas');
    expect(text).not.toMatch(/\+\d+\s*XP/);

    await setup({ action: 'save' });
    text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Salve matérias e avance em missões');
    expect(text).not.toMatch(/\+\d+\s*XP/);
  });

  it('uses QR check-in copy without a hardcoded +50 promise', async () => {
    await setup({ action: 'qr' });
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Escaneie QR codes em eventos para ganhar XP e moedas');
    expect(text).not.toContain('+50');
    expect(text.toLowerCase()).not.toContain('pontos');
  });

  it('navigates to login with returnUrl on login()', async () => {
    const component = await setup({
      action: 'read',
      xpAmount: 10,
      returnUrl: '/artigos/cat/slug',
    });
    component.login();
    expect(dialogRef.close).toHaveBeenCalledWith('login');
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/artigos/cat/slug' },
    });
  });
});
