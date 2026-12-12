import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';

import { AuthService } from '../../services/auth.service';
import { OrderService } from '../../services/order.service';
import { ReceiptButton, receiptFileName } from './receipt-button';

const ORDER_ID = 'a1b2c3d4-0000-0000-0000-000000000000';

describe('ReceiptButton', () => {
  let fixture: ComponentFixture<ReceiptButton>;
  let download: ReturnType<typeof vi.fn>;
  let createUrl: ReturnType<typeof vi.fn>;
  let revokeUrl: ReturnType<typeof vi.fn>;
  let clicked: { name: string; href: string }[];

  const setup = async (response: Observable<Blob>, permissions: string[] = ['ORDER_READ']) => {
    download = vi.fn().mockReturnValue(response);

    await TestBed.configureTestingModule({
      imports: [ReceiptButton],
      providers: [
        { provide: OrderService, useValue: { downloadReceipt: download } },
        {
          provide: AuthService,
          useValue: { hasAnyPermission: (wanted: string[]) => wanted.some(p => permissions.includes(p)) }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ReceiptButton);
    fixture.componentRef.setInput('orderId', ORDER_ID);
    fixture.detectChanges();
  };

  const button = () => (fixture.nativeElement as HTMLElement).querySelector('button');
  const alert = () => (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent?.trim();
  const settle = async () => {
    await new Promise(resolve => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const failure = (status: number, body: string) =>
    throwError(() => new HttpErrorResponse({ status, error: new Blob([body]) }));

  beforeEach(() => {
    clicked = [];
    createUrl = vi.fn().mockReturnValue('blob:comprobante');
    revokeUrl = vi.fn();
    URL.createObjectURL = createUrl as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeUrl as unknown as typeof URL.revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ name: this.download, href: this.href });
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('names the file after the short order number', () => {
    expect(receiptFileName(ORDER_ID)).toBe('comprobante-compra-A1B2C3D4.pdf');
  });

  it('downloads the PDF with that name and releases the temporary address', async () => {
    const file = new Blob(['%PDF'], { type: 'application/pdf' });
    await setup(of(file));

    button()!.click();
    await settle();

    expect(download).toHaveBeenCalledWith(ORDER_ID);
    expect(createUrl).toHaveBeenCalledWith(file);
    expect(clicked).toEqual([{ name: 'comprobante-compra-A1B2C3D4.pdf', href: 'blob:comprobante' }]);
    expect(revokeUrl).toHaveBeenCalledWith('blob:comprobante');
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('does not ask twice while a download is in progress', async () => {
    const pending = new Subject<Blob>();
    await setup(pending);

    button()!.click();
    fixture.detectChanges();
    expect(button()!.disabled).toBe(true);
    expect(button()!.textContent).toContain('Descargando');
    fixture.componentInstance.download();

    expect(download).toHaveBeenCalledTimes(1);
  });

  it.each([
    [409, 'El comprobante está disponible solo para compras confirmadas.', 'El comprobante está disponible solo para compras confirmadas.'],
    [409, '{"message":"Compra sin confirmar"}', 'Compra sin confirmar'],
    [404, 'Order not found with ID: x', 'No encontramos ese pedido.'],
    [403, '', 'No tenés permisos para descargar este comprobante.'],
    [500, 'java.lang.IllegalStateException', 'No se pudo descargar el comprobante. Probá de nuevo.'],
    [0, '', 'No hay conexión con el servidor. Revisá tu red y probá de nuevo.']
  ])('reads a %i error that arrives as a Blob', async (status, body, message) => {
    await setup(failure(status, body));

    button()!.click();
    await settle();

    expect(alert()).toBe(message);
    expect(button()!.disabled).toBe(false);
    expect(clicked).toEqual([]);
  });

  it('forgets the error when the screen moves to another order', async () => {
    await setup(failure(404, ''));
    button()!.click();
    await settle();

    fixture.componentRef.setInput('orderId', 'ffffffff-0000-0000-0000-000000000000');
    fixture.detectChanges();

    expect(alert()).toBeUndefined();
  });

  it.each([[['ORDER_READ']], [['ORDER_READ_ALL']]])('is offered with %j', async permissions => {
    await setup(of(new Blob()), permissions);

    expect(button()).not.toBeNull();
  });

  it('is not offered without permission to read orders', async () => {
    await setup(of(new Blob()), ['PAYMENT_READ']);

    expect(button()).toBeNull();
  });
});
