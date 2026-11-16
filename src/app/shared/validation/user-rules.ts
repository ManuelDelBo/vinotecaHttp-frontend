import { AbstractControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';

/**
 * Reglas de validación de datos de usuario.
 *
 * Son el espejo de UserValidationRules en el backend: si cambia un límite,
 * hay que cambiarlo en los dos lados.
 */

export const USER_NAME_MIN_LENGTH = 2;
export const USER_NAME_MAX_LENGTH = 100;

export const USER_EMAIL_MAX_LENGTH = 255;

export const USER_PASSWORD_MIN_LENGTH = 8;
export const USER_PASSWORD_MAX_LENGTH = 72;

/** Mismo patrón que UserValidationRules.EMAIL_REGEX. */
export const USER_EMAIL_PATTERN = /^[a-zA-Z0-9_!#$%&'*+/=?`{|}~^.-]+@[a-zA-Z0-9.-]+$/;

/** Nombres legibles de los campos, para mostrar los errores 400 del backend. */
export const USER_FIELD_LABELS: Record<string, string> = {
    name: 'nombre',
    lastName: 'apellido',
    email: 'correo electrónico',
    password: 'contraseña',
    username: 'usuario',
    role: 'rol'
};

/** Como `required`, pero rechaza también los textos que solo tienen espacios. */
export const notBlank: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
    return typeof control.value === 'string' && control.value.trim().length > 0
        ? null
        : { required: true };
};

export const personNameValidators: ValidatorFn[] = [
    notBlank,
    Validators.minLength(USER_NAME_MIN_LENGTH),
    Validators.maxLength(USER_NAME_MAX_LENGTH)
];

export const emailValidators: ValidatorFn[] = [
    notBlank,
    Validators.email,
    Validators.pattern(USER_EMAIL_PATTERN),
    Validators.maxLength(USER_EMAIL_MAX_LENGTH)
];

export const newPasswordValidators: ValidatorFn[] = [
    notBlank,
    Validators.minLength(USER_PASSWORD_MIN_LENGTH),
    Validators.maxLength(USER_PASSWORD_MAX_LENGTH)
];
