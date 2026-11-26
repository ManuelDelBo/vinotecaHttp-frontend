import type { Mock } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Cart, CartTransferProblem } from '../../models/cart';
import { TransferDialogState } from '../../services/guest-cart-transfer';
import { GuestCartTransferDialog } from './guest-cart-transfer-dialog';

const cartOf = (...items: [string, number][]): Cart => ({
  id: 'c', userId: 'u', lastUpdated: '', totalAmount: 0, purchasable: true,
  cartItems: items.map(([id, quantity]) => ({
    id, productVariantId: id, productName: `Vino ${id}`, variantAttribute: '750 ml', quantity,
    unitPrice: 100, available: true, availability: 'AVAILABLE', availableStock: 50
  }) as Cart['cartItems'][number])
});

describe('GuestCartTransferDialog', () => {
  let fixture: ComponentFixture<GuestCartTransferDialog>;
  let element: HTMLElement;

  const open = (state: TransferDialogState) => {
    fixture = TestBed.createComponent(GuestCartTransferDialog);
    fixture.componentRef.setInput('state', state);
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  };

  const click = (selector: string) => {
    (element.querySelector(selector) as HTMLButtonElement).click();
    fixture.detectChanges();
  };

  beforeEach(() => TestBed.configureTestingModule({ imports: [GuestCartTransferDialog] }));

  describe('choosing between the two carts', () => {
    let resolve: Mock<(value: any) => void>;

    beforeEach(() => {
      resolve = vi.fn<(value: any) => void>();
      open({
        kind: 'choice',
        account: cartOf(['z', 4]),
        guest: cartOf(['a', 2], ['b', 1]),
        guestLines: [{ productVariantId: 'a', quantity: 2 }, { productVariantId: 'b', quantity: 1 }],
        resolve
      });
    });

    it('shows what each cart has and the three options', () => {
      const text = element.textContent ?? '';

      expect(text).toContain('Carrito de invitado');
      expect(text).toContain('Carrito de tu cuenta');
      expect(text).toContain('Vino a · 750 ml');
      expect(text).toContain('Vino z · 750 ml');
      expect(text).toContain('Combinar');
      expect(text).toContain('Reemplazar');
      expect(text).toContain('Conservar el carrito de mi cuenta');
    });

    it.each([
      ['combine', 'COMBINE'],
      ['replace', 'REPLACE'],
      ['keep', 'KEEP'],
      ['later', 'LATER']
    ])('"%s" resolves with %s', (choice, expected) => {
      click(`[data-choice="${choice}"]`);

      expect(resolve).toHaveBeenCalledWith(expected);
    });

    it('Escape means "decide later": it changes nothing', () => {
      element.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));

      expect(resolve).toHaveBeenCalledWith('LATER');
    });

    it('is a modal dialog with a title and a description for assistive technology', () => {
      const dialog = element.querySelector('dialog')!;

      expect(dialog.getAttribute('aria-labelledby')).toBe('transfer-dialog-title');
      expect(element.querySelector('#transfer-dialog-title')).not.toBeNull();
    });
  });

  describe('products that cannot be transferred', () => {
    const stockProblem: CartTransferProblem = {
      productVariantId: 'a', name: 'Vino a - 750 ml', reason: 'INSUFFICIENT_STOCK',
      requestedQuantity: 6, availableStock: 5, message: 'Entre tu cuenta (4) y el carrito de invitado sumarían 6 y quedan 5.'
    };
    const goneProblem: CartTransferProblem = {
      productVariantId: 'b', name: 'Vino b - 750 ml', reason: 'OUT_OF_STOCK',
      requestedQuantity: 1, availableStock: 0, message: 'No tiene stock disponible.'
    };

    let resolve: Mock<(value: any) => void>;

    const openProblems = (problems: CartTransferProblem[], lines = [
      { productVariantId: 'a', quantity: 2 }, { productVariantId: 'b', quantity: 1 }, { productVariantId: 'c', quantity: 1 }
    ]) => {
      resolve = vi.fn<(value: any) => void>();
      open({ kind: 'problems', strategy: 'COMBINE', problems, lines, resolve });
    };

    it('lists each product with the reason and says nothing was changed', () => {
      openProblems([stockProblem, goneProblem]);

      expect(element.textContent).toContain('No cambiamos nada en el carrito de tu cuenta');
      expect(element.textContent).toContain('Vino a - 750 ml');
      expect(element.textContent).toContain('sumarían 6 y quedan 5');
      expect(element.textContent).toContain('No tiene stock disponible.');
    });

    it('cannot continue until every marked product is adjusted or removed', () => {
      openProblems([stockProblem, goneProblem]);

      const retry = element.querySelector('[data-action="retry"]') as HTMLButtonElement;
      expect(retry.disabled).toBe(true);

      click('[data-action="remove"]');   // el primero: Vino a
      expect((element.querySelector('[data-action="retry"]') as HTMLButtonElement).disabled).toBe(true);
    });

    it('adjusting takes into account what the account already has (4 in the account, 5 in stock → 1)', () => {
      openProblems([stockProblem]);

      const adjust = element.querySelector('[data-action="adjust"]') as HTMLButtonElement;
      expect(adjust.textContent).toContain('Ajustar a 1');

      adjust.click();
      fixture.detectChanges();
      click('[data-action="retry"]');

      expect(resolve).toHaveBeenCalledWith({
        kind: 'retry',
        lines: [
          { productVariantId: 'a', quantity: 1 },
          { productVariantId: 'b', quantity: 1 },
          { productVariantId: 'c', quantity: 1 }
        ]
      });
    });

    it('does not offer to adjust a product with no stock: it can only be removed', () => {
      openProblems([goneProblem]);

      expect(element.querySelector('[data-action="adjust"]')).toBeNull();
      expect(element.querySelector('[data-action="remove"]')).not.toBeNull();
    });

    it('removing the problem lines enables the retry with the remaining ones', () => {
      openProblems([goneProblem]);

      click('[data-action="remove"]');
      click('[data-action="retry"]');

      expect(resolve).toHaveBeenCalledWith({
        kind: 'retry',
        lines: [{ productVariantId: 'a', quantity: 2 }, { productVariantId: 'c', quantity: 1 }]
      });
    });

    it('"Pasar solo los disponibles" is the explicit authorization to skip the rest', () => {
      openProblems([goneProblem]);

      click('[data-action="skip"]');

      expect(resolve).toHaveBeenCalledWith({ kind: 'skip' });
    });

    it('does not offer to skip when nothing would be left to transfer', () => {
      openProblems([goneProblem], [{ productVariantId: 'b', quantity: 1 }]);

      expect(element.querySelector('[data-action="skip"]')).toBeNull();
    });

    it('"Decidir más tarde" and Escape keep the guest cart as it is', () => {
      openProblems([goneProblem]);
      click('[data-action="later"]');
      expect(resolve).toHaveBeenCalledWith({ kind: 'later' });

      openProblems([goneProblem]);
      element.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
      expect(resolve).toHaveBeenCalledWith({ kind: 'later' });
    });
  });
});
