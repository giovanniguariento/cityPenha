import { ChangeDetectionStrategy, Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_SNACK_BAR_DATA } from '@angular/material/snack-bar';

export interface ReadRewardToastData {
  points?: number;
  /** Live streak days to append (e.g. "+10 XP · 4 dias"). */
  streakDays?: number;
  /** Optional secondary line (e.g. near-miss nudge). Never opens a second snackbar. */
  subtitle?: string;
}

@Component({
  selector: 'app-read-reward-toast',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-root" data-testid="read-reward-toast">
      <span class="toast-icon" aria-hidden="true">
        <img src="assets/spark-icon.svg" alt="" width="20" height="20" />
      </span>
      <div class="text-block">
        <div class="text">
          @if (streakDays !== null) {
            <span>+{{ points }} XP</span>
            <span class="sep" aria-hidden="true">·</span>
            <span class="streak" data-testid="read-reward-streak">
              <img
                class="streak-icon"
                src="assets/lightningBolt.svg"
                alt=""
                width="14"
                height="14"
                aria-hidden="true"
                data-testid="read-reward-streak-icon"
              />
              <span data-testid="read-reward-streak-text">
                {{ streakDays }} {{ streakDays === 1 ? 'dia' : 'dias' }}
              </span>
            </span>
          } @else {
            <span>{{ label }}</span>
          }
        </div>
        @if (subtitle) {
        <div class="subtitle" data-testid="read-reward-subtitle">{{ subtitle }}</div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .toast-root {
        display: flex;
        align-items: center;
        gap: 10px;
        color: var(--text-primary, #262626);
        font-family: Lato, sans-serif;
      }
      .toast-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        width: 20px;
        height: 20px;
      }
      .toast-icon img {
        display: block;
        width: 20px;
        height: 20px;
        object-fit: contain;
      }
      .text {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
        font-weight: 600;
        font-family: Lato, sans-serif;
        line-height: 1.2;
      }
      .sep {
        font-weight: 400;
        opacity: 0.7;
      }
      .streak {
        display: flex;
        align-items: center;
        gap: 2px;
      }
      .streak-icon {
        display: block;
        width: 14px;
        height: 14px;
        flex-shrink: 0;
        object-fit: contain;
      }
      .subtitle {
        margin-top: 2px;
        font-size: 12px;
        font-weight: 500;
        line-height: 1.3;
        opacity: 0.8;
      }
    `,
  ],
})
export class ReadRewardToastComponent {
  readonly label: string;
  readonly points: number;
  readonly streakDays: number | null;
  readonly subtitle: string | null;

  constructor(@Inject(MAT_SNACK_BAR_DATA) public data: ReadRewardToastData) {
    const points = data?.points ?? 10;
    const streak = data?.streakDays;
    const subtitle = typeof data?.subtitle === 'string' ? data.subtitle.trim() : '';
    this.points = points;
    this.subtitle = subtitle || null;
    if (typeof streak === 'number' && streak > 0) {
      this.streakDays = streak;
      this.label = `+${points} XP · ${streak} ${streak === 1 ? 'dia' : 'dias'}`;
    } else {
      this.streakDays = null;
      this.label = `Você ganhou +${points} XP!`;
    }
  }
}
