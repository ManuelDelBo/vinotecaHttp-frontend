/**
 * Fecha y hora LOCAL de Argentina, sin zona horaria.
 *
 * El backend guarda y devuelve las vigencias de campañas y promociones como `LocalDateTime` en hora de Argentina
 * (`AAAA-MM-DDTHH:mm:ss`, sin `Z` ni desfase). Para que una vigencia no se corra horas según la computadora de quien
 * la mire, en el frontend se trabaja SIEMPRE con esos mismos textos:
 *
 *   - nunca se usa `new Date(texto)`, `toISOString()` ni `getTimezoneOffset()` para convertirlas;
 *   - «ahora» se obtiene con la zona `America/Argentina/Buenos_Aires` (`nowInArgentina`), no con la de la computadora;
 *   - los textos se comparan como texto (con el mismo formato, el orden alfabético es el cronológico).
 *
 * Formatos: valor del selector `AAAA-MM-DDTHH:mm`; valor del backend `AAAA-MM-DDTHH:mm:ss`.
 */

export const ARGENTINA_TIME_ZONE = 'America/Argentina/Buenos_Aires';

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{2}):(\d{2})$/;

export interface LocalDateTimeParts {
    /** `AAAA-MM-DD` */
    date: string;
    /** `HH:mm` */
    time: string;
    /** Segundos, 0 a 59. */
    seconds: number;
}

const isRealDate = (year: number, month: number, day: number): boolean => {
    const date = new Date(Date.UTC(year, month - 1, day));

    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

/** Separa un texto de fecha y hora local, o devuelve null si no es una fecha y hora real. */
export function parseLocalDateTime(value: string | null | undefined): LocalDateTimeParts | null {
    const match = typeof value === 'string' ? LOCAL_DATE_TIME.exec(value.trim()) : null;

    if (!match) {
        return null;
    }

    const [, year, month, day, hour, minute, second] = match;
    const seconds = second === undefined ? 0 : Number(second);

    if (!isRealDate(Number(year), Number(month), Number(day)) || Number(hour) > 23 || Number(minute) > 59 || seconds > 59) {
        return null;
    }

    return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}`, seconds };
}

export const isIsoDate = (value: string | null | undefined): boolean => {
    const match = typeof value === 'string' ? ISO_DATE.exec(value) : null;

    return !!match && isRealDate(Number(match[1]), Number(match[2]), Number(match[3]));
};

export const isTime = (value: string | null | undefined): boolean => {
    const match = typeof value === 'string' ? TIME.exec(value) : null;

    return !!match && Number(match[1]) <= 23 && Number(match[2]) <= 59;
};

/** Valor del selector (`AAAA-MM-DDTHH:mm`) a partir de una fecha y una hora; vacío si alguna falta o no es válida. */
export function joinLocalDateTime(date: string | null | undefined, time: string | null | undefined): string {
    return isIsoDate(date) && isTime(time) ? `${date}T${time}` : '';
}

/** Lo que muestra el selector (`AAAA-MM-DDTHH:mm`) a partir de lo que devuelve el backend; vacío si no es válido. */
export function toPickerValue(value: string | null | undefined): string {
    const parts = parseLocalDateTime(value);

    return parts ? `${parts.date}T${parts.time}` : '';
}

/**
 * Lo que se envía al backend (`AAAA-MM-DDTHH:mm:ss`) a partir del valor del selector. Sin conversión de zona: es el mismo
 * reloj de pared que eligió la persona. Devuelve vacío si no es una fecha y hora real.
 */
export function toBackendDateTime(value: string | null | undefined): string {
    const parts = parseLocalDateTime(value);

    return parts ? `${parts.date}T${parts.time}:${String(parts.seconds).padStart(2, '0')}` : '';
}

/** Normaliza lo que devuelve el backend (puede traer fracciones de segundo) a `AAAA-MM-DDTHH:mm:ss`. */
export const fromBackendDateTime = (value: string | null | undefined): string => toBackendDateTime(value);

/** `DD/MM/AAAA HH:mm`, o vacío si no es una fecha y hora válida. */
export function formatLocalDateTime(value: string | null | undefined): string {
    const parts = parseLocalDateTime(value);

    if (!parts) {
        return '';
    }

    const [year, month, day] = parts.date.split('-');

    return `${day}/${month}/${year} ${parts.time}`;
}

/** `DD/MM/AAAA`, o vacío. */
export function formatLocalDate(value: string | null | undefined): string {
    const parts = parseLocalDateTime(value);

    if (!parts) {
        return '';
    }

    const [year, month, day] = parts.date.split('-');

    return `${day}/${month}/${year}`;
}

/** Fecha y hora actuales en Argentina (`AAAA-MM-DDTHH:mm`), sin depender de la zona de la computadora. */
export function nowInArgentina(now: Date = new Date()): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: ARGENTINA_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(now);

    const pick = (type: string): string => parts.find(part => part.type === type)?.value ?? '';

    return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}`;
}

