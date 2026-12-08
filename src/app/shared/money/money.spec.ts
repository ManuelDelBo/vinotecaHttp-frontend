import { compactMoney } from '../chart/chart-options';
import { formatMoney, MoneyPipe } from './money';

describe('formatMoney', () => {
    it('muestra los importes enteros con separador de miles y sin decimales', () => {
        expect(formatMoney(10000)).toBe('$10.000');
        expect(formatMoney(500)).toBe('$500');
        expect(formatMoney(1234567)).toBe('$1.234.567');
        expect(formatMoney(0)).toBe('$0');
    });

    it('muestra los centavos solo si el importe los tiene', () => {
        expect(formatMoney(7000.5)).toBe('$7.000,50');
        expect(formatMoney(99.99)).toBe('$99,99');
    });

    it('acepta texto numérico y valores vacíos sin romperse', () => {
        expect(formatMoney('10')).toBe('$10');
        expect(formatMoney(null)).toBe('$0');
        expect(formatMoney(undefined)).toBe('$0');
        expect(formatMoney(NaN)).toBe('$0');
    });

    it('pone el signo antes del símbolo en los negativos, también en los ejes de los gráficos', () => {
        expect(formatMoney(-2200)).toBe('-$2.200');
        expect(formatMoney(-4500.5)).toBe('-$4.500,50');
        expect(formatMoney('-10')).toBe('-$10');
        expect(formatMoney(-0)).toBe('$0');
        expect(formatMoney(-0.001)).toBe('$0,00');
        expect(compactMoney(-2200)).toMatch(/^-\$ 2,2/);
        expect(compactMoney(500)).toBe('$ 500');
    });

    it('el pipe usa el mismo criterio', () => {
        expect(new MoneyPipe().transform(10000)).toBe('$10.000');
    });
});
