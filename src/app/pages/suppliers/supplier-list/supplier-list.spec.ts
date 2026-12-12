import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SupplierService } from '../../../services/supplier.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { SupplierList } from './supplier-list';

const item = (id: string) => ({ id, name: 'Item ' + id, contact: 'c', active: true });

describe('SupplierList', () => {
  let fixture: ComponentFixture<SupplierList>;
  let component: any;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let modal: { confirm: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      getSuppliers: vi.fn().mockReturnValue(of([item('1'), item('2')])),
      getInactiveSuppliers: vi.fn().mockReturnValue(of([item('9')])),
      getRelatedProductCount: vi.fn().mockReturnValue(of({ count: 0 })),
      deleteSupplier: vi.fn().mockReturnValue(of(void 0)),
      activateSupplier: vi.fn().mockReturnValue(of(void 0))
    };
    modal = { confirm: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [SupplierList],
      providers: [
        provideRouter([]),
        { provide: SupplierService, useValue: service },
        { provide: ModalService, useValue: modal }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SupplierList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('shows the list one page at a time (first, last and after removals)', () => {
    component.suppliers.set(Array.from({ length: 45 }, (_, i) => item(String(i))));
    fixture.detectChanges();
    const cards = () => fixture.nativeElement.querySelectorAll('[data-testid="admin-row"]').length;

    expect(cards()).toBe(20);

    component.activePage.set(2);
    fixture.detectChanges();
    expect(cards()).toBe(5);

    // Si la última página queda vacía, se muestra la anterior.
    component.suppliers.update((list: unknown[]) => list.slice(0, 40));
    fixture.detectChanges();
    expect(component.activeView().page).toBe(1);

    component.changeSize(50);
    fixture.detectChanges();
    expect(cards()).toBe(40);
  });

  it('loads the active items', () => {
    expect(component.suppliers().length).toBe(2);
  });

  it('deletes an item without products after the confirmation, and keeps the success message', async () => {
    component.requestDelete(item('1'));
    await fixture.whenStable();

    expect(modal.confirm).toHaveBeenCalled();
    expect(service['deleteSupplier']).toHaveBeenCalledWith('1');
    expect(component.mensaje()).toContain('eliminad');
    // La lista se recargo y el aviso sigue visible.
    expect(service['getSuppliers']).toHaveBeenCalledTimes(2);
  });

  it('does nothing when the confirmation is cancelled', async () => {
    modal.confirm.mockResolvedValue(false);

    component.requestDelete(item('1'));
    await fixture.whenStable();

    expect(service['deleteSupplier']).not.toHaveBeenCalled();
  });

  it('asks for a cascade confirmation when the item has products', async () => {
    service['getRelatedProductCount'].mockReturnValue(of({ count: 3 }));

    component.requestDelete(item('1'));
    await fixture.whenStable();

    expect(modal.confirm).not.toHaveBeenCalled();
    expect(component.pendingDeletion()).toEqual({ id: '1', name: 'Item 1', count: 3 });
    expect(service['deleteSupplier']).not.toHaveBeenCalled();

    component.confirmCascadeDelete();

    expect(service['deleteSupplier']).toHaveBeenCalledWith('1');
    expect(component.mensaje()).toContain('desactivaron');
    expect(component.pendingDeletion()).toBeNull();
  });

  it('shows the reason given by the backend when the deletion fails', async () => {
    service['deleteSupplier'].mockReturnValue(throwError(() => ({ status: 409, error: 'No se puede eliminar.' })));

    component.requestDelete(item('1'));
    await fixture.whenStable();

    expect(component.mensaje()).toBe('No se puede eliminar.');
  });

  it('reports a failure checking the related products', () => {
    service['getRelatedProductCount'].mockReturnValue(throwError(() => ({ status: 500 })));

    component.requestDelete(item('1'));

    expect(component.mensaje()).toContain('No se pudo verificar');
    expect(component.checkingDeletion()).toBe(false);
  });

  it('shows the inactive items and reactivates one', async () => {
    component.toggleInactiveSuppliers();
    expect(component.mostrarInactivos()).toBe(true);
    expect(component.inactiveSuppliers().length).toBe(1);

    await component.activateSupplier('9');

    expect(service['activateSupplier']).toHaveBeenCalledWith('9');
    expect(component.mensaje()).toContain('activad');
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const names = () => Array.from(page().querySelectorAll('[data-testid="admin-row"] strong')).map(e => e.textContent);
  const type = (value: string) => {
    const input = page().querySelector<HTMLInputElement>('#name-search')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const toggle = () => {
    page().querySelector<HTMLButtonElement>('[data-testid="toggle-inactive"]')!.click();
    fixture.detectChanges();
  };

  it('searches by part of the name, ignoring case and accents, from the first page', () => {
    component.suppliers.set([
      ...Array.from({ length: 25 }, (_, i) => item(String(i))),
      { id: 'x', name: 'Viña Ángel', contact: 'item', active: true }
    ]);
    component.activePage.set(1);
    fixture.detectChanges();

    type('VINA ang');

    expect(component.activePage()).toBe(0);
    expect(names()).toEqual(['Viña Ángel']);

    type('item');
    expect(component.activeView().totalElements).toBe(25);

    type('zzz');
    expect(names()).toEqual([]);
    expect(page().querySelector('[data-testid="no-results"]')?.textContent).toContain('zzz');
  });

  it('switches between active and inactive items in a single list', () => {
    expect(names()).toEqual(['Item 1', 'Item 2']);

    toggle();
    expect(names()).toEqual(['Item 9']);
    expect(page().querySelectorAll('ul.name-rows')).toHaveLength(1);
    expect(page().querySelector('[aria-label="Reactivar Item 9"]')).not.toBeNull();
    expect(page().querySelector('[aria-label^="Eliminar"]')).toBeNull();

    toggle();
    expect(names()).toEqual(['Item 1', 'Item 2']);
  });

  it('links each row to its products and its edition, and deletes from the row', () => {
    const edit = page().querySelector('[aria-label="Editar Item 1"]')!;
    const products = page().querySelector('[aria-label="Ver productos de Item 1"]')!;

    expect(edit.getAttribute('href')).toBe('/management/suppliers/1/edit');
    expect(products.getAttribute('href')).toBe('/management/products?supplierId=1&supplierName=Item%201');

    page().querySelector<HTMLButtonElement>('[aria-label="Eliminar Item 1"]')!.click();
    expect(service['getRelatedProductCount']).toHaveBeenCalledWith('1');
  });
});

