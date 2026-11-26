import { Component, HostListener, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { emailValidators } from '../../../shared/validation/user-rules';
import { PASSWORD_RESET_KEY, wasPasswordResetSince } from '../../../shared/verification/email-verified-signal';

/** Lo que se guarda en el estado del historial para sobrevivir a una recarga. */
interface RecoveryState {
  email: string;
  sentAt: number;
  message: string;
}

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: 'app-forgot-password',
  // Misma presentación que el login.
  styleUrl: '../login/login.css',
  templateUrl: './forgot-password.html',
})
export class ForgotPassword {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  form = this.fb.nonNullable.group({
    email: ['', emailValidators]
  });

  sending = signal(false);
  sent = signal(false);
  errorMessage = signal('');
  /** null mientras se consulta; false si el backend la tiene apagada. */
  recoveryEnabled = signal<boolean | null>(null);

  /** La contraseña de la cuenta a la que se pidió el enlace ya se restableció (en otra pestaña). */
  passwordUpdated = signal(false);

  /** Respuesta del backend: idéntica exista o no el email. */
  confirmation = signal('');

  private sentEmail = '';
  private sentAt = 0;

  constructor() {
    this.auth.isPasswordRecoveryEnabled().subscribe(enabled => this.recoveryEnabled.set(enabled));

    // Recarga de la pantalla ya enviada: se recupera el estado en lugar de volver a mostrar el formulario.
    const saved = (history.state as { passwordRecovery?: RecoveryState } | null)?.passwordRecovery;

    if (saved && typeof saved.email === 'string' && typeof saved.sentAt === 'number') {
      this.sentEmail = saved.email;
      this.sentAt = saved.sentAt;
      this.confirmation.set(saved.message ?? '');
      this.sent.set(true);
      this.refreshPasswordUpdated();
    }
  }

  submit(): void {
    if (this.sending()) {
      return;
    }

    // Un email pegado con espacios al costado no debería rechazarse.
    const email = this.form.controls.email;
    email.setValue(email.value.trim());

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.errorMessage.set('');
    this.sending.set(true);

    this.auth.forgotPassword(email.value).subscribe({
      next: message => {
        this.sending.set(false);
        this.confirmation.set(message);
        this.sent.set(true);

        this.sentEmail = email.value;
        this.sentAt = Date.now();
        this.rememberForReload(message);
      },
      error: error => {
        this.sending.set(false);
        this.errorMessage.set(
          apiErrorMessage(error, 'No pudimos procesar la solicitud. Intentá nuevamente en unos minutos.')
        );
      }
    });
  }

  /**
   * Revisa si la contraseña de esa cuenta se restableció en otra pestaña. Solo lee la marca local que deja la
   * página del enlace: sin pedidos al backend, sin sondeos y sin iniciar sesión (la sesión la inicia la otra
   * pestaña cuando la persona presiona «Continuar»). Se dispara al volver a la pestaña y con el evento `storage`.
   */
  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  @HostListener('window:storage', ['$event'])
  refreshPasswordUpdated(event?: StorageEvent): void {
    if (this.passwordUpdated() || !this.sent() || !this.sentEmail || (event?.key && event.key !== PASSWORD_RESET_KEY)) {
      return;
    }

    if (wasPasswordResetSince(this.sentEmail, this.sentAt)) {
      this.passwordUpdated.set(true);
    }
  }

  /** «Continuar»: va al ingreso (si la otra pestaña ya dejó la sesión abierta, el ingreso lleva al inicio). */
  continueToLogin(): void {
    this.router.navigateByUrl('/login');
  }

  /** Guarda en el estado del historial lo necesario para recuperar esta pantalla si se recarga. */
  private rememberForReload(message: string): void {
    try {
      const state: RecoveryState = { email: this.sentEmail, sentAt: this.sentAt, message };
      history.replaceState({ ...(history.state ?? {}), passwordRecovery: state }, '');
    } catch {
      // Sin acceso al historial: solo se pierde la recuperación tras recargar.
    }
  }
}
