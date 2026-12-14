import type { OrderFilters } from '../pages/orders/order-list/order-filters';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
    CancellationReason, CheckoutRequest, DeliveryType, Order, OrderStatus, OrderSummary, PaymentReviewState
} from '../models/order';
import { PriceSource } from '../models/cart';
import { OrderItem } from '../models/order-item';
import { API_URL } from '../config/api';
import { Page, PageRequest } from '../models/page';
import { BackendPage, fromBackendPage, pageParams } from '../shared/pagination/page-utils';
import { SKIP_FORBIDDEN_NOTICE } from '../interceptors/auth-interceptor';

export interface CheckoutOutcome {
    order: Order;
    replayed: boolean;
}

/** Paginación más los filtros que tengan valor. */
function listParams({ search, from, to, order, ...request }: Partial<PageRequest> & OrderFilters) {
    const filters = Object.fromEntries(Object.entries({ search, from, to, order }).filter(([, value]) => !!value));

    return { ...pageParams(request), ...filters as Record<string, string> };
}

/**
 * Cómo responde el backend: los identificadores llegan como `externalId` (y `...ExternalId`) y se traducen a `id`
 * solo acá, en `mapOrder`, `mapItem` y `mapSummary`. Lo opcional puede faltar en pedidos anteriores al desglose.
 */
interface OrderItemResponse {
    externalId: string;
    orderExternalId: string;
    productVariantExternalId: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    originalUnitPrice?: number | null;
    originalTotal?: number | null;
    discountAmount?: number | null;
    priceSource?: PriceSource | null;
    promotionName?: string | null;
    promotionDetail?: string | null;
    productName?: string | null;
    variantAttribute?: string | null;
}

interface OrderResponse {
    externalId: string;
    userExternalId: string;
    addressExternalId?: string | null;
    total: number;
    itemsOriginalTotal?: number | null;
    promotionsDiscountTotal?: number | null;
    createdAt: string;
    status: OrderStatus;
    deliveryType: DeliveryType;
    items?: OrderItemResponse[] | null;
    customerName?: string | null;
    expiresAt?: string | null;
    cancellationReason?: CancellationReason | null;
    cancelledAt?: string | null;
    paymentReview?: PaymentReviewState | null;
    deliveryStreet?: string | null;
    deliveryStreetNumber?: string | null;
    deliveryFloor?: string | null;
    deliveryApartmentNumber?: string | null;
    deliveryCity?: string | null;
    deliveryZipCode?: string | null;
}

interface OrderSummaryResponse {
    externalId: string;
    total: number;
    status: OrderStatus;
    createdAt: string;
    customerName?: string | null;
    expiresAt?: string | null;
    paymentReview?: PaymentReviewState | null;
}

@Service()
export class OrderService {

    private http = inject(HttpClient);
    private url = `${API_URL}/api/orders`;
    private checkoutUrl = `${API_URL}/api/carts/checkout`;

    private mapItem(item: OrderItemResponse): OrderItem {
        return {
            id: item.externalId,
            orderId: item.orderExternalId,
            productVariantId: item.productVariantExternalId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            subtotal: item.subtotal,
            originalUnitPrice: item.originalUnitPrice ?? null,
            originalTotal: item.originalTotal ?? null,
            discountAmount: item.discountAmount ?? null,
            priceSource: item.priceSource ?? null,
            promotionName: item.promotionName ?? null,
            promotionDetail: item.promotionDetail ?? null,
            productName: item.productName ?? null,
            variantAttribute: item.variantAttribute ?? null
        };
    }

    private mapOrder(order: OrderResponse): Order {
        return {
            id: order.externalId,
            userId: order.userExternalId,
            addressId: order.addressExternalId ?? null,
            total: order.total,
            itemsOriginalTotal: order.itemsOriginalTotal ?? null,
            promotionsDiscountTotal: order.promotionsDiscountTotal ?? null,
            createdAt: order.createdAt,
            status: order.status,
            deliveryType: order.deliveryType,
            items: (order.items ?? []).map(item => this.mapItem(item)),
            customerName: order.customerName ?? null,
            expiresAt: order.expiresAt ?? null,
            cancellationReason: order.cancellationReason ?? null,
            cancelledAt: order.cancelledAt ?? null,
            paymentReview: order.paymentReview ?? null,
            delivery: order.deliveryStreet
                ? {
                    street: order.deliveryStreet,
                    streetNumber: order.deliveryStreetNumber ?? '',
                    floor: order.deliveryFloor ?? null,
                    apartmentNumber: order.deliveryApartmentNumber ?? null,
                    city: order.deliveryCity ?? '',
                    zipCode: order.deliveryZipCode ?? ''
                }
                : null
        };
    }

