import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { retryAfterSeconds } from '../../../shared/verification/retry-after';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { USER_EMAIL_MAX_LENGTH, emailValidators } from '../../../shared/validation/user-rules';

/** Segundos que el backend exige entre dos reenvíos (se muestra como cuenta regresiva). */
export const RESEND_INTERVAL_SECONDS = 60;

/**
 * "Revisá tu correo": se muestra después de registrarse (la cuenta queda pendiente y
 * no hay sesión) y cuando un login de una cuenta pendiente ofrece reenviar el enlace.
 * La dirección llega por el estado de la navegación (no por la URL, para no dejar
 * datos personales en el historial); si falta, se pide.
 */
@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: 'app-check-email',
  // Misma presentación que el login.
  styleUrl: '../login/login.css',
  templateUrl: './check-email.html',
})
export class CheckEmail implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);

  readonly emailMaxLength = USER_EMAIL_MAX_LENGTH;

  form = this.fb.nonNullable.group({
    email: ['', emailValidators]
  });

  /** La dirección ya se conoce (viene del registro o del login): no hace falta pedirla. */
  knownEmail = signal('');
  sending = signal(false);
  remaining = signal(0);
  message = signal('');
  errorMessage = signal('');

  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    const state = history.state as { email?: string; justSent?: boolean } | null;
    const email = typeof state?.email === 'string' ? state.email.trim() : '';

    if (email) {
      this.knownEmail.set(email);
      this.form.controls.email.setValue(email);
    }

    // Recién se envió un correo (registro): el backend exige esperar antes de reenviar.
    if (email && state?.justSent) {
      this.startCountdown(RESEND_INTERVAL_SECONDS);
    }
  }

  ngOnDestroy(): void {
    this.stopCountdown();
  }

  get canResend(): boolean {
    return !this.sending() && this.remaining() === 0;
  }

  resend(): void {
    if (!this.canResend) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.message.set('');
    this.errorMessage.set('');
    this.sending.set(true);

    this.auth.resendVerification(this.form.controls.email.value.trim()).subscribe({
      next: response => {
        this.sending.set(false);
        // La respuesta es la misma exista o no la cuenta: no revela nada.
        this.message.set(response || 'Te enviamos un nuevo enlace. Revisá también la carpeta de spam.');
        this.startCountdown(RESEND_INTERVAL_SECONDS);
      },
      error: error => {
        this.sending.set(false);

        const wait = retryAfterSeconds(error);

        if (wait !== null) {
          this.startCountdown(wait);
        }

        this.errorMessage.set(
          apiErrorMessage(error, 'No pudimos reenviar el correo. Intentá nuevamente en unos minutos.')
        );
      }
    });
  }

  private startCountdown(seconds: number): void {
    this.stopCountdown();
    this.remaining.set(seconds);

    this.timer = setInterval(() => {
      const next = this.remaining() - 1;

      if (next <= 0) {
        this.remaining.set(0);
        this.stopCountdown();
        return;
      }

      this.remaining.set(next);
    }, 1000);
  }

  private stopCountdown(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
