import { FormControl } from '@angular/forms';

import {
    PASSWORD_REQUIREMENTS,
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
