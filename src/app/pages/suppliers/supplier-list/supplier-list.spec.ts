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
    const cards = () => fixture.nativeElement.querySelectorAll('#tarjeta').length;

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
});
