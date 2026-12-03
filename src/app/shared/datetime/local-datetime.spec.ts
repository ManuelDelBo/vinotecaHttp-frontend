import {
    compareLocalDateTime,
    formatLocalDate,
    formatLocalDateTime,
    fromBackendDateTime,
    isIsoDate,
    isTime,
    joinLocalDateTime,
    nowInArgentina,
    parseLocalDateTime,
    periodProblem,
    periodProblemMessage,
    todayInArgentina,
    toBackendDateTime,
    toPickerValue
} from './local-datetime';

describe('local date and time (Argentina)', () => {
    describe('parseLocalDateTime', () => {
        it('reads the backend format, with or without seconds and fractions', () => {
            expect(parseLocalDateTime('2026-12-01T10:30:15')).toEqual({ date: '2026-12-01', time: '10:30', seconds: 15 });
            expect(parseLocalDateTime('2026-12-01T10:30')).toEqual({ date: '2026-12-01', time: '10:30', seconds: 0 });
            expect(parseLocalDateTime('2026-12-01T10:30:15.123456')?.seconds).toBe(15);
            expect(parseLocalDateTime('2026-12-01 10:30:00')?.time).toBe('10:30');
        });

        it.each([
            '', 'hola', '2026-13-01T10:00', '2026-02-30T10:00', '2026-12-01T24:00', '2026-12-01T10:60',
            '2026-12-01T10:00Z', '2026-12-01T10:00:00+03:00', '2026-12-01'
        ])('rejects %s', value => {
            expect(parseLocalDateTime(value)).toBeNull();
        });

        it('rejects null and undefined', () => {
            expect(parseLocalDateTime(null)).toBeNull();
            expect(parseLocalDateTime(undefined)).toBeNull();
        });

        it('accepts the last day of a leap year and rejects it otherwise', () => {
            expect(parseLocalDateTime('2028-02-29T00:00')).not.toBeNull();
            expect(parseLocalDateTime('2027-02-29T00:00')).toBeNull();
        });
    });

    describe('picker and backend values', () => {
        it('joins a date and a time without changing the clock', () => {
            expect(joinLocalDateTime('2026-12-01', '23:59')).toBe('2026-12-01T23:59');
            expect(joinLocalDateTime('2026-12-01', '')).toBe('');
            expect(joinLocalDateTime('', '10:00')).toBe('');
            expect(joinLocalDateTime('2026-12-01', '25:00')).toBe('');
        });

        it('sends the same wall clock the person chose, adding only the seconds', () => {
            expect(toBackendDateTime('2026-12-01T00:00')).toBe('2026-12-01T00:00:00');
            expect(toBackendDateTime('2026-12-31T23:59')).toBe('2026-12-31T23:59:00');
            expect(toBackendDateTime('')).toBe('');
            expect(toBackendDateTime('basura')).toBe('');
        });

        it('has no zone marker or offset in what it sends', () => {
            expect(toBackendDateTime('2026-07-01T03:00')).not.toMatch(/Z|[+-]\d{2}:\d{2}$/);
        });

        it('drops fractions coming from the backend', () => {
            expect(fromBackendDateTime('2026-12-01T10:30:15.987654')).toBe('2026-12-01T10:30:15');
            expect(toPickerValue('2026-12-01T10:30:15.987654')).toBe('2026-12-01T10:30');
            expect(toPickerValue(null)).toBe('');
        });

        it('round-trips the wall clock regardless of the computer time zone', () => {
            const original = '2026-03-08T02:30:00';

            expect(toBackendDateTime(toPickerValue(original))).toBe(original);
        });
    });

    describe('display', () => {
        it('shows DD/MM/AAAA HH:mm', () => {
            expect(formatLocalDateTime('2026-12-01T09:05:00')).toBe('01/12/2026 09:05');
            expect(formatLocalDate('2026-12-01T09:05:00')).toBe('01/12/2026');
            expect(formatLocalDateTime('x')).toBe('');
            expect(formatLocalDate(null)).toBe('');
        });
    });

    describe('Argentina clock', () => {
        it('uses UTC-3 whatever the computer zone is', () => {
            expect(nowInArgentina(new Date('2026-12-01T13:00:00Z'))).toBe('2026-12-01T10:00');
            expect(nowInArgentina(new Date('2026-07-01T00:00:00Z'))).toBe('2026-06-30T21:00');
        });

        it('rolls the day back after midnight UTC', () => {
            expect(nowInArgentina(new Date('2026-12-01T02:30:00Z'))).toBe('2026-11-30T23:30');
            expect(todayInArgentina(new Date('2026-12-01T02:30:00Z'))).toBe('2026-11-30');
        });

        it('shows midnight as 00:00 (never 24:00)', () => {
            expect(nowInArgentina(new Date('2026-12-01T03:00:00Z'))).toBe('2026-12-01T00:00');
        });
    });

    describe('validators', () => {
        it('knows real dates and times', () => {
            expect(isIsoDate('2026-02-28')).toBe(true);
            expect(isIsoDate('2026-02-30')).toBe(false);
            expect(isTime('00:00')).toBe(true);
            expect(isTime('24:00')).toBe(false);
        });

        it('compares as chronology', () => {
            expect(compareLocalDateTime('2026-12-01T10:00', '2026-12-01T10:00:00')).toBe(0);
            expect(compareLocalDateTime('2026-12-01T09:59', '2026-12-01T10:00')).toBeLessThan(0);
            expect(compareLocalDateTime('2027-01-01T00:00', '2026-12-31T23:59')).toBeGreaterThan(0);
        });
    });

    describe('periodProblem', () => {
        const now = '2026-12-01T10:00';

        it('asks for both dates', () => {
            expect(periodProblem('', '2026-12-05T00:00')).toBe('START_REQUIRED');
            expect(periodProblem('2026-12-02T00:00', '')).toBe('END_REQUIRED');
            expect(periodProblem('hola', '2026-12-05T00:00')).toBe('START_INVALID');
            expect(periodProblem('2026-12-02T00:00', 'hola')).toBe('END_INVALID');
        });

        it('needs the end to be after the start', () => {
            expect(periodProblem('2026-12-02T10:00', '2026-12-02T10:00')).toBe('END_NOT_AFTER_START');
            expect(periodProblem('2026-12-03T10:00', '2026-12-02T10:00')).toBe('END_NOT_AFTER_START');
            expect(periodProblem('2026-12-02T10:00', '2026-12-02T10:01')).toBeNull();
        });

        it('needs a future end only when asked to', () => {
            expect(periodProblem('2026-11-01T00:00', '2026-11-30T00:00', { now })).toBeNull();
            expect(periodProblem('2026-11-01T00:00', '2026-11-30T00:00', { now, requireFutureEnd: true })).toBe('END_IN_PAST');
            expect(periodProblem('2026-11-01T00:00', '2026-12-01T10:00', { now, requireFutureEnd: true })).toBe('END_IN_PAST');
            expect(periodProblem('2026-11-01T00:00', '2026-12-01T10:01', { now, requireFutureEnd: true })).toBeNull();
        });

        it('keeps a promotion inside its campaign, borders included', () => {
            const campaign = { startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00' };

            expect(periodProblem('2026-12-01T00:00', '2026-12-31T23:59', { within: campaign })).toBeNull();
            expect(periodProblem('2026-11-30T23:59', '2026-12-10T00:00', { within: campaign })).toBe('OUTSIDE_PARENT');
            expect(periodProblem('2026-12-05T00:00', '2027-01-01T00:00', { within: campaign })).toBe('OUTSIDE_PARENT');
            expect(periodProblem('2026-12-05T00:00', '2027-01-01T00:00', { within: null })).toBeNull();
        });

        it('has a message for every problem', () => {
            for (const problem of ['START_REQUIRED', 'END_REQUIRED', 'START_INVALID', 'END_INVALID',
                'END_NOT_AFTER_START', 'END_IN_PAST', 'OUTSIDE_PARENT'] as const) {
                expect(periodProblemMessage(problem).length).toBeGreaterThan(5);
            }
        });
    });
});
