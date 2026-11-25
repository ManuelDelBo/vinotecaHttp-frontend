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

/** Mayoría de edad para crear una cuenta. Igual que `UserValidationRules.MIN_AGE` en el backend. */
export const USER_MIN_AGE = 18;
/** Fecha de nacimiento más antigua que se acepta (el backend usa el mismo límite). */
export const USER_BIRTH_DATE_MIN = '1900-01-01';

export const USER_UNDERAGE_MESSAGE = 'Debés tener al menos 18 años para crear una cuenta';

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
    birthDate: 'fecha de nacimiento',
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

// ---------------------------------------------------------------------------------------------
// Fecha de nacimiento y mayoría de edad.
//
// Las fechas se manejan como texto ISO `AAAA-MM-DD` (lo que entrega `<input type="date">`): sin
// horas ni zonas horarias, así que no hay corrimientos de un día. Es el espejo de `@AdultBirthDate`.
// ---------------------------------------------------------------------------------------------

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, size = 2): string => String(value).padStart(size, '0');

const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** La fecha de hoy (del calendario local de quien usa la pantalla) como `AAAA-MM-DD`. */
export const todayIso = (now: Date = new Date()): string =>
    `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/** true si es una fecha real del calendario (no 2001-02-30 ni 2000-13-45). */
export const isRealIsoDate = (value: string): boolean => {
    const match = ISO_DATE.exec(value);

    if (!match) {
        return false;
    }

    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

    return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth;
};

/**
 * La fecha de nacimiento más reciente que corresponde a una persona de al menos `minAge` años en `today`:
 * «hoy menos 18 años», con el día y el mes de hoy (no alcanza con restar los años). Como en
 * `LocalDate.minusYears` del backend, un 29 de febrero cae el 28 en los años que no son bisiestos.
 */
export const latestAdultBirthDate = (today: string, minAge: number = USER_MIN_AGE): string => {
    const [year, month, day] = today.split('-').map(Number);
    const cutoffYear = year - minAge;
    const cutoffDay = month === 2 && day === 29 && !isLeapYear(cutoffYear) ? 28 : day;

    return `${pad(cutoffYear, 4)}-${pad(month)}-${pad(cutoffDay)}`;
};

export type BirthDateProblem = 'required' | 'invalid' | 'future' | 'underage';

/** Motivo por el que la fecha de nacimiento no sirve, o null si es válida. */
export const birthDateProblem = (value: string | null | undefined, today: string = todayIso()): BirthDateProblem | null => {
    if (!value) {
        return 'required';
    }

    if (!isRealIsoDate(value) || value < USER_BIRTH_DATE_MIN) {
        return 'invalid';
    }

    if (value > today) {
        return 'future';
    }

    // Mayor de edad si nació en o antes de «hoy menos 18 años». Se comparan fechas completas (día y mes).
    return value > latestAdultBirthDate(today) ? 'underage' : null;
};

/** Mensajes en pantalla de cada motivo. */
export const BIRTH_DATE_MESSAGES: Record<BirthDateProblem, string> = {
    required: 'La fecha de nacimiento es obligatoria.',
    invalid: 'Ingresá una fecha de nacimiento válida.',
    future: 'La fecha de nacimiento no puede ser futura.',
    underage: USER_UNDERAGE_MESSAGE
};

/** Validador del campo. «Hoy» se lee cada vez, así que una pantalla abierta toda la noche no queda desfasada. */
export const birthDateValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
    const problem = birthDateProblem(typeof control.value === 'string' ? control.value : null);

    return problem ? { [`birthDate_${problem}`]: true } : null;
};

/**
 * Validador de grupo: la repetición debe ser igual a la contraseña. Es solo del frontend: la segunda
 * contraseña no se envía al backend (no le aporta seguridad al servidor).
 */
export const passwordsMatchValidator = (passwordKey: string, confirmationKey: string): ValidatorFn =>
    (group: AbstractControl): ValidationErrors | null =>
        group.get(passwordKey)?.value === group.get(confirmationKey)?.value ? null : { mismatch: true };
