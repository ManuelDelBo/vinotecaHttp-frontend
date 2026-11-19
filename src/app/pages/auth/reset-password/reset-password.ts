import { Component, OnInit, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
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

@Component({
  imports: [ReactiveFormsModule, RouterLink],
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

  ngOnInit(): void {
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
      next: async () => {
        this.saving.set(false);
        await this.modal.success(
          'Contraseña actualizada',
          'Ya podés iniciar sesión con tu nueva contraseña.'
        );
        this.router.navigate(['/login']);
      },
      error: error => {
        this.saving.set(false);
        this.errorMessage.set(
          apiErrorMessage(error, 'No pudimos cambiar la contraseña. Intentá nuevamente.')
        );
      }
    });
  }
}
