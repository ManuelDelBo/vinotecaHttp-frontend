import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { TransferSettingsService } from '../../../services/transfer-settings.service';
import { refresh } from '../../../testing/live-regions';
import { TransferSettingsPage } from './transfer-settings';

const empty = { configured: false, holder: null, bank: null, cbu: null, alias: null, whatsapp: null, updatedAt: null };
const saved = {
  configured: true, holder: 'Titular de Prueba', bank: 'Banco de Prueba', cbu: '0000000000000000000000',
  alias: 'prueba.alias', whatsapp: '2235580912', updatedAt: '2026-01-10T12:00:00'
};

describe('TransferSettingsPage', () => {
  let fixture: ComponentFixture<TransferSettingsPage>;
  let service: { get: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };

  const configure = async (settings: object, role: string) => {
    service = { get: vi.fn(() => of(settings)), save: vi.fn(() => of(saved)) };

    await TestBed.configureTestingModule({
      imports: [TransferSettingsPage],
      providers: [
        provideRouter([]),
        { provide: TransferSettingsService, useValue: service },
        { provide: AuthService, useValue: { hasRole: (value: string) => value === role } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TransferSettingsPage);
    refresh(fixture);
  };

  const root = () => fixture.nativeElement as HTMLElement;

  it('warns that transfer is disabled while nothing is saved, and proposes the store WhatsApp', async () => {
    await configure(empty, 'ROLE_ADMIN');

    expect(root().textContent).toContain('la transferencia está deshabilitada');
    expect(root().querySelector<HTMLInputElement>('#whatsapp')!.value).toBe('2235580912');
  });

  it('does not save incomplete data or a CBU that is not 22 digits', async () => {
    await configure(empty, 'ROLE_ADMIN');
    const form = fixture.componentInstance.form;

    fixture.componentInstance.save();
    form.setValue({ holder: 'Titular', bank: 'Banco', cbu: '123', alias: 'prueba.alias', whatsapp: '2235580912' });
    fixture.componentInstance.save();
    refresh(fixture);

    expect(service.save).not.toHaveBeenCalled();
    expect(root().textContent).toContain('El CBU debe tener 22 dígitos.');
  });

  it('saves valid data for an administrator', async () => {
    await configure(empty, 'ROLE_ADMIN');
    const data = { holder: 'Titular', bank: 'Banco', cbu: '0000000000000000000000', alias: 'prueba.alias', whatsapp: '2235580912' };

    fixture.componentInstance.form.setValue(data);
    fixture.componentInstance.save();
    refresh(fixture);

    expect(service.save).toHaveBeenCalledWith(data);
    expect(root().textContent).toContain('Datos guardados');
  });

  it('is read only for an employee', async () => {
    await configure(saved, 'ROLE_EMPLOYEE');

    expect(root().querySelector<HTMLInputElement>('#cbu')!.value).toBe(saved.cbu);
    expect(root().querySelector<HTMLInputElement>('#cbu')!.readOnly).toBe(true);
    expect(root().querySelector('button[type="submit"]')).toBeNull();
    fixture.componentInstance.save();
    expect(service.save).not.toHaveBeenCalled();
  });
});
