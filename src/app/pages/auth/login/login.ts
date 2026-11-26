import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { SESSION_EXPIRED_PARAM } from '../../../interceptors/auth-interceptor';
import { ModalService } from '../../../shared/modal/modal.service';
import { RETURN_URL_PARAM, returnUrlParams, safeReturnUrl } from '../../../shared/navigation/return-url';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { notBlank } from '../../../shared/validation/user-rules';
import { isEmailNotVerified } from '../../../shared/verification/retry-after';
import { EMAIL_VERIFIED_KEY, wasVerifiedSince } from '../../../shared/verification/email-verified-signal';
import { PasswordToggle } from '../../../shared/password-toggle/password-toggle';

@Component({
  imports: [CommonModule, ReactiveFormsModule, RouterLink, PasswordToggle],
  selector: 'app-login',
  styleUrl: './login.css',
  templateUrl: './login.html',
})
export class Login implements OnInit {
  loginForm!: FormGroup

  /** Cuenta que intentó ingresar sin haber confirmado su correo (se ofrece el reenvío). */
  unverifiedEmail = signal('');
  resending = signal(false);
  resendMessage = signal('');
  resendError = signal('');

  /** El correo de la cuenta pendiente se confirmó en otra pestaña mientras este login seguía abierto. */
  emailConfirmed = signal(false);

  /** Momento en que apareció el aviso de cuenta pendiente: solo cuentan confirmaciones posteriores. */
  private noticeSince = 0;

  /** El enlace de recuperación solo se muestra si el backend la tiene habilitada. */
  passwordRecoveryEnabled = signal(false);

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
    this.authService.isPasswordRecoveryEnabled().subscribe(enabled => this.passwordRecoveryEnabled.set(enabled));

    this.loginForm = this.fb.group({
      // Igual que el backend (@NotBlank): un usuario de solo espacios no es válido.
      username: ['', notBlank],
      password: ['', Validators.required]
    })
  }

  /**
   * Revisa si la cuenta del aviso confirmó su correo en otra pestaña. Solo lee la marca local:
   * no hay pedidos al backend ni sondeos. Se dispara al volver a la pestaña y ante el evento
   * `storage` de la otra. No inicia sesión: la persona ingresa con el botón de siempre.
   */
  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  @HostListener('window:storage', ['$event'])
  checkEmailConfirmed(event?: StorageEvent): void {
    const email = this.unverifiedEmail();

    if (!email || (event?.key && event.key !== EMAIL_VERIFIED_KEY)) {
      return;
    }

    if (wasVerifiedSince(email, this.noticeSince)) {
      this.unverifiedEmail.set('');
      this.resendMessage.set('');
      this.resendError.set('');
      this.emailConfirmed.set(true);
    }
  }

  /** Pide un enlace nuevo para la cuenta pendiente (misma respuesta exista o no la cuenta). */
  resendVerification(): void {
    const email = this.unverifiedEmail();

    if (!email || this.resending()) {
      return;
    }

    this.resendMessage.set('');
    this.resendError.set('');
    this.resending.set(true);

    this.authService.resendVerification(email).subscribe({
      next: message => {
        this.resending.set(false);
        this.resendMessage.set(message || 'Te enviamos un nuevo enlace. Revisá también la carpeta de spam.');
      },
      error: error => {
        this.resending.set(false);

        // El 429 trae en el texto cuánto falta para poder reenviar.
        this.resendError.set(
          apiErrorMessage(error, 'No pudimos reenviar el correo. Intentá nuevamente en unos minutos.')
        );
      }
    });
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return
    }

    const credenciales = this.loginForm.value

    this.unverifiedEmail.set('');
    this.emailConfirmed.set(false);
    this.resendMessage.set('');
    this.resendError.set('');

    this.authService.login(credenciales).subscribe({
      next: () => {
        this.router.navigateByUrl(safeReturnUrl(this.returnUrl));
      },
      error: (e) => {
        if (isEmailNotVerified(e)) {
          // Contraseña correcta pero correo sin confirmar: se explica y se ofrece reenviar.
          this.noticeSince = Date.now();
          this.unverifiedEmail.set(String(credenciales.username).trim());
        } else if (e.status === 401) {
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
