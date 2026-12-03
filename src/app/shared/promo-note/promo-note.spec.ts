import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PriceSource } from '../../models/cart';
import { PromoNote } from './promo-note';

describe('PromoNote', () => {
  let fixture: ComponentFixture<PromoNote>;

  const render = (inputs: { source?: PriceSource | null; name?: string | null; detail?: string | null; discount?: number | null; internal?: boolean }) => {
    fixture = TestBed.createComponent(PromoNote);
    fixture.componentRef.setInput('source', inputs.source ?? null);
    fixture.componentRef.setInput('name', inputs.name ?? null);
    fixture.componentRef.setInput('detail', inputs.detail ?? null);
    fixture.componentRef.setInput('discountAmount', inputs.discount ?? null);
    fixture.componentRef.setInput('showInternalName', inputs.internal ?? false);
    fixture.detectChanges();

    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="promo-note"]') as HTMLElement | null;
  };

  beforeEach(() => TestBed.configureTestingModule({ imports: [PromoNote] }));

  describe('for the customer (default)', () => {
    it('shows a commercial label and the discount that the backend calculated, never the internal name (2x1)', () => {
      const note = render({ source: 'PROMOTION', name: 'Fin de semana', detail: '2x1', discount: 10000 });

      expect(note?.textContent).toContain('Promoción 2x1');
      expect(note?.textContent).toContain('−$10.000');
      expect(note?.textContent).not.toContain('Fin de semana');
      expect(note?.textContent).not.toContain('«');
    });

    it('says «Promoción 3x2» for a 3x2', () => {
      expect(render({ source: 'PROMOTION', name: 'Interna', detail: '3x2', discount: 100 })?.textContent).toContain('Promoción 3x2');
    });

    it.each(['20 %', '$ 5000 menos por unidad', 'Precio promocional', null])('says «Descuento aplicado» for %j, without internal names', detail => {
      const note = render({ source: 'PROMOTION', name: 'descuento vino sin ventas', detail, discount: 100 });

      expect(note?.textContent).toContain('Descuento aplicado');
      expect(note?.textContent).not.toContain('descuento vino sin ventas');
    });

    it('also hides the name when the promotion has no detail', () => {
      expect(render({ source: 'PROMOTION', name: 'Solo nombre', discount: 100 })?.textContent).not.toContain('Solo nombre');
    });
  });

  describe('for the staff of the management (showInternalName)', () => {
    it('shows the internal name with its type and the discount', () => {
      const note = render({ source: 'PROMOTION', name: 'Fin de semana', detail: '2x1', discount: 10000, internal: true });

      expect(note?.textContent).toContain('Promo «Fin de semana» (2x1)');
      expect(note?.textContent).toContain('−$10.000');
    });

    it('copes with a promotion that has no name or no detail', () => {
      expect(render({ source: 'PROMOTION', detail: '20 %', discount: 100, internal: true })?.textContent).toContain('Promo (20 %)');
      expect(render({ source: 'PROMOTION', name: 'Solo nombre', discount: 100, internal: true })?.textContent).toContain('Promo «Solo nombre»');
    });

    it('still says «Precio mayorista» for a wholesale saving and draws nothing without discount', () => {
      expect(render({ source: 'WHOLESALE', discount: 100, internal: true })?.textContent).toContain('Precio mayorista');
      expect(render({ source: 'PROMOTION', name: 'X', detail: '2x1', discount: 0, internal: true })).toBeNull();
    });
  });

  it('labels a wholesale saving as "Precio mayorista"', () => {
    const note = render({ source: 'WHOLESALE', discount: 7500 });

    expect(note?.textContent).toContain('Precio mayorista');
    expect(note?.textContent).toContain('−$7.500');
  });

  it('draws nothing when there is no discount (retail, 3x2 with a single unit, historical order)', () => {
    expect(render({ source: 'RETAIL', discount: 0 })).toBeNull();
    expect(render({ source: 'PROMOTION', name: 'X', detail: '3x2', discount: 0 })).toBeNull();
    expect(render({ source: null, discount: null })).toBeNull();
    expect(render({})).toBeNull();
  });

});
