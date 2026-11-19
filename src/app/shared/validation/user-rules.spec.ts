import { FormControl } from '@angular/forms';

import {
    USER_EMAIL_MAX_LENGTH,
    USER_NAME_MAX_LENGTH,
    USER_PASSWORD_MAX_LENGTH,
    emailValidators,
    newPasswordValidators,
    notBlank,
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
            expect(isValid('1234567', newPasswordValidators)).toBe(false);
            expect(isValid('12345678', newPasswordValidators)).toBe(true);
            expect(isValid('a'.repeat(USER_PASSWORD_MAX_LENGTH), newPasswordValidators)).toBe(true);
            expect(isValid('a'.repeat(USER_PASSWORD_MAX_LENGTH + 1), newPasswordValidators)).toBe(false);
        });

        it('rejects empty and blank passwords', () => {
            expect(isValid('', newPasswordValidators)).toBe(false);
            expect(isValid('        ', newPasswordValidators)).toBe(false);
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
        expect(new FormControl('ñ'.repeat(36), newPasswordValidators).valid).toBe(true);
        expect(new FormControl('a'.repeat(72), newPasswordValidators).valid).toBe(true);
    });
});
