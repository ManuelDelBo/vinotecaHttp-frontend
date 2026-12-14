import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';

import {
    MercadoPagoCase, mercadoPagoStatusLabel, OPERATION_STATE_LABELS, OperationState, PaymentAlert, PaymentAlertPage, PaymentEventPage, PaymentOperationPage, REVIEW_DECISION_LABELS, ReviewDecision
} from '../../../models/payment-management';
import { PAYMENT_METHOD_LABELS } from '../../../models/payment';
import { PaymentManagementService } from '../../../services/payment-management.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { MoneyPipe } from '../../../shared/money/money';
import { orderStatusLabel } from '../../../shared/order-summary/order-format';

type PaymentTab = 'pending' | 'cases' | 'alerts' | 'history' | 'events';

@Component({
    selector: 'app-payment-management',
    imports: [DatePipe, MoneyPipe, RouterLink],
    templateUrl: './payment-management.html',
    styleUrl: './payment-management.css'
})
export class PaymentManagementPage implements OnInit, OnDestroy {
    readonly orderStatusLabel = orderStatusLabel;
    readonly mpStatusLabel = mercadoPagoStatusLabel;


    private payments = inject(PaymentManagementService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private modal = inject(ModalService);
    private request: Subscription | null = null;
    private tabChanges: Subscription | null = null;
    /** La pestaña actual la pidió la dirección (un enlace de la campanita). */
    private openedFromUrl = false;

    readonly stateLabels = OPERATION_STATE_LABELS;
    readonly historyStates: OperationState[] = ['APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'];

    readonly decisionLabels = REVIEW_DECISION_LABELS;
    readonly decisions: ReviewDecision[] = ['CONFIRMED', 'REJECTED', 'CANCELLED'];

    readonly tab = signal<PaymentTab>('pending');
    readonly alerts = signal<PaymentAlertPage | null>(null);
    readonly cases = signal<MercadoPagoCase[] | null>(null);
    /** El caso sobre el que se está trabajando: sus botones esperan la respuesta. */
    readonly busy = signal<string | null>(null);
    readonly caseMessage = signal('');
    readonly decision = signal<ReviewDecision | ''>('');
    readonly events = signal<PaymentEventPage | null>(null);
    readonly filter = signal<OperationState | ''>('');
    readonly result = signal<PaymentOperationPage | null>(null);
    readonly loading = signal(true);
    readonly failed = signal(false);

    ngOnInit(): void {
        // La campanita abre directamente los cobros o las alertas, también estando ya en esta pantalla.
        let first = true;
        this.tabChanges = this.route.queryParamMap.subscribe(params => {
            const requested = params.get('tab');
            const wanted = requested === 'cases' || requested === 'alerts' ? requested : null;
            // Al sacar el parámetro porque se eligió otra pestaña, se respeta esa elección.
            if (!first && !wanted && !this.openedFromUrl) {
                return;
            }
            first = false;
            this.openedFromUrl = !!wanted;
            this.tab.set(wanted ?? 'pending');
            this.load(0);
        });
    }

    ngOnDestroy(): void {
        this.request?.unsubscribe();
        this.tabChanges?.unsubscribe();
    }

    methodLabel(method: string): string {
        return (PAYMENT_METHOD_LABELS as Record<string, string>)[method] ?? method;
    }

    showDecision(decision: string): void {
        this.decision.set(decision as ReviewDecision | '');
        this.load(0);
    }

    showTab(tab: PaymentTab): void {
        this.tab.set(tab);
        this.caseMessage.set('');
        this.load(0);

        // En otra pestaña la dirección no puede seguir pidiendo la anterior: la campanita no podría volver a abrirla.
        const requested = this.route.snapshot.queryParamMap.get('tab');
        if (requested && requested !== tab) {
            this.openedFromUrl = false;
            this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
        }
    }

    showState(state: string): void {
        this.filter.set(state as OperationState | '');
        this.load(0);
    }

    load(page: number): void {
        // Una respuesta lenta de otra pestaña no puede pisar a la actual.
        this.request?.unsubscribe();
        this.loading.set(true);
        this.failed.set(false);
        this.result.set(null);
        this.events.set(null);
        this.cases.set(null);
        this.alerts.set(null);

        if (this.tab() === 'alerts') {
            this.request = this.payments.alerts(page).subscribe({
                next: alerts => {
                    this.alerts.set(alerts);
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
            return;
        }

        if (this.tab() === 'cases') {
            this.request = this.payments.cases().subscribe({
                next: cases => {
                    this.cases.set(cases);
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
            return;
        }

        if (this.tab() === 'events') {
            this.request = this.payments.events(this.decision(), page).subscribe({
                next: events => {
                    this.events.set(events);
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
            return;
        }

        const source = this.tab() === 'pending'
            ? this.payments.pending(page)
            : this.payments.history(this.filter(), page);

        this.request = source.subscribe({
            next: result => {
                this.result.set(result);
                this.loading.set(false);
            },
            error: () => {
                this.failed.set(true);
                this.loading.set(false);
            }
        });
    }

    verify(found: MercadoPagoCase): void {
        this.resolve(found, this.payments.verifyCase(found.paymentId),
            'Consultamos a Mercado Pago. Si el caso sigue en la lista, el cobro todavía figura aprobado.');
    }

    async accept(found: MercadoPagoCase): Promise<void> {
        const reactivates = found.orderStatus === 'CANCELLED';
        const confirmed = await this.modal.confirm({
            title: 'Aceptar el cobro',
            message: reactivates
                ? `El pedido ${found.orderNumber} está cancelado. Se va a reservar el stock otra vez y quedará pagado.`
                : `El pedido ${found.orderNumber} quedará pagado con este cobro de Mercado Pago.`,
            confirmLabel: 'Aceptar cobro',
            cancelLabel: 'Cancelar'
        });
        if (confirmed) {
            this.resolve(found, this.payments.acceptCase(found.paymentId),
                `El pedido ${found.orderNumber} quedó pagado.`);
        }
    }

    verifyAlert(alert: PaymentAlert): void {
        this.run(alert.notificationId, this.payments.verifyOrderPayments(alert.orderId!),
            'Consultamos a Mercado Pago y registramos lo que informa.', this.alerts()?.page ?? 0);
    }

    dismiss(alert: PaymentAlert): void {
        this.run(alert.notificationId, this.payments.markRead(alert.notificationId),
            'La alerta quedó marcada como atendida.', this.alerts()?.page ?? 0);
    }

    private resolve(found: MercadoPagoCase, action: Observable<void>, done: string): void {
        this.run(found.paymentId, action, done, 0);
    }

    private run(key: string, action: Observable<void>, done: string, page: number): void {
        this.busy.set(key);
        this.caseMessage.set('');
        action.subscribe({
            next: () => {
                this.busy.set(null);
                this.caseMessage.set(done);
                this.load(page);
            },
            error: (error: HttpErrorResponse) => {
                this.busy.set(null);
                this.caseMessage.set(typeof error.error === 'string' ? error.error
                    : error.error?.message ?? 'No se pudo completar la operación.');
                this.load(page);
            }
        });
    }
}
