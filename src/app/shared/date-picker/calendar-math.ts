/**
 * Cálculos de calendario del selector de fecha. Las fechas son texto ISO `AAAA-MM-DD` (sin hora ni zona
 * horaria) y todo se hace con aritmética en UTC, así que no hay corrimientos de un día según el huso horario.
 * Las reglas de edad no están acá: viven en `shared/validation/user-rules.ts`.
 */

export const MONTH_NAMES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
];

export const MONTH_SHORT_NAMES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** La semana empieza el lunes (como en Argentina). */
export const WEEKDAYS = [
    { short: 'L', long: 'lunes' },
    { short: 'M', long: 'martes' },
    { short: 'M', long: 'miércoles' },
    { short: 'J', long: 'jueves' },
    { short: 'V', long: 'viernes' },
    { short: 'S', long: 'sábado' },
    { short: 'D', long: 'domingo' }
];

export interface IsoParts {
    year: number;
    /** 1 a 12 */
    month: number;
    day: number;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, size = 2): string => String(value).padStart(size, '0');

export const toIso = (year: number, month: number, day: number): string => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

/** Parte la fecha, o null si no tiene el formato `AAAA-MM-DD` (no valida que el día exista). */
export const parseIso = (iso: string | null | undefined): IsoParts | null => {
    const match = iso ? ISO.exec(iso) : null;

    return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
};

export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Suma (o resta) días a una fecha. */
export const addDays = (iso: string, days: number): string => {
    const parts = parseIso(iso)!;
    const moved = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));

    return toIso(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
};

/** Lugares vacíos antes del día 1 (la semana empieza el lunes: lunes = 0, domingo = 6). */
export const leadingBlanks = (year: number, month: number): number =>
    (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;

export interface DayCell {
    day: number;
    iso: string;
}

/** Las celdas del mes: `null` para los lugares vacíos y `{ day, iso }` para cada día. Siempre semanas completas. */
export const monthCells = (year: number, month: number): (DayCell | null)[] => {
    const cells: (DayCell | null)[] = Array.from({ length: leadingBlanks(year, month) }, () => null);

    for (let day = 1; day <= daysInMonth(year, month); day++) {
        cells.push({ day, iso: toIso(year, month, day) });
    }

    while (cells.length % 7 !== 0) {
        cells.push(null);
    }

    return cells;
};

/** `1990-05-20` → `20/05/1990`. Texto vacío si no hay una fecha con formato válido. */
export const formatDisplayDate = (iso: string | null | undefined): string => {
    const parts = parseIso(iso);

    return parts ? `${pad(parts.day)}/${pad(parts.month)}/${pad(parts.year, 4)}` : '';
};

/** `1990-05-20` → `20 de mayo de 1990` (para lectores de pantalla). */
export const longDateLabel = (iso: string): string => {
    const parts = parseIso(iso);

    return parts ? `${parts.day} de ${MONTH_NAMES[parts.month - 1]} de ${parts.year}` : iso;
};