/** Hoy en Argentina (`AAAA-MM-DD`). */
export const todayInArgentina = (now: Date = new Date()): string => nowInArgentina(now).slice(0, 10);

/** Compara dos fechas y horas locales: negativo si `a` es anterior, 0 si son iguales y positivo si es posterior. */
export function compareLocalDateTime(a: string, b: string): number {
    const left = toBackendDateTime(a);
    const right = toBackendDateTime(b);

    return left < right ? -1 : left > right ? 1 : 0;
}

/** Problemas que puede tener una vigencia. */
export type PeriodProblem =
    | 'START_REQUIRED'
    | 'END_REQUIRED'
    | 'START_INVALID'
    | 'END_INVALID'
    | 'END_NOT_AFTER_START'
    | 'END_IN_PAST'
    | 'OUTSIDE_PARENT';

export interface PeriodOptions {
    /** «Ahora» (`AAAA-MM-DDTHH:mm`); por defecto, la hora actual en Argentina. */
    now?: string;
    /** Si se indica, el fin debe ser posterior a «ahora» (como exige el backend al crear). */
    requireFutureEnd?: boolean;
    /** Vigencia de la campaña que contiene a la promoción: la promoción no puede salirse de ella. */
    within?: { startAt: string; endAt: string } | null;
}

/**
 * Misma regla que el backend para una vigencia: fechas reales, fin posterior al inicio, fin futuro (al crear o al
 * cambiar las fechas) y, para una promoción de campaña, dentro de la vigencia de la campaña (bordes incluidos).
 * Devuelve el primer problema o null. El backend sigue siendo quien decide.
 */
export function periodProblem(startAt: string | null | undefined, endAt: string | null | undefined,
                              options: PeriodOptions = {}): PeriodProblem | null {
    if (!startAt) {
        return 'START_REQUIRED';
    }
    if (!endAt) {
        return 'END_REQUIRED';
    }
    if (!parseLocalDateTime(startAt)) {
        return 'START_INVALID';
    }
    if (!parseLocalDateTime(endAt)) {
        return 'END_INVALID';
    }
    if (compareLocalDateTime(endAt, startAt) <= 0) {
        return 'END_NOT_AFTER_START';
    }

    if (options.requireFutureEnd) {
        const now = options.now ?? nowInArgentina();

        if (compareLocalDateTime(endAt, now) <= 0) {
            return 'END_IN_PAST';
        }
    }

    const within = options.within;

    if (within && (compareLocalDateTime(startAt, within.startAt) < 0 || compareLocalDateTime(endAt, within.endAt) > 0)) {
        return 'OUTSIDE_PARENT';
    }

    return null;
}

/** Mensaje en español para un problema de vigencia. */
export function periodProblemMessage(problem: PeriodProblem): string {
    switch (problem) {
        case 'START_REQUIRED': return 'Elegí la fecha y hora de inicio.';
        case 'END_REQUIRED': return 'Elegí la fecha y hora de fin.';
        case 'START_INVALID': return 'La fecha y hora de inicio no son válidas.';
        case 'END_INVALID': return 'La fecha y hora de fin no son válidas.';
        case 'END_NOT_AFTER_START': return 'El fin tiene que ser posterior al inicio.';
        case 'END_IN_PAST': return 'El fin tiene que ser una fecha y hora futura.';
        case 'OUTSIDE_PARENT': return 'La vigencia tiene que estar dentro de la de la campaña.';
    }
}
