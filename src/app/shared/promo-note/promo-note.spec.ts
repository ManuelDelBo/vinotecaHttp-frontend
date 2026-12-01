import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PriceSource } from '../../models/cart';
import { PromoNote } from './promo-note';

describe('PromoNote', () => {
  let fixture: ComponentFixture<PromoNote>;

  const render = (inputs: { source?: PriceSource | null; name?: string | null; detail?: string | null; discount?: number | null }) => {
    fixture = TestBed.createComponent(PromoNote);
    fixture.componentRef.setInput('source', inputs.source ?? null);
    fixture.componentRef.setInput('name', inputs.name ?? null);
    fixture.componentRef.setInput('detail', inputs.detail ?? null);
    fixture.componentRef.setInput('discountAmount', inputs.discount ?? null);
    fixture.detectChanges();

    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="promo-note"]') as HTMLElement | null;
  };

  beforeEach(() => TestBed.configureTestingModule({ imports: [PromoNote] }));

  it('shows the promotion name, its type and the discount that the backend calculated (2x1)', () => {
    const note = render({ source: 'PROMOTION', name: 'Fin de semana', detail: '2x1', discount: 10000 });

    expect(note?.textContent).toContain('Promo «Fin de semana» (2x1)');
    expect(note?.textContent).toContain('−$ 10,000.00');
  });

  it('labels a wholesale saving as "Precio mayorista"', () => {
    const note = render({ source: 'WHOLESALE', discount: 7500 });

    expect(note?.textContent).toContain('Precio mayorista');
    expect(note?.textContent).toContain('−$ 7,500.00');
  });

  it('draws nothing when there is no discount (retail, 3x2 with a single unit, historical order)', () => {
    expect(render({ source: 'RETAIL', discount: 0 })).toBeNull();
    expect(render({ source: 'PROMOTION', name: 'X', detail: '3x2', discount: 0 })).toBeNull();
    expect(render({ source: null, discount: null })).toBeNull();
    expect(render({})).toBeNull();
  });

  it('copes with a promotion that has no name or no detail', () => {
    expect(render({ source: 'PROMOTION', detail: '20 %', discount: 100 })?.textContent).toContain('Promo (20 %)');
    expect(render({ source: 'PROMOTION', name: 'Solo nombre', discount: 100 })?.textContent).toContain('Promo «Solo nombre»');
  });
});
