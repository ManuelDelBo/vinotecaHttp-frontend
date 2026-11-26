import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { CartService } from '../../../services/cart.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { isEmailAlreadyVerified } from '../../../shared/verification/retry-after';

/** Espera antes de llevar al inicio, para alcanzar a leer el mensaje de éxito. */
export const REDIRECT_DELAY_MS = 2500;

/**
 * Destino del enlace del correo: `/verify-email?token=…`.
 *
 * El token NO se consume al abrir la página sino al apretar el botón: los
 * escáneres de enlaces de los clientes de correo hacen GET sobre las URLs y
 * gastarían el token antes que la persona. Es pública (sin guestOnlyGuard): una
 * persona con sesión también confirma así un cambio de correo.
 */
@Component({
  imports: [RouterLink],
  selector: 'app-verify-email',
  // Misma presentación que el login.
  styleUrl: '../login/login.css',
  templateUrl: './verify-email.html',
})
export class VerifyEmail implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private cart = inject(CartService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  token = '';

  confirming = signal(false);
  confirmed = signal(false);

  /** El enlace es de una cuenta que ya confirmó su correo: no se activa de nuevo ni se inicia sesión. */
  alreadyConfirmed = signal(false);
  errorMessage = signal('');

  private redirectTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
  }

  ngOnDestroy(): void {
    if (this.redirectTimer !== null) {
      clearTimeout(this.redirectTimer);
    }
  }

  confirm(): void {
    if (this.confirming() || this.confirmed() || this.alreadyConfirmed() || !this.token) {
      return;
    }

    // Si había otra sesión abierta, la verificación la reemplaza por la de esta cuenta.
    const previousSession = this.auth.isLoggedIn();

    this.errorMessage.set('');
    this.confirming.set(true);

    this.auth.verifyEmail(this.token).subscribe({
      next: () => {
        this.confirming.set(false);
        this.confirmed.set(true);

        if (previousSession) {
          this.cart.clearLocalState();
        }

        this.redirectTimer = setTimeout(() => this.goHome(), REDIRECT_DELAY_MS);
      },
      error: error => {
        this.confirming.set(false);

        if (isEmailAlreadyVerified(error)) {
          // 409 EMAIL_ALREADY_VERIFIED: no es un error. No cambia nada ni inicia sesión.
          this.alreadyConfirmed.set(true);
          return;
        }

        this.errorMessage.set(
          apiErrorMessage(error, 'No pudimos confirmar tu correo. Pedí un enlace nuevo e intentá nuevamente.')
        );
      }
    });
  }

  goHome(): void {
    if (this.redirectTimer !== null) {
      clearTimeout(this.redirectTimer);
      this.redirectTimer = null;
    }

    this.router.navigateByUrl('/');
  }
}
