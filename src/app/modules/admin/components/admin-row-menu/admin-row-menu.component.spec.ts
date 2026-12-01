import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminRowMenuComponent, AdminRowMenuItem } from './admin-row-menu.component';

@Component({
  standalone: true,
  imports: [AdminRowMenuComponent],
  template: `<app-admin-row-menu [items]="items()" ariaLabel="Ações da linha" (select)="selected.push($event)" />`,
})
class HostComponent {
  readonly items = signal<AdminRowMenuItem[]>([
    { id: 'view', label: 'Ver' },
    { id: 'edit', label: 'Editar' },
    { id: 'blocked', label: 'Bloqueado', disabled: true },
    { id: 'remove', label: 'Excluir', danger: true },
  ]);
  readonly selected: string[] = [];
}

describe('AdminRowMenuComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let root: HTMLElement;

  const trigger = () => root.querySelector<HTMLButtonElement>('.row-menu__trigger')!;
  const menu = () => root.querySelector<HTMLElement>('[role="menu"]');
  const menuItems = () =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'));

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  it('starts closed with accessible trigger attributes', () => {
    expect(menu()).toBeNull();
    expect(trigger().getAttribute('aria-label')).toBe('Ações da linha');
    expect(trigger().getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('opens on click, lists items in order and flags aria-expanded', () => {
    trigger().click();
    fixture.detectChanges();

    expect(menu()).not.toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(menuItems().map((b) => b.textContent?.trim())).toEqual([
      'Ver',
      'Editar',
      'Bloqueado',
      'Excluir',
    ]);
    expect(menuItems()[2].disabled).toBeTrue();
    expect(menuItems()[3].classList).toContain('row-menu__item--danger');
  });

  it('toggles closed when the trigger is clicked again', () => {
    trigger().click();
    fixture.detectChanges();
    trigger().click();
    fixture.detectChanges();

    expect(menu()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('emits the chosen item id exactly once and closes the menu', () => {
    trigger().click();
    fixture.detectChanges();
    menuItems()[1].click();
    fixture.detectChanges();

    expect(host.selected).toEqual(['edit']);
    expect(menu()).toBeNull();
  });

  it('does not emit for disabled items', () => {
    trigger().click();
    fixture.detectChanges();
    menuItems()[2].click();
    fixture.detectChanges();

    expect(host.selected).toEqual([]);
  });

  it('closes on backdrop click without emitting', () => {
    trigger().click();
    fixture.detectChanges();
    root.querySelector<HTMLElement>('[data-testid="row-menu-backdrop"]')!.click();
    fixture.detectChanges();

    expect(menu()).toBeNull();
    expect(host.selected).toEqual([]);
  });

  it('closes on Escape and returns focus to the trigger', () => {
    trigger().click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('moves focus between enabled items with arrow keys, skipping disabled ones', () => {
    trigger().click();
    fixture.detectChanges();
    const items = menuItems();
    items[0].focus();

    menu()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[1]);

    menu()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[3]);

    menu()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[0]);

    menu()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(items[3]);
  });

  it('opens upwards when there is no room below the trigger', () => {
    spyOn(trigger(), 'getBoundingClientRect').and.returnValue({
      top: window.innerHeight - 40,
      bottom: window.innerHeight - 4,
      left: 100,
      right: 136,
      width: 36,
      height: 36,
      x: 100,
      y: window.innerHeight - 40,
      toJSON: () => ({}),
    });
    trigger().click();
    fixture.detectChanges();

    const panel = menu()!;
    expect(panel.style.bottom).not.toBe('');
    expect(panel.style.top).toBe('');
  });
});
