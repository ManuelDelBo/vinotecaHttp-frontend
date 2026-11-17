import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { emailValidators } from '../../../shared/validation/user-rules';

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

  form = this.fb.nonNullable.group({
    email: ['', emailValidators]
  });

  sending = signal(false);
  sent = signal(false);
  errorMessage = signal('');
  /** Respuesta del backend: idéntica exista o no el email. */
  confirmation = signal('');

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
      },
      error: error => {
        this.sending.set(false);
        this.errorMessage.set(
          apiErrorMessage(error, 'No pudimos procesar la solicitud. Intentá nuevamente en unos minutos.')
        );
      }
    });
  }
}
