import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PASSWORD_RECOVERY_ENABLED } from '../../../config/features';
import { AuthService } from '../../../services/auth.service';
import { SESSION_EXPIRED_PARAM } from '../../../interceptors/auth-interceptor';
import { ModalService } from '../../../shared/modal/modal.service';
import { RETURN_URL_PARAM, returnUrlParams, safeReturnUrl } from '../../../shared/navigation/return-url';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { notBlank } from '../../../shared/validation/user-rules';

@Component({
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  selector: 'app-login',
  styleUrl: './login.css',
  templateUrl: './login.html',
})
export class Login implements OnInit {
  loginForm!: FormGroup

  /** El enlace de recuperación se oculta hasta que exista el envío de correos. */
  readonly passwordRecoveryEnabled = PASSWORD_RECOVERY_ENABLED;

  private modal = inject(ModalService);
  private route = inject(ActivatedRoute);

  /** Página que se quería visitar antes de iniciar sesión, si la hay. */
  private get returnUrl(): string | null {
    return this.route.snapshot.queryParamMap.get(RETURN_URL_PARAM);
  }

  /** true cuando se llegó acá porque el backend rechazó la sesión anterior. */
  get sessionExpired(): boolean {
    return this.route.snapshot.queryParamMap.has(SESSION_EXPIRED_PARAM);
  }

  /** Para que el enlace a "Registrate" conserve la página de retorno. */
  get registerQueryParams(): Record<string, string> {
    return returnUrlParams(this.returnUrl);
  }

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private router: Router
  ) { }

  ngOnInit(): void {
    this.loginForm = this.fb.group({
      // Igual que el backend (@NotBlank): un usuario de solo espacios no es válido.
      username: ['', notBlank],
      password: ['', Validators.required]
    })
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return
    }

    const credenciales = this.loginForm.value

    this.authService.login(credenciales).subscribe({
      next: () => {
        this.router.navigateByUrl(safeReturnUrl(this.returnUrl));
      },
      error: (e) => {
        if (e.status === 401) {
          this.modal.error(
            'No pudimos iniciar sesión',
            'El usuario o la contraseña son incorrectos. Revisá los datos e intentá nuevamente.'
          );
        } else if (e.status === 400) {
          this.modal.error(
            'No pudimos iniciar sesión',
            'Completá tu usuario y tu contraseña e intentá nuevamente.'
          );
        } else if (e.status === 429) {
          // Límite de intentos: el backend indica cuánto falta para reintentar.
          this.modal.error(
            'Demasiados intentos',
            apiErrorMessage(e, 'Demasiados intentos fallidos. Esperá unos minutos antes de volver a intentar.')
          );
        } else {
          console.error(e);
          this.modal.error(
            'No pudimos iniciar sesión',
            'Verificá que el servidor esté funcionando e intentá nuevamente.'
          );
        }
      }
    })
  }
}
