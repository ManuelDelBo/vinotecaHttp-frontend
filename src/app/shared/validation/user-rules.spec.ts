import { FormControl, FormGroup } from '@angular/forms';

import {
    BIRTH_DATE_MESSAGES,
    PASSWORD_REQUIREMENTS,
    birthDateProblem,
    birthDateValidator,
    isRealIsoDate,
    latestAdultBirthDate,
    passwordsMatchValidator,
    todayIso,
    USER_UNDERAGE_MESSAGE,
    USER_EMAIL_MAX_LENGTH,
    USER_NAME_MAX_LENGTH,
    USER_PASSWORD_MAX_LENGTH,
    emailValidators,
    hasPasswordLetter,
    hasPasswordNumber,
    newPasswordValidators,
    notBlank,
    passwordHasLetter,
    passwordHasNumber,
    personNameValidators,
    utf8Length
} from './user-rules';

// Los mismos casos borde que AuthControllerValidationTest y
// UserDtoValidationTest en el backend.
describe('user validation rules', () => {
    const isValid = (value: unknown, validators: any) =>
        new FormControl(value, validators).valid;

    describe('notBlank', () => {
        it('rejects empty, blank and non-string values', () => {
            expect(isValid('', notBlank)).toBe(false);
            expect(isValid('   ', notBlank)).toBe(false);
            expect(isValid(null, notBlank)).toBe(false);
        });

        it('accepts text with content', () => {
            expect(isValid(' Ana ', notBlank)).toBe(true);
        });
    });

    describe('person name', () => {
        it('requires between 2 and 100 characters', () => {
            expect(isValid('A', personNameValidators)).toBe(false);
            expect(isValid('Al', personNameValidators)).toBe(true);
            expect(isValid('a'.repeat(USER_NAME_MAX_LENGTH), personNameValidators)).toBe(true);
            expect(isValid('a'.repeat(USER_NAME_MAX_LENGTH + 1), personNameValidators)).toBe(false);
        });

        it('rejects blank names', () => {
            expect(isValid('   ', personNameValidators)).toBe(false);
        });
    });

    describe('email', () => {
        it.each([
            'ana@test.com',
            'ana.lopez@gmail.com',
            'ana_lopez-2@sub.dominio.com.ar'
        ])('accepts %s', email => {
            expect(isValid(email, emailValidators)).toBe(true);
        });

        it.each(['', 'ana.test.com', 'ana lopez@test.com', '@test.com', 'ana@'])(
            'rejects "%s"',
            email => {
                expect(isValid(email, emailValidators)).toBe(false);
            }
        );

        it('rejects addresses longer than the backend limit', () => {
            const tooLong = 'a'.repeat(USER_EMAIL_MAX_LENGTH - 8) + '@test.com';

            expect(isValid(tooLong, emailValidators)).toBe(false);
        });
    });

    describe('new password', () => {
        it('requires between 8 and 72 characters', () => {
            expect(isValid('abcdef1', newPasswordValidators)).toBe(false);
            expect(isValid('abcdefg1', newPasswordValidators)).toBe(true);
            expect(isValid('a1'.repeat(USER_PASSWORD_MAX_LENGTH / 2), newPasswordValidators)).toBe(true);
            expect(isValid('a1'.repeat(USER_PASSWORD_MAX_LENGTH / 2) + 'b', newPasswordValidators)).toBe(false);
        });

        it('rejects empty and blank passwords', () => {
            expect(isValid('', newPasswordValidators)).toBe(false);
            expect(isValid('        ', newPasswordValidators)).toBe(false);
        });

        it('requires at least one letter and one number (same policy as the backend)', () => {
            expect(isValid('sololetrasaqui', newPasswordValidators)).toBe(false);
            expect(isValid('1234567890', newPasswordValidators)).toBe(false);
            expect(isValid('12345678!?', newPasswordValidators)).toBe(false);
            expect(isValid('clave1234', newPasswordValidators)).toBe(true);
        });

        it('does not require uppercase or symbols, and accepts accented letters', () => {
            expect(isValid('todominuscula1', newPasswordValidators)).toBe(true);
            expect(isValid('contraseña1', newPasswordValidators)).toBe(true);
            expect(isValid('ñandú1234', newPasswordValidators)).toBe(true);
        });

        it('counts only 0-9 as numbers, like the backend', () => {
            expect(hasPasswordNumber('abcdefgh٣٤٥')).toBe(false);
            expect(hasPasswordNumber('abcdefgh１２')).toBe(false);
            expect(hasPasswordNumber('abcdefgh5')).toBe(true);
            expect(hasPasswordLetter('12345678')).toBe(false);
        });

        it('reports which requirement fails', () => {
            const control = (value: string) => new FormControl(value);

            expect(passwordHasLetter(control('12345678'))).toEqual({ passwordLetter: true });
            expect(passwordHasNumber(control('abcdefgh'))).toEqual({ passwordNumber: true });
            expect(passwordHasLetter(control('abc123'))).toBeNull();
        });

        it('lists the three requirements the screen shows, in order', () => {
            expect(PASSWORD_REQUIREMENTS.map(requirement => requirement.id)).toEqual(['length', 'letter', 'number']);
            expect(PASSWORD_REQUIREMENTS.map(requirement => requirement.met('abcdefg1'))).toEqual([true, true, true]);
            expect(PASSWORD_REQUIREMENTS.map(requirement => requirement.met('abc'))).toEqual([false, true, false]);
        });
    });
});

