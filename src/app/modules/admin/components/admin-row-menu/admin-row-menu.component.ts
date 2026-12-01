import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

export interface AdminRowMenuItem {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
}

interface MenuPosition {
  top: string | null;
  bottom: string | null;
  right: string;
}

const ITEM_HEIGHT_PX = 40;
const MENU_PADDING_PX = 12;
const MENU_GAP_PX = 4;

/**
 * Botão de 3 pontos com menu de ações para linhas de tabelas do admin.
 * O painel usa `position: fixed` (e não absolute) para não ser cortado pelo
 * `overflow: hidden` de `.admin-table-wrap`, e herda os tokens `--admin-*` do tema.
 */
@Component({
  selector: 'app-admin-row-menu',
  standalone: true,
  templateUrl: './admin-row-menu.component.html',
  styleUrl: './admin-row-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape()',
    '(window:resize)': 'close()',
  },
})
export class AdminRowMenuComponent {
  private readonly injector = inject(Injector);

  readonly items = input.required<AdminRowMenuItem[]>();
  readonly ariaLabel = input('Mais opções');
  readonly select = output<string>();

  readonly isOpen = signal(false);
  readonly position = signal<MenuPosition>({ top: '0px', bottom: null, right: '0px' });

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');

  toggle(event: Event): void {
    event.stopPropagation();
    if (this.isOpen()) {
      this.close();
      return;
    }
    this.open();
  }

  open(): void {
    const button = this.trigger()?.nativeElement;
    if (!button) return;

    const rect = button.getBoundingClientRect();
    const estimatedHeight = this.items().length * ITEM_HEIGHT_PX + MENU_PADDING_PX;
    const opensUp =
      rect.bottom + MENU_GAP_PX + estimatedHeight > window.innerHeight &&
      rect.top - MENU_GAP_PX - estimatedHeight >= 0;
    const right = `${Math.max(8, window.innerWidth - rect.right)}px`;

    this.position.set(
      opensUp
        ? { top: null, bottom: `${window.innerHeight - rect.top + MENU_GAP_PX}px`, right }
        : { top: `${rect.bottom + MENU_GAP_PX}px`, bottom: null, right }
    );
    this.isOpen.set(true);

    afterNextRender(
      () => this.focusItem(0),
      { injector: this.injector }
    );
  }

  close(restoreFocus = false): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    if (restoreFocus) {
      this.trigger()?.nativeElement.focus();
    }
  }

  onEscape(): void {
    this.close(true);
  }

  choose(item: AdminRowMenuItem): void {
    if (item.disabled) return;
    this.close(true);
    this.select.emit(item.id);
  }

  onMenuKeydown(event: KeyboardEvent): void {
    const buttons = this.enabledButtons();
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);

    let next = -1;
    switch (event.key) {
      case 'ArrowDown':
        next = (current + 1) % buttons.length;
        break;
      case 'ArrowUp':
        next = current <= 0 ? buttons.length - 1 : current - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = buttons.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    buttons[next].focus();
  }

  private focusItem(index: number): void {
    this.enabledButtons()[index]?.focus();
  }

  private enabledButtons(): HTMLButtonElement[] {
    const root = this.menu()?.nativeElement;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)'));
  }
}
