import { Component, input } from '@angular/core';
import { PASSWORD_REQUIREMENTS } from '../validation/user-rules';

/**
 * Lista de requisitos de la contraseña nueva. Se ve desde el principio y va marcando cuáles se cumplen
 * mientras la persona escribe. Usa las mismas reglas que las validaciones del formulario
 * (`PASSWORD_REQUIREMENTS` en user-rules.ts) y el backend las repite en `@PasswordPolicy`.
 */
@Component({
  selector: 'app-password-requirements',
  templateUrl: './password-requirements.html',
  styleUrl: './password-requirements.css',
})
export class PasswordRequirements {
  /** Lo que se escribió hasta ahora en el campo de la contraseña nueva. */
  readonly value = input('');

  readonly requirements = PASSWORD_REQUIREMENTS;
}
