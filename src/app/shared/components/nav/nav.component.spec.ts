import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { UserStateService } from '../../../core/state/user-state.service';
import { QrCheckinService } from '../../services/qr-checkin.service';
import { NavComponent } from './nav.component';

describe('NavComponent', () => {
  let component: NavComponent;
  let fixture: ComponentFixture<NavComponent>;
  let qrCheckin: jasmine.SpyObj<Pick<QrCheckinService, 'openScanner'>>;
  let user$: BehaviorSubject<{ photoURL?: string | null; uid: string } | null>;
  let router: Router;

  beforeEach(async () => {
    user$ = new BehaviorSubject<{ photoURL?: string | null; uid: string } | null>(null);
    qrCheckin = jasmine.createSpyObj('QrCheckinService', ['openScanner']);

    await TestBed.configureTestingModule({
      imports: [NavComponent],
      providers: [
        provideRouter([
          { path: 'home', children: [] },
          { path: 'discovery/:id', children: [] },
          { path: 'experiencias/:id', children: [] },
          { path: 'favorites', children: [] },
          { path: 'profile', children: [] },
        ]),
        { provide: UserStateService, useValue: { user$: user$.asObservable() } },
        { provide: QrCheckinService, useValue: qrCheckin },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    await router.navigateByUrl('/home');

    fixture = TestBed.createComponent(NavComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('updates profile photo from userState', () => {
    user$.next({ uid: 'u1', photoURL: 'https://cdn/avatar.png' });
    fixture.detectChanges();

    expect(component.photoURL()).toBe('https://cdn/avatar.png');
    const img = fixture.nativeElement.querySelector('img.profile') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://cdn/avatar.png');
  });

  it('falls back to default profile asset when photoURL is missing', () => {
    user$.next({ uid: 'u1', photoURL: null });
    fixture.detectChanges();
    const img = fixture.nativeElement.querySelector('img.profile') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('assets/profile.svg');
  });

  it('marks discovery active for /discovery and /experiencias paths', async () => {
    await router.navigateByUrl('/discovery/foo');
    fixture.detectChanges();
    expect(component.isDiscoverActive()).toBe(true);
    expect(fixture.nativeElement.querySelector('.button-radius-right.selected')).toBeTruthy();

    await router.navigateByUrl('/experiencias/1');
    fixture.detectChanges();
    expect(component.isDiscoverActive()).toBe(true);
  });

  it('marks home selected when path includes home', async () => {
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    const tabs = fixture.nativeElement.querySelectorAll('.button-container');
    expect(tabs[0].classList.contains('selected')).toBe(true);
  });

  it('renders semantic links with accented Início and aria-current', async () => {
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    const links = fixture.nativeElement.querySelectorAll('a.button-container') as NodeListOf<HTMLAnchorElement>;
    expect(links.length).toBe(4);
    expect(links[0].textContent).toContain('Início');
    expect(links[0].getAttribute('aria-current')).toBe('page');
    expect(links[1].textContent).toContain('Explorar');
    expect(links[2].textContent).toContain('Salvos');
    expect(links[3].textContent).toContain('Perfil');
  });

  it('QR click opens scanner', () => {
    const btn = fixture.nativeElement.querySelector(
      'button[data-tour="nav-qr"]'
    ) as HTMLButtonElement;
    btn.click();
    expect(qrCheckin.openScanner).toHaveBeenCalled();
  });

  it('anchors the bar full-bleed with left/right 0', () => {
    const bar = fixture.nativeElement.querySelector('.container') as HTMLElement;
    expect(bar).toBeTruthy();
    const style = getComputedStyle(bar);
    expect(style.position).toBe('fixed');
    expect(style.left).toBe('0px');
    expect(style.right).toBe('0px');
    expect(style.boxSizing).toBe('border-box');
  });
});
