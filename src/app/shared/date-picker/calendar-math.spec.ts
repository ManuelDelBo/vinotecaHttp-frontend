import {
    addDays,
    daysInMonth,
    formatDisplayDate,
    leadingBlanks,
    longDateLabel,
    monthCells,
    parseIso
} from './calendar-math';

describe('calendar-math', () => {
    it('formats ISO dates as DD/MM/AAAA', () => {
        expect(formatDisplayDate('1990-05-20')).toBe('20/05/1990');
        expect(formatDisplayDate('2008-01-02')).toBe('02/01/2008');
        expect(formatDisplayDate('')).toBe('');
        expect(formatDisplayDate(null)).toBe('');
        expect(formatDisplayDate('20/05/1990')).toBe('');
    });

    it('writes the long label for screen readers', () => {
        expect(longDateLabel('2008-06-15')).toBe('15 de junio de 2008');
    });

    it('parses ISO dates', () => {
        expect(parseIso('1990-05-20')).toEqual({ year: 1990, month: 5, day: 20 });
        expect(parseIso('nope')).toBeNull();
    });

    it('knows the days of each month, leap years included', () => {
        expect(daysInMonth(2024, 2)).toBe(29);
        expect(daysInMonth(2025, 2)).toBe(28);
        expect(daysInMonth(1900, 2)).toBe(28);
        expect(daysInMonth(2000, 2)).toBe(29);
        expect(daysInMonth(2026, 11)).toBe(30);
    });

    it('adds days across months and years without timezone shifts', () => {
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
        expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
        expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
        expect(addDays('2026-05-20', 7)).toBe('2026-05-27');
    });

    it('starts the week on Monday', () => {
        // 1 de junio de 2026 es lunes; 1 de noviembre de 2026 es domingo.
        expect(leadingBlanks(2026, 6)).toBe(0);
        expect(leadingBlanks(2026, 11)).toBe(6);
    });

    it('builds whole weeks with every day of the month once', () => {
        const cells = monthCells(2026, 11);
        const days = cells.filter(cell => cell !== null);

        expect(cells.length % 7).toBe(0);
        expect(days.length).toBe(30);
        expect(days[0]).toEqual({ day: 1, iso: '2026-11-01' });
        expect(days[29]).toEqual({ day: 30, iso: '2026-11-30' });
        expect(cells.slice(0, 6).every(cell => cell === null)).toBe(true);
    });
});
