import { DatePicker } from '../../../shared/date-picker/date-picker';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { GuestCartStore } from '../../../services/guest-cart.store';
import { RegisterRequest } from '../../../models/user';
import { ModalService } from '../../../shared/modal/modal.service';
import { RETURN_URL_PARAM, returnUrlParams } from '../../../shared/navigation/return-url';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import {
  USER_EMAIL_MAX_LENGTH,
  USER_FIELD_LABELS,
  USER_NAME_MAX_LENGTH,
  USER_NAME_MIN_LENGTH,
  USER_PASSWORD_MAX_LENGTH,
  USER_PASSWORD_MIN_LENGTH,
  emailValidators,
  BIRTH_DATE_MESSAGES,
  USER_BIRTH_DATE_MIN,
  birthDateProblem,
  birthDateValidator,
  newPasswordValidators,
  passwordsMatchValidator,
  personNameValidators,
  todayIso
} from '../../../shared/validation/user-rules';
import { PasswordToggle } from '../../../shared/password-toggle/password-toggle';

@Component({
  imports: [CommonModule, ReactiveFormsModule, RouterLink, PasswordToggle, DatePicker],
  selector: 'app-register',
  styleUrl: './register.css',
  templateUrl: './register.html',
})
export class Register implements OnInit {
  registerForm!: FormGroup;

  readonly nameMinLength = USER_NAME_MIN_LENGTH;
  readonly nameMaxLength = USER_NAME_MAX_LENGTH;
  readonly emailMaxLength = USER_EMAIL_MAX_LENGTH;
  readonly passwordMinLength = USER_PASSWORD_MIN_LENGTH;
  readonly passwordMaxLength = USER_PASSWORD_MAX_LENGTH;

  /** El selector de fecha no deja elegir días futuros ni anteriores a 1900. */
  readonly birthDateMin = USER_BIRTH_DATE_MIN;
  readonly maxBirthDate = todayIso();

  private modal = inject(ModalService);
  /** Si hay productos de invitado, se avisa que se recuperan al confirmar el correo en este navegador. */
  readonly guestCart = inject(GuestCartStore);
  private route = inject(ActivatedRoute);

  /** Página que se quería visitar antes de registrarse, si la hay. */
  private get returnUrl(): string | null {
    return this.route.snapshot.queryParamMap.get(RETURN_URL_PARAM);
  }

  /** Para que el enlace a "Iniciá sesión" conserve la página de retorno. */
  get loginQueryParams(): Record<string, string> {
    return returnUrlParams(this.returnUrl);
  }

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    // Mismas reglas que RegisterRequestDTO en el backend. El rol no se envía:
    // el registro público siempre crea una cuenta de cliente.
    this.registerForm = this.fb.group({
      name: ['', personNameValidators],
      lastName: ['', personNameValidators],
      email: ['', emailValidators],
      birthDate: ['', birthDateValidator],
      password: ['', newPasswordValidators],
      // Solo del frontend: no se envía al backend.
      confirmPassword: ['', Validators.required]
    }, { validators: passwordsMatchValidator('password', 'confirmPassword') });
  }

  /** Mensaje del motivo por el que la fecha de nacimiento no sirve (vacío si es válida o no se tocó). */
  get birthDateMessage(): string {
    const control = this.registerForm.get('birthDate');
    const problem = control?.touched ? birthDateProblem(control.value) : null;

    return problem ? BIRTH_DATE_MESSAGES[problem] : '';
  }

  /** Las dos contraseñas no coinciden (y la repetición ya se escribió o tocó). */
  get passwordsMismatch(): boolean {
    const confirmation = this.registerForm.get('confirmPassword');

    return !!confirmation?.touched
      && !confirmation.hasError('required')
      && this.registerForm.hasError('mismatch');
  }

  async onSubmit(): Promise<void> {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }

    const form = this.registerForm.value;

    const userData: RegisterRequest = {
      name: form.name.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      password: form.password,
      birthDate: form.birthDate
    };

    this.authService.register(userData).subscribe({
      next: usuario => {
        // La cuenta queda pendiente: el backend no entrega token ni inicia sesión.
        // Se pasa a "revisá tu correo"; la dirección viaja en el estado de la
        // navegación (no en la URL) y justSent activa la cuenta regresiva del reenvío.
        this.router.navigate(['/check-email'], {
          state: { email: usuario.email ?? userData.email, justSent: true, sentAt: Date.now() }
        });
      },
      error: (e) => {
        console.error(e);

        if (e.status === 409) {
          this.modal.error(
            'Email ya registrado',
            'Ese correo electrónico ya está registrado. Probá con otro o iniciá sesión.'
          );
        } else if (e.status === 429) {
          // Límite del registro por IP o por correo: el backend explica cuánto esperar.
          this.modal.error(
            'Demasiados intentos',
            apiErrorMessage(e, 'Hiciste demasiados registros. Esperá un rato antes de volver a intentar.')
          );
        } else if (e.status === 400) {
          this.modal.error(
            'Datos inválidos',
            apiErrorMessage(
              e,
              'Los datos ingresados no son válidos. Revisá el formulario e intentá nuevamente.',
              USER_FIELD_LABELS
            )
          );
        } else {
          this.modal.error(
            'No pudimos crear tu cuenta',
            'Verificá que el servidor esté funcionando e intentá nuevamente.'
          );
        }
      }
    });
  }
}
