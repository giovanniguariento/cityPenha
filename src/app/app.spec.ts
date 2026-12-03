import { TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { provideRouter, Router, RouterModule, RouterOutlet } from '@angular/router';
import { App } from './app';
import { InstallPromptComponent } from './shared/components/install-prompt/install-prompt.component';
import { CelebrationService } from './shared/services/celebration.service';
import { GamificationStateService } from './shared/services/gamification-state.service';
import { MissionFeedbackService } from './shared/services/mission-feedback.service';
import { PwaService } from './shared/services/pwa.service';
import { StoreData } from './shared/store/store';

@Component({
  selector: 'app-install-prompt',
  standalone: true,
  template: '<div data-testid="install-prompt-stub"></div>',
})
class InstallPromptStub {}

@Component({
  selector: 'app-routed-stub',
  standalone: true,
  template: '<p data-testid="routed-page">routed</p>',
})
class RoutedPageStub {}

describe('App', () => {
  let store: jasmine.SpyObj<Pick<StoreData, 'set'>>;
  let pwa: {
    init: jasmine.Spy;
    canInstall: ReturnType<typeof signal>;
    showFloatingPrompt: ReturnType<typeof signal>;
  };

  beforeEach(async () => {
    store = jasmine.createSpyObj('StoreData', ['set']);
    pwa = {
      init: jasmine.createSpy('init'),
      canInstall: signal(false),
      showFloatingPrompt: signal(false),
    };

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([{ path: 'stub', component: RoutedPageStub }]),
        { provide: StoreData, useValue: store },
        { provide: PwaService, useValue: pwa },
        { provide: MissionFeedbackService, useValue: {} },
        { provide: GamificationStateService, useValue: {} },
        { provide: CelebrationService, useValue: {} },
      ],
    })
      .overrideComponent(App, {
        remove: { imports: [InstallPromptComponent] },
        add: { imports: [InstallPromptStub, RouterOutlet, RouterModule] },
      })
      .compileComponents();
  });

  it('seeds store data and initializes PWA on init', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(store.set).toHaveBeenCalledWith('data', {
      name: 'City Penha',
      description: 'A beautiful city in Brazil',
    });
    expect(pwa.init).toHaveBeenCalledTimes(1);
  });

  it('renders the active route inside the shell, followed by the install prompt', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="routed-page"]')).toBeNull();

    await TestBed.inject(Router).navigateByUrl('/stub');
    fixture.detectChanges();

    const tags = Array.from(el.children).map((c) => c.tagName.toLowerCase());
    expect(tags).toEqual(['router-outlet', 'app-routed-stub', 'app-install-prompt']);
    expect(el.querySelector('[data-testid="routed-page"]')?.textContent).toBe('routed');
    expect(el.querySelector('[data-testid="install-prompt-stub"]')).not.toBeNull();
  });
});
