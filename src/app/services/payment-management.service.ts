import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';

import { API_URL } from '../config/api';
import {
    MercadoPagoCase, OperationState, PaymentAlertPage, PaymentBellData, PaymentEventPage, PaymentOperation, PaymentOperationPage, ReviewDecision
} from '../models/payment-management';

/** Revisión de transferencias y avisos internos. El backend exige PAYMENT_CONFIRM en todo. */
@Service()
export class PaymentManagementService {

    private http = inject(HttpClient);
    private url = `${API_URL}/api/payment-management`;

    /** Algo cambió desde esta pestaña (confirmación, rechazo, leído): la campanita se actualiza ya. */
    readonly changed = new Subject<void>();

    bell(): Observable<PaymentBellData> {
        return this.http.get<PaymentBellData>(`${this.url}/bell`);
    }

    markRead(notificationId: string): Observable<void> {
        return this.notify(this.http.post<void>(`${this.url}/bell/${notificationId}/read`, null));
    }

    markAllRead(): Observable<void> {
        return this.notify(this.http.post<void>(`${this.url}/bell/read-all`, null));
    }

    pending(page: number): Observable<PaymentOperationPage> {
        return this.http.get<PaymentOperationPage>(`${this.url}/pending`, { params: new HttpParams().set('page', page) });
    }

    history(state: OperationState | '', page: number): Observable<PaymentOperationPage> {
        let params = new HttpParams().set('page', page);
        if (state) params = params.set('state', state);
        return this.http.get<PaymentOperationPage>(`${this.url}/history`, { params });
    }

    events(decision: ReviewDecision | '', page: number): Observable<PaymentEventPage> {
        let params = new HttpParams().set('page', page);
        if (decision) params = params.set('decision', decision);
        return this.http.get<PaymentEventPage>(`${this.url}/events`, { params });
    }

    detail(orderId: string): Observable<PaymentOperation> {
        return this.http.get<PaymentOperation>(`${this.url}/orders/${orderId}`);
    }

    confirm(orderId: string): Observable<PaymentOperation> {
        return this.notify(this.http.post<PaymentOperation>(`${this.url}/orders/${orderId}/confirm`, null));
    }

    reject(orderId: string, reason: string): Observable<PaymentOperation> {
        return this.notify(this.http.post<PaymentOperation>(`${this.url}/orders/${orderId}/reject`, { reason }));
    }

    cases(): Observable<MercadoPagoCase[]> {
        return this.http.get<MercadoPagoCase[]>(`${this.url}/mercadopago-cases`);
    }

    /** Vuelve a consultar a Mercado Pago: una devolución hecha en su panel cierra el caso. */
    verifyCase(paymentId: string): Observable<void> {
        return this.notify(this.http.post<void>(`${this.url}/mercadopago-cases/${encodeURIComponent(paymentId)}/verify`, null));
    }

    acceptCase(paymentId: string): Observable<void> {
        return this.notify(this.http.post<void>(`${this.url}/mercadopago-cases/${encodeURIComponent(paymentId)}/accept`, null));
    }

    alerts(page: number): Observable<PaymentAlertPage> {
        return this.http.get<PaymentAlertPage>(`${this.url}/alerts`, { params: new HttpParams().set('page', page) });
    }

    /** Vuelve a consultar a Mercado Pago los pagos de un pedido: solo se aplica lo que confirme. */
    verifyOrderPayments(orderId: string): Observable<void> {
        return this.notify(this.http.post<void>(`${this.url}/orders/${orderId}/mercadopago/verify`, null));
    }

    private notify<T>(request: Observable<T>): Observable<T> {
        return request.pipe(tap(() => this.changed.next()));
    }
}
