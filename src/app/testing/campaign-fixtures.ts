import { Campaign } from '../models/campaign';
import { Page } from '../models/page';
import { Promotion } from '../models/promotion';

/** Datos de prueba de campañas y promociones (solo para los tests). */
export const campaignFixture = (overrides: Partial<Campaign> = {}): Campaign => ({
    id: 'c1',
    name: 'Hot Sale',
    description: 'Descuentos de verano',
    slug: 'hot-sale',
    coverImageUrl: null,
    startAt: '2026-12-01T00:00:00',
    endAt: '2026-12-31T23:59:00',
    active: true,
    status: 'ACTIVE',
    promotionCount: 1,
    sendEmailOnPublish: false,
    emailOutcome: null,
    createdAt: '2026-11-20T09:00:00',
    updatedAt: '2026-11-21T10:00:00',
    ...overrides
});

export const promotionFixture = (overrides: Partial<Promotion> = {}): Promotion => ({
    id: 'p1',
    name: '2x1 de fin de semana',
    type: 'BUY_X_PAY_Y',
    discountValue: null,
    buyQty: 2,
    payQty: 1,
    detail: '2x1',
    startAt: '2026-12-05T00:00:00',
    endAt: '2026-12-07T23:59:00',
    active: true,
    status: 'ACTIVE',
    campaignId: 'c1',
    campaignName: 'Hot Sale',
    campaignSlug: 'hot-sale',
    scopes: [],
    variants: [{ variantId: 'v1', productId: 'pr1', productName: 'Malbec', attribute: '750 ml', price: 10000, fixedPrice: null, participating: true }],
    createdAt: '2026-11-30T08:00:00',
    updatedAt: '2026-11-30T08:00:00',
    ...overrides
});

export const pageOf = <T>(items: T[], overrides: Partial<Page<T>> = {}): Page<T> => ({
    items,
    page: 0,
    size: 20,
    totalElements: items.length,
    totalPages: items.length === 0 ? 0 : 1,
    ...overrides
});

/** Error HTTP como lo recibe un `subscribe`: `status` y `error` (texto plano o JSON). */
export const httpError = (status: number, error: unknown) => ({ status, error });