describe('password byte limit (BCrypt)', () => {
    it('counts UTF-8 bytes, not characters', () => {
        expect(utf8Length('abc')).toBe(3);
        expect(utf8Length('ñ')).toBe(2);
    });

    it('rejects a short text whose bytes exceed 72', () => {
        // 40 caracteres, 80 bytes.
        const control = new FormControl('ñ'.repeat(40), newPasswordValidators);

        expect(control.hasError('maxBytes')).toBe(true);
        expect(control.hasError('maxlength')).toBe(false);
    });

    it('accepts multibyte text up to exactly 72 bytes', () => {
        expect(new FormControl('ñ'.repeat(35) + '1', newPasswordValidators).valid).toBe(true);
        expect(new FormControl('a'.repeat(71) + '1', newPasswordValidators).valid).toBe(true);
    });
});

describe('birth date and legal age', () => {
    const TODAY = '2026-06-15';

    it('accepts a person who turns exactly 18 today and rejects who turns 18 tomorrow', () => {
        expect(birthDateProblem('2008-06-15', TODAY)).toBeNull();
        expect(birthDateProblem('2008-06-16', TODAY)).toBe('underage');
        expect(birthDateProblem('2008-06-14', TODAY)).toBeNull();
    });

    it('does not just subtract the years: the month and the day decide', () => {
        // 2026 - 2008 = 18, pero nació en diciembre: todavía tiene 17.
        expect(birthDateProblem('2008-12-31', TODAY)).toBe('underage');
        expect(birthDateProblem('2008-01-01', TODAY)).toBeNull();
    });

    it('rejects a 17 year old and accepts 18 or older', () => {
        expect(birthDateProblem('2009-06-15', TODAY)).toBe('underage');
        expect(birthDateProblem('1990-05-20', TODAY)).toBeNull();
        expect(birthDateProblem('1950-01-01', TODAY)).toBeNull();
    });

    it('rejects future dates', () => {
        expect(birthDateProblem('2026-06-16', TODAY)).toBe('future');
        expect(birthDateProblem('2040-01-01', TODAY)).toBe('future');
    });

    it('requires the date and rejects invalid ones', () => {
        expect(birthDateProblem('', TODAY)).toBe('required');
        expect(birthDateProblem(null, TODAY)).toBe('required');
        expect(birthDateProblem('2000-13-45', TODAY)).toBe('invalid');
        expect(birthDateProblem('2001-02-30', TODAY)).toBe('invalid');
        expect(birthDateProblem('31/12/1990', TODAY)).toBe('invalid');
        expect(birthDateProblem('1899-12-31', TODAY)).toBe('invalid');
        expect(birthDateProblem('1900-01-01', TODAY)).toBeNull();
    });

    it('treats leap days like the backend: adult from March 1 in non-leap years', () => {
        expect(isRealIsoDate('2008-02-29')).toBe(true);
        expect(isRealIsoDate('2009-02-29')).toBe(false);
        expect(birthDateProblem('2008-02-29', '2026-02-28')).toBe('underage');
        expect(birthDateProblem('2008-02-29', '2026-03-01')).toBeNull();
        expect(birthDateProblem('2008-02-29', '2028-02-29')).toBeNull();
        // «Hoy menos 18 años» cuando hoy es 29-2: el 28 si ese año no es bisiesto.
        expect(latestAdultBirthDate('2028-02-29')).toBe('2010-02-28');
        expect(latestAdultBirthDate('2026-06-15')).toBe('2008-06-15');
    });

    it('uses the clear underage message', () => {
        expect(BIRTH_DATE_MESSAGES.underage).toBe('Debés tener al menos 18 años para crear una cuenta');
        expect(USER_UNDERAGE_MESSAGE).toBe('Debés tener al menos 18 años para crear una cuenta');
    });

    it('formats today with the local calendar parts', () => {
        expect(todayIso(new Date(2026, 5, 5))).toBe('2026-06-05');
        expect(todayIso(new Date(2026, 11, 31))).toBe('2026-12-31');
    });

    describe('validator', () => {
        const errors = (value: string) => new FormControl(value, birthDateValidator).errors;

        it('flags each problem with its own error', () => {
            expect(errors('')).toEqual({ birthDate_required: true });
            expect(errors('2999-01-01')).toEqual({ birthDate_future: true });
            expect(errors(todayIso())).toEqual({ birthDate_underage: true });
            expect(errors('1990-05-20')).toBeNull();
        });
    });
});

describe('password confirmation validator', () => {
    const group = (password: string, confirmation: string) => {
        const form = new FormGroup({ password: new FormControl(password), confirm: new FormControl(confirmation) },
            { validators: passwordsMatchValidator('password', 'confirm') });
        return form.errors;
    };

    it('passes when both are equal and fails when they differ', () => {
        expect(group('clave1234', 'clave1234')).toBeNull();
        expect(group('clave1234', 'clave12345')).toEqual({ mismatch: true });
        expect(group('clave1234', 'Clave1234')).toEqual({ mismatch: true });
        expect(group('clave1234', '')).toEqual({ mismatch: true });
    });
});
