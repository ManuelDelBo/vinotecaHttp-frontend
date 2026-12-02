import { FormControl } from '@angular/forms';

import { campaignPublicPath, coverProblem, COVER_MAX_BYTES, slugify, slugValidator } from './campaign-rules';

describe('campaign rules', () => {
    describe('slugify (same transformation as the backend)', () => {
        it('lowercases, removes accents and joins with hyphens', () => {
            expect(slugify('Fin de Semana Ñandú!')).toBe('fin-de-semana-nandu');
            expect(slugify('  --Hot Sale 2026--  ')).toBe('hot-sale-2026');
            expect(slugify('Black   &&   Friday')).toBe('black-friday');
        });

        it('gives an empty text when nothing is usable', () => {
            expect(slugify('¡¿?!')).toBe('');
            expect(slugify('')).toBe('');
        });

        it('never exceeds 120 characters', () => {
            expect(slugify('a'.repeat(300))).toHaveLength(120);
        });
    });

    describe('slugValidator', () => {
        const check = (value: string) => slugValidator(new FormControl(value));

        it('accepts an empty slug (the backend generates it) and valid ones', () => {
            expect(check('')).toBeNull();
            expect(check('   ')).toBeNull();
            expect(check('hot-sale-2026')).toBeNull();
            expect(check('a')).toBeNull();
        });

        it.each(['Hot-Sale', 'hot sale', '-hot', 'hot-', 'hot--sale', 'ñandú', 'hot_sale', 'hot/sale'])('rejects %s', value => {
            expect(check(value)).toEqual({ slugFormat: true });
        });

        it('rejects a slug longer than 120', () => {
            expect(check('a'.repeat(121))).toEqual({ slugLength: true });
        });
    });

    describe('coverProblem', () => {
        const file = (name: string, size = 1000, type = 'image/png') => ({ name, size, type });

        it('accepts JPG, PNG and WEBP up to 5 MB', () => {
            expect(coverProblem(file('a.jpg', 10, 'image/jpeg'))).toBeNull();
            expect(coverProblem(file('a.JPEG', 10, 'image/jpeg'))).toBeNull();
            expect(coverProblem(file('a.png'))).toBeNull();
            expect(coverProblem(file('a.webp', 10, 'image/webp'))).toBeNull();
            expect(coverProblem(file('a.png', COVER_MAX_BYTES))).toBeNull();
        });

        it('rejects other formats, empty and oversized files', () => {
            expect(coverProblem(file('a.gif', 10, 'image/gif'))).toContain('JPG, PNG o WEBP');
            expect(coverProblem(file('a.pdf', 10, 'application/pdf'))).toContain('JPG, PNG o WEBP');
            expect(coverProblem(file('sin-extension'))).toContain('JPG, PNG o WEBP');
            expect(coverProblem(file('a.png', 0))).toContain('vacío');
            expect(coverProblem(file('a.png', COVER_MAX_BYTES + 1))).toContain('5 MB');
            expect(coverProblem(null)).toContain('Elegí');
        });
    });

    it('builds the public path of a campaign', () => {
        expect(campaignPublicPath('hot-sale')).toBe('/campaigns/hot-sale');
    });
});
