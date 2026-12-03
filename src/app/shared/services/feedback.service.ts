import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

const PANEL = 'app-feedback-snackbar';

@Injectable({
  providedIn: 'root',
})
export class FeedbackService {
  private readonly snackBar = inject(MatSnackBar);

  /** Mensagem neutra (erro ou aviso). */
  showError(message: string, durationMs = 4000): void {
    this.snackBar.open(message, 'Fechar', {
      duration: durationMs,
      panelClass: [PANEL, 'app-feedback-snackbar--error'],
      verticalPosition: 'bottom',
      horizontalPosition: 'center',
    });
  }

  /** Confirmação curta. */
  showSuccess(message: string, durationMs = 3000): void {
    this.snackBar.open(message, 'OK', {
      duration: durationMs,
      panelClass: [PANEL, 'app-feedback-snackbar--success'],
      verticalPosition: 'bottom',
      horizontalPosition: 'center',
    });
  }

  /** Aviso neutro / informativo (nunca estilizado como erro). */
  showInfo(message: string, durationMs = 4000): void {
    this.snackBar.open(message, 'OK', {
      duration: durationMs,
      panelClass: [PANEL, 'app-feedback-snackbar--info'],
      verticalPosition: 'bottom',
      horizontalPosition: 'center',
    });
  }

  /**
   * Funcionalidade ainda não disponível.
   * Pass a short feature label (e.g. "Seguir autores") for a clearer teaser toast.
   */
  showComingSoon(featureOrDuration?: string | number, durationMs = 3000): void {
    let feature: string | undefined;
    let duration = durationMs;
    if (typeof featureOrDuration === 'number') {
      duration = featureOrDuration;
    } else if (typeof featureOrDuration === 'string' && featureOrDuration.trim()) {
      feature = featureOrDuration.trim();
    }

    const message = feature
      ? `Em breve! ${feature} estará disponível em uma próxima atualização.`
      : 'Em breve! Esta funcionalidade estará disponível em uma próxima atualização.';

    this.snackBar.open(message, 'OK', {
      duration,
      panelClass: [PANEL, 'app-feedback-snackbar--success'],
      verticalPosition: 'bottom',
      horizontalPosition: 'center',
    });
  }
}
