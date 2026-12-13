import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';

import {
    MercadoPagoCase, OPERATION_STATE_LABELS, OperationState, PaymentEventPage, PaymentOperationPage, REVIEW_DECISION_LABELS, ReviewDecision
} from '../../../models/payment-management';
import { PAYMENT_METHOD_LABELS } from '../../../models/payment';
import { PaymentManagementService } from '../../../services/payment-management.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { MoneyPipe } from '../../../shared/money/money';
import { orderStatusLabel } from '../../../shared/order-summary/order-format';

@Component({
    selector: 'app-payment-management',
    imports: [DatePipe, MoneyPipe, RouterLink],
    templateUrl: './payment-management.html',
    styleUrl: './payment-management.css'
})
export class PaymentManagementPage implements OnInit, OnDestroy {
    readonly orderStatusLabel = orderStatusLabel;


    private payments = inject(PaymentManagementService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private modal = inject(ModalService);
    private request: Subscription | null = null;
    private tabChanges: Subscription | null = null;

    readonly stateLabels = OPERATION_STATE_LABELS;
    readonly historyStates: OperationState[] = ['APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'];

    readonly decisionLabels = REVIEW_DECISION_LABELS;
    readonly decisions: ReviewDecision[] = ['CONFIRMED', 'REJECTED', 'CANCELLED'];

    readonly tab = signal<'pending' | 'cases' | 'history' | 'events'>('pending');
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
        // La campanita abre directamente los cobros a revisar, también estando ya en esta pantalla.
        let first = true;
        this.tabChanges = this.route.queryParamMap.subscribe(params => {
            const cases = params.get('tab') === 'cases';
            // Al sacar el parámetro porque se eligió otra pestaña, se respeta esa elección.
            if (!first && !cases && this.tab() !== 'cases') {
                return;
            }
            first = false;
            this.tab.set(cases ? 'cases' : 'pending');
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

    showTab(tab: 'pending' | 'cases' | 'history' | 'events'): void {
        this.tab.set(tab);
        this.caseMessage.set('');
        this.load(0);

        // Fuera de los cobros la dirección no puede seguir pidiéndolos: la campanita no podría volver a abrirlos.
        if (tab !== 'cases' && this.route.snapshot.queryParamMap.has('tab')) {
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

    private resolve(found: MercadoPagoCase, action: Observable<void>, done: string): void {
        this.busy.set(found.paymentId);
        this.caseMessage.set('');
        action.subscribe({
            next: () => {
                this.busy.set(null);
                this.caseMessage.set(done);
                this.load(0);
            },
            error: (error: HttpErrorResponse) => {
                this.busy.set(null);
                this.caseMessage.set(typeof error.error === 'string' ? error.error
                    : error.error?.message ?? 'No se pudo completar la operación.');
                this.load(0);
            }
        });
    }
}
