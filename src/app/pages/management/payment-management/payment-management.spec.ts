import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';

import { PaymentManagementService } from '../../../services/payment-management.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { refresh } from '../../../testing/live-regions';
import { PaymentManagementPage } from './payment-management';

describe('PaymentManagementPage', () => {
  it('shows an earlier rejection with who, why and the state the payment has today', () => {
    const empty = { content: [], page: 0, totalPages: 0, totalElements: 0 };
    const events = vi.fn(() => of({
      ...empty,
      content: [{
        id: 1, orderId: 'o1', orderNumber: '#O1', customer: 'Cliente', amount: 100, decision: 'REJECTED',
        reason: 'Importe incorrecto', reviewer: 'Revisora Prueba', reviewedAt: '2026-01-10T11:00:00', declaredAt: null,
        currentState: 'APPROVED'
      }]
    }));
    TestBed.configureTestingModule({
      imports: [PaymentManagementPage],
      providers: [provideRouter([]), { provide: PaymentManagementService, useValue: { pending: () => of(empty), events } }]
    });
    const fixture = TestBed.createComponent(PaymentManagementPage);
    refresh(fixture);

    fixture.componentInstance.showTab('events');
    fixture.componentInstance.showDecision('REJECTED');
    refresh(fixture);

    expect(events).toHaveBeenLastCalledWith('REJECTED', 0);
    const text = (fixture.nativeElement as HTMLElement).querySelector('ul')!.textContent;
    for (const expected of ['Transferencia rechazada', 'Revisora Prueba', 'Importe incorrecto', 'Hoy: Aprobado']) {
      expect(text).toContain(expected);
    }
  });

  const found = {
    paymentId: 'PAY1', orderId: 'o1', orderNumber: '#O1', customer: 'Cliente', customerEmail: 'c@test.com',
    chargedAmount: 100, orderTotal: 100, receivedAt: '2026-01-10T11:00:00', orderStatus: 'CANCELLED',
    reason: 'Cobro recibido con el pedido cancelado.', resolution: null, canAccept: true, stockAvailable: true,
    stock: [{ product: 'Malbec', required: 2, available: 5 }]
  };

  function open(cases: unknown[], extra: Record<string, unknown> = {}, confirmed = true) {
    const empty = { content: [], page: 0, totalPages: 0, totalElements: 0 };
    const service = { pending: () => of(empty), cases: vi.fn(() => of(cases)), ...extra };
    const confirm = vi.fn(() => Promise.resolve(confirmed));
    TestBed.configureTestingModule({
      imports: [PaymentManagementPage],
      providers: [provideRouter([]), { provide: PaymentManagementService, useValue: service },
        { provide: ModalService, useValue: { confirm } }]
    });
    const fixture = TestBed.createComponent(PaymentManagementPage);
    refresh(fixture);
    fixture.componentInstance.showTab('cases');
    refresh(fixture);
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, root, service, confirm };
  }

  it('lets staff identify a charge and accept it only after confirming', async () => {
    const acceptCase = vi.fn(() => of(undefined));
    const { fixture, root, confirm } = open([found], { acceptCase });

    for (const expected of ['#O1', 'c@test.com', 'PAY1', 'pedido cancelado', 'Malbec: hacen falta 2, hay 5']) {
      expect(root.textContent).toContain(expected);
    }
    root.querySelector<HTMLButtonElement>('.accept')!.click();
    await Promise.resolve();
    refresh(fixture);

    expect(confirm).toHaveBeenCalled();
    expect(acceptCase).toHaveBeenCalledWith('PAY1');
    expect(root.textContent).toContain('quedó pagado');
  });

  it('keeps a charge without stock in review and shows why the server refused', () => {
    const verifyCase = vi.fn(() => throwError(() => ({ error: 'No pudimos consultar a Mercado Pago.' })));
    const { fixture, root } = open([{ ...found, stockAvailable: false }], { verifyCase });

    expect(root.querySelector<HTMLButtonElement>('.accept')!.disabled).toBe(true);
    expect(root.textContent).toContain('queda en revisión');
    root.querySelector<HTMLButtonElement>('.verify')!.click();
    refresh(fixture);

    expect(root.textContent).toContain('No pudimos consultar a Mercado Pago.');
  });

  it('shows the amounts, the order state and how to resolve a charge that cannot be accepted', () => {
    const { root } = open([{ ...found, canAccept: false, chargedAmount: 90, stock: [],
      reason: 'El cobro tiene una devolución que no cubre todo el importe.',
      resolution: 'No se puede aceptar: ya se devolvió una parte.' }]);

    for (const expected of ['$90', 'Esperado $100', 'Pedido: Cancelado', 'devolución que no cubre', 'ya se devolvió una parte']) {
      expect(root.textContent).toContain(expected);
    }
    expect(root.querySelector('.accept')).toBeNull();
  });

  it('offers no way to accept a charge that can only be returned', () => {
    const { root } = open([{ ...found, canAccept: false, orderStatus: 'PAID', stock: [] }]);

    expect(root.querySelector('.accept')).toBeNull();
    expect(root.querySelector('.verify')).not.toBeNull();
  });

  it('opens the charges from the bell again after another tab was chosen', async () => {
    const empty = { content: [], page: 0, totalPages: 0, totalElements: 0 };
    const service = { pending: () => of(empty), history: () => of(empty), cases: vi.fn(() => of([found])) };
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'management/payment-management', component: PaymentManagementPage }]),
        { provide: PaymentManagementService, useValue: service }]
    });
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    // La misma navegación que hace la campanita.
    const fromBell = async () => {
      await router.navigate(['/management/payment-management'], { queryParams: { tab: 'cases' } });
      harness.detectChanges();
    };
    const page = await harness.navigateByUrl('/management/payment-management?tab=cases', PaymentManagementPage);

    for (const other of ['history', 'pending'] as const) {
      page.showTab(other);
      await harness.fixture.whenStable();

      expect(page.tab()).toBe(other);
      expect(router.url).toBe('/management/payment-management');

      await fromBell();

      expect(page.tab()).toBe('cases');
      expect(harness.routeNativeElement!.textContent).toContain('#O1');
    }
  });

});