    private mapSummary(order: OrderSummaryResponse): OrderSummary {
        return {
            id: order.externalId,
            total: order.total,
            status: order.status,
            createdAt: order.createdAt,
            customerName: order.customerName ?? null,
            expiresAt: order.expiresAt ?? null,
            paymentReview: order.paymentReview ?? null
        };
    }

    /**
     * Convierte el carrito del usuario autenticado en una orden.
     * El backend recibe deliveryType y addressId como query params y
     * exige el header Idempotency-Key.
     */
    checkout(request: CheckoutRequest, idempotencyKey: string, expectedTotal?: number): Observable<CheckoutOutcome> {
        let params = new HttpParams().set('deliveryType', request.deliveryType);

        // Total que el cliente está viendo: si cambió (por ejemplo, venció una promoción) el backend no crea el pedido
        // y responde 409 CHECKOUT_PRICE_CHANGED. No forma parte de la clave de idempotencia.
        if (expectedTotal !== undefined) {
            params = params.set('expectedTotal', expectedTotal.toFixed(2));
        }

        if (request.addressId) {
            params = params.set('addressId', request.addressId);
        }

        return this.http.post<OrderResponse>(this.checkoutUrl, null, {
            headers: { 'Idempotency-Key': idempotencyKey },
            params,
            observe: 'response'
        }).pipe(
            map(response => ({
                order: this.mapOrder(response.body as OrderResponse),
                replayed: response.status === 200
            }))
        );
    }

    getMyOrders(request: Partial<PageRequest> = {}): Observable<Page<OrderSummary>> {
        return this.http.get<BackendPage<OrderSummaryResponse>>(`${this.url}/user`, { params: pageParams(request) }).pipe(
            map(body => fromBackendPage(body, order => this.mapSummary(order)))
        );
    }

    /**
     * Pedidos del cliente pendientes de pago y todavía dentro del plazo, con
     * su detalle completo, del más reciente al más antiguo.
     */
    getMyPendingOrders(): Observable<Order[]> {
        return this.http.get<OrderResponse[]>(`${this.url}/user/pending`).pipe(
            map(orders => orders.map(order => this.mapOrder(order)))
        );
    }

    getOrderById(id: string): Observable<Order> {
        return this.http.get<OrderResponse>(`${this.url}/${id}`).pipe(
            map(order => this.mapOrder(order))
        );
    }

    getAllOrders(request: Partial<PageRequest> & OrderFilters = {}): Observable<Page<OrderSummary>> {
        return this.http.get<BackendPage<OrderSummaryResponse>>(`${this.url}/admin`, { params: listParams(request) }).pipe(
            map(body => fromBackendPage(body, order => this.mapSummary(order)))
        );
    }

    getAdminOrderById(id: string): Observable<Order> {
        return this.http.get<OrderResponse>(`${this.url}/admin/${id}`).pipe(
            map(order => this.mapOrder(order))
        );
    }

    getOrdersByUser(userExternalId: string, request: Partial<PageRequest> & OrderFilters = {}): Observable<Page<OrderSummary>> {
        return this.http.get<BackendPage<OrderSummaryResponse>>(`${this.url}/admin/user/${userExternalId}`, { params: listParams(request) }).pipe(
            map(body => fromBackendPage(body, order => this.mapSummary(order)))
        );
    }

    /** PDF de una compra confirmada. El 403 lo explica el botón: sin el aviso general. */
    downloadReceipt(id: string): Observable<Blob> {
        return this.http.get(`${this.url}/${id}/receipt`, {
            responseType: 'blob',
            context: new HttpContext().set(SKIP_FORBIDDEN_NOTICE, true)
        });
    }

    /** `reason` solo lo usa el personal: queda en el historial de revisión del pago. */
    cancelOrder(id: string, reason?: string): Observable<void> {
        return this.http.post<void>(`${this.url}/${id}/cancel`, reason ? { reason } : null);
    }
}
