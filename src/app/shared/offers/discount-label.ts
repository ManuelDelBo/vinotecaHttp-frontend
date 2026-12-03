import { PriceSource } from '../../models/cart';

/**
 * Cómo se nombra, para el cliente, el descuento de una línea: «Promoción 2x1», «Descuento aplicado» o «Precio mayorista».
 * Nunca el nombre interno de la promoción. El texto sale del detalle que arma el backend («2x1», «3x2»...); solo las
 * promociones por cantidad lo muestran, el resto es simplemente un descuento. No calcula ningún importe.
 */
export function discountLabel(line: {
    priceSource?: PriceSource | null;
    promotionDetail?: string | null;
    discountAmount?: number | null;
}): string | null {
    if ((line.discountAmount ?? 0) <= 0) {
        return null;
    }

    if (line.priceSource === 'WHOLESALE') {
        return 'Precio mayorista';
    }

    const detail = line.promotionDetail?.trim() ?? '';

    return line.priceSource === 'PROMOTION' && /^\d+\s*x\s*\d+$/i.test(detail)
        ? `Promoción ${detail.replace(/\s+/g, '')}`
        : 'Descuento aplicado';
}
