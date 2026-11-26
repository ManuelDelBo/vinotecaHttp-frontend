import { Component, OnInit, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CartService } from '../../../services/cart.service';
import { PasswordRequirements } from '../../../shared/password-requirements/password-requirements';
import { AuthService } from '../../../services/auth.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { apiErrorMessage, invalidFields } from '../../../shared/validation/api-error';
import {
  USER_PASSWORD_MAX_LENGTH,
  USER_PASSWORD_MIN_LENGTH,
  newPasswordValidators
} from '../../../shared/validation/user-rules';

export const passwordsMatch = (group: AbstractControl): ValidationErrors | null => {
  const password = group.get('newPassword')?.value;
  const confirmation = group.get('confirmPassword')?.value;

  return password === confirmation ? null : { mismatch: true };
};
import { PasswordToggle } from '../../../shared/password-toggle/password-toggle';

@Component({
  imports: [ReactiveFormsModule, RouterLink, PasswordRequirements, PasswordToggle],
  selector: 'app-reset-password',
  // Misma presentación que el login.
  styleUrl: '../login/login.css',
  templateUrl: './reset-password.html',
})
export class ResetPassword implements OnInit {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private modal = inject(ModalService);
  private cart = inject(CartService);

  readonly passwordMinLength = USER_PASSWORD_MIN_LENGTH;
  readonly passwordMaxLength = USER_PASSWORD_MAX_LENGTH;

  token = '';

  form = this.fb.nonNullable.group(
    {
      newPassword: ['', newPasswordValidators],
      confirmPassword: ['']
    },
    { validators: passwordsMatch }
  );

  saving = signal(false);
  errorMessage = signal('');
  /** null mientras se consulta; false si el backend la tiene apagada. */
  recoveryEnabled = signal<boolean | null>(null);

  ngOnInit(): void {
    this.auth.isPasswordRecoveryEnabled().subscribe(enabled => this.recoveryEnabled.set(enabled));

    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
  }

  submit(): void {
    if (this.saving() || !this.token) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.errorMessage.set('');
    this.saving.set(true);

    this.auth.resetPassword(this.token, this.form.controls.newPassword.value).subscribe({
      next: async response => {
        this.saving.set(false);

        // El cambio ya está confirmado. La sesión se inicia recién cuando la persona presiona «Continuar»:
        // el token vive solo en memoria hasta entonces (nunca se guarda antes).
        await this.modal.alert({
          title: '¡Contraseña actualizada correctamente!',
          message: 'Ya podés ingresar a tu cuenta con la nueva contraseña.',
          variant: 'success',
          confirmLabel: 'Continuar'
        });

        // Si había otra sesión abierta en este navegador, se reemplaza por la de esta cuenta.
        const hadSession = this.auth.isLoggedIn();
        this.auth.beginSession(response.token);

        if (hadSession) {
          this.cart.clearLocalState();
        }

        this.router.navigateByUrl('/');
      },
      error: error => {
        this.saving.set(false);

        // La política la valida el backend aunque alguien se saltee la pantalla.
        this.errorMessage.set(
          invalidFields(error).includes('newPassword')
            ? 'La contraseña no cumple los requisitos: mínimo 8 caracteres, al menos una letra y un número.'
            : apiErrorMessage(error, 'No pudimos cambiar la contraseña. Intentá nuevamente.')
        );
      }
    });
  }
}
