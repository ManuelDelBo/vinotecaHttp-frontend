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
/** BCrypt solo admite 72 BYTES: las letras con acento o la ñ ocupan más de uno. */
export const USER_PASSWORD_MAX_BYTES = 72;

/** Cantidad de bytes del texto codificado en UTF-8. */
export const utf8Length = (value: string): number => new TextEncoder().encode(value).length;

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

/** Rechaza textos que, en UTF-8, superan el límite de bytes de BCrypt. */
export const maxBytes = (max: number): ValidatorFn => (control: AbstractControl): ValidationErrors | null =>
    typeof control.value === 'string' && utf8Length(control.value) > max
        ? { maxBytes: { max, actual: utf8Length(control.value) } }
        : null;

/**
 * Política de las contraseñas NUEVAS: 8 a 72 caracteres, al menos una letra y un número. No exige
 * mayúsculas ni símbolos. Es el espejo de `@PasswordPolicy` en el backend: letra = cualquier letra
 * Unicode, número = 0-9. No se aplica al login (las cuentas existentes ingresan con lo que tenían).
 */
const PASSWORD_LETTER = /\p{L}/u;
const PASSWORD_NUMBER = /[0-9]/;

export const hasPasswordLetter = (value: string): boolean => PASSWORD_LETTER.test(value);
export const hasPasswordNumber = (value: string): boolean => PASSWORD_NUMBER.test(value);

export const passwordHasLetter: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
    typeof control.value === 'string' && control.value.length > 0 && !hasPasswordLetter(control.value)
        ? { passwordLetter: true }
        : null;

export const passwordHasNumber: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
    typeof control.value === 'string' && control.value.length > 0 && !hasPasswordNumber(control.value)
        ? { passwordNumber: true }
        : null;

export interface PasswordRequirement {
    id: 'length' | 'letter' | 'number';
    label: string;
    met: (value: string) => boolean;
}

/** Los requisitos que se le muestran a la persona, en el mismo orden que las validaciones. */
export const PASSWORD_REQUIREMENTS: PasswordRequirement[] = [
    { id: 'length', label: `Mínimo ${USER_PASSWORD_MIN_LENGTH} caracteres`, met: value => value.length >= USER_PASSWORD_MIN_LENGTH },
    { id: 'letter', label: 'Al menos una letra', met: hasPasswordLetter },
    { id: 'number', label: 'Al menos un número', met: hasPasswordNumber }
];

export const newPasswordValidators: ValidatorFn[] = [
    notBlank,
    Validators.minLength(USER_PASSWORD_MIN_LENGTH),
    Validators.maxLength(USER_PASSWORD_MAX_LENGTH),
    maxBytes(USER_PASSWORD_MAX_BYTES),
    passwordHasLetter,
    passwordHasNumber
];
