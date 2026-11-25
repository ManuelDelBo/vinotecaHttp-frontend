import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { ToastHost } from './toast-host';
import { ToastService } from './toast.service';

@Component({ template: '<p>carrito</p>' })
class CartPage { }

@Component({ imports: [ToastHost], template: '<p>detalle</p><app-toast-host />' })
class DetailPage { }

describe('ToastHost', () => {
  let harness: RouterTestingHarness;
  let toast: ToastService;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([
        { path: 'products/:id', component: DetailPage },
        { path: 'cart', component: CartPage }
      ])]
    });

    harness = await RouterTestingHarness.create('/products/1');
    toast = TestBed.inject(ToastService);
    element = harness.routeNativeElement as HTMLElement;
  });

  const show = () => {
    toast.show({
      message: 'Agregaste "Malbec Reserva · 750 ml" al carrito',
      detail: '2 unidades',
      action: { label: 'Ir al carrito', routerLink: '/cart' },
      duration: 0
    });
    harness.detectChanges();
  };

  it('announces the toast politely, with its message, detail and the «Ir al carrito» button', () => {
    show();

    expect(element.querySelector('.toast-region')?.getAttribute('aria-live')).toBe('polite');
    expect(element.querySelector('.toast')?.getAttribute('role')).toBe('status');
    expect(element.querySelector('.toast-message')?.textContent).toContain('Malbec Reserva');
    expect(element.querySelector('.toast-detail')?.textContent).toContain('2 unidades');

    const action = element.querySelector('.toast-action') as HTMLAnchorElement;
    expect(action.textContent?.trim()).toBe('Ir al carrito');
    expect(action.getAttribute('href')).toBe('/cart');
  });

  it('does not redirect on its own: the person stays on the page', () => {
    show();

    expect(TestBed.inject(Router).url).toBe('/products/1');
  });

  it('goes to the cart only when the button is pressed, and then closes', async () => {
    show();

    (element.querySelector('.toast-action') as HTMLAnchorElement).click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/cart');
    expect(toast.toasts()).toHaveLength(0);
  });

  it('can be closed with the close button, with an accessible name', () => {
    show();

    const close = element.querySelector('.toast-close') as HTMLButtonElement;
    expect(close.getAttribute('aria-label')).toBe('Cerrar notificación');

    close.click();
    harness.detectChanges();

    expect(element.querySelector('.toast')).toBeNull();
  });

  it('pauses the countdown while it has the pointer over it', () => {
    const pause = vi.spyOn(toast, 'pause');
    const resume = vi.spyOn(toast, 'resume');
    show();

    const card = element.querySelector('.toast') as HTMLElement;
    card.dispatchEvent(new Event('mouseenter'));
    card.dispatchEvent(new Event('mouseleave'));

    expect(pause).toHaveBeenCalled();
    expect(resume).toHaveBeenCalled();
  });
});
