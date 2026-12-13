import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable } from 'rxjs';

import { MercadoPagoCheckout, Payment, PaymentRequest, TransferInstructions } from '../models/payment';
import { API_URL } from '../config/api';

@Service()
export class PaymentService {

    private http = inject(HttpClient);
    private url = `${API_URL}/api/payments`;

    private mapPayment(payment: any): Payment {
        return {
            id: payment.externalId,
            orderId: payment.orderExternalId,
            paymentMethod: payment.paymentMethod,
            amount: payment.amount,
            status: payment.status,
            createdAt: payment.createdAt,
            transferDeclaredAt: payment.transferDeclaredAt ?? null,
            rejectionReason: payment.rejectionReason ?? null
        };
    }

    pay(request: PaymentRequest): Observable<Payment> {
        return this.http.post<any>(`${this.url}/pay`, request).pipe(
            map(payment => this.mapPayment(payment))
        );
    }

    getTransferInstructions(orderId: string): Observable<TransferInstructions> {
        return this.http.get<TransferInstructions>(`${this.url}/order/${orderId}/transfer`);
    }

    declareTransfer(orderId: string): Observable<Payment> {
        return this.http.post<any>(`${this.url}/order/${orderId}/transfer/declare`, null).pipe(
            map(payment => this.mapPayment(payment))
        );
    }

    cancelTransfer(orderId: string): Observable<Payment> {
        return this.http.post<any>(`${this.url}/order/${orderId}/transfer/cancel`, null).pipe(
            map(payment => this.mapPayment(payment))
        );
    }

    /** Pide el enlace de Checkout Pro. No aprueba nada: el pago solo lo confirma el backend. */
    createMercadoPagoCheckout(orderId: string): Observable<MercadoPagoCheckout> {
        return this.http.post<MercadoPagoCheckout>(`${this.url}/order/${orderId}/mercadopago/checkout`, null);
    }

    /** Pide al backend que consulte a Mercado Pago. No confirma nada: el estado se lee después del pedido y del pago. */
    syncMercadoPago(orderId: string): Observable<{ inProgress: boolean }> {
        return this.http.post<{ inProgress: boolean }>(`${this.url}/order/${orderId}/mercadopago/sync`, null);
    }

    getByOrder(orderId: string): Observable<Payment> {
        return this.http.get<any>(`${this.url}/order/${orderId}`).pipe(
            map(payment => this.mapPayment(payment))
        );
    }
}
