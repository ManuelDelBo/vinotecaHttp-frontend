import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { Address, AddressRequest } from '../../models/address';
import { GeocodingResult } from '../../models/geocoding';
import { AddressService } from '../../services/address.service';
import { LocationPicker } from '../location-picker/location-picker';
import {
  choosePoint, confirmPoint, discardChange, GeoPoint, initialLocation, LocationState, locationPayload, locationStatus,
  needsConfirmation, removePoint, signature
} from '../location-picker/location-state';
import { apiErrorMessage } from '../validation/api-error';
import { notBlank } from '../validation/user-rules';

/** Mensaje cuando faltan datos obligatorios (el mismo que muestra Mi perfil). */
export const ADDRESS_INVALID_MESSAGE = 'Completá calle, altura, ciudad y código postal.';
export const ADDRESS_UNCONFIRMED_MESSAGE = 'Tenés un punto del mapa sin confirmar. Confirmalo o quitalo antes de guardar.';

const COUNTRIES: [string, string][] = [
  ['AR', 'Argentina'], ['BO', 'Bolivia'], ['BR', 'Brasil'], ['CL', 'Chile'], ['PY', 'Paraguay'], ['UY', 'Uruguay']
];

const FIELD_LABELS: Record<string, string> = {
  street: 'calle', streetNumber: 'altura', city: 'ciudad', zipCode: 'código postal', floor: 'piso',
  apartmentNumber: 'departamento', province: 'provincia', countryCode: 'país', latitude: 'latitud', longitude: 'longitud'
};

/**
 * Formulario de domicilio compartido: alta y edición, con las mismas validaciones y servicios en Mi perfil y
 * en el checkout (donde se muestra dentro de un popup).
 *
 *   <app-address-form (saved)="..." (cancelled)="..." />                      // alta
 *   <app-address-form [address]="existing" (saved)="..." (cancelled)="..." /> // edición
 *
 * Hace el guardado con `AddressService` y avisa el resultado por `saved`; el error de guardado se muestra
 * dentro del formulario (`inlineError`) y también se emite por `failed`, para quien prefiera mostrarlo en otro
 * lugar (Mi perfil lo muestra arriba de la lista). El dueño del domicilio lo define el backend con el JWT.
 */
@Component({
  selector: 'app-address-form',
  imports: [ReactiveFormsModule, LocationPicker],
  templateUrl: './address-form.html',
  styleUrl: './address-form.css',
})
export class AddressForm {

  private readonly fb = inject(FormBuilder);
  private readonly addressService = inject(AddressService);

  /** Domicilio a editar; sin indicar, el formulario es de alta. */
  readonly address = input<Address | null>(null);
  /** Si es true, el error de guardado se muestra dentro del formulario. */
  readonly inlineError = input(true);

  readonly saved = output<Address>();
  readonly cancelled = output<void>();
  readonly failed = output<string>();
  /** true mientras se guarda (para que quien lo usa deshabilite otras acciones). */
  readonly busyChange = output<boolean>();

  readonly form = signal<FormGroup>(this.buildForm(null));
  readonly saving = signal(false);
  readonly error = signal('');
  /** Punto del mapa: opcional y nunca confirmado sin la acción de la persona. */
  readonly location = signal<LocationState>(initialLocation(null));

  /** Lo que había escrito antes de que un resultado del mapa lo reemplazara; permite deshacer. */
  private readonly replaced = signal<Record<string, string>>({});

  constructor() {
    // Al cambiar el domicilio a editar (o pasar de editar a crear) el formulario se arma de nuevo.
    effect(() => {
      const address = this.address();

      untracked(() => {
        this.form.set(this.buildForm(address));
        this.location.set(initialLocation(address));
        this.error.set('');
        this.replaced.set({});
      });
    });
  }

  get isEditing(): boolean {
    return this.address() !== null;
  }

  /** Hay datos escritos que todavía no se guardaron. */
  get dirty(): boolean {
    return this.form().dirty;
  }

  get countries(): [string, string][] {
    const current = this.address()?.countryCode || this.form().get('countryCode')?.value;

    return current && !COUNTRIES.some(([code]) => code === current) ? [...COUNTRIES, [current, current]] : COUNTRIES;
  }

  get replacedLabels(): string[] {
    return Object.keys(this.replaced()).map(field => FIELD_LABELS[field]);
  }

  get locationStatus() {
    return locationStatus(this.location(), this.signature());
  }

  choosePoint(point: GeoPoint): void {
    this.location.set(choosePoint(this.location(), point));
    this.form().markAsDirty();
  }

  /** Un resultado elegido completa lo que trae; lo demás queda como estaba. */
  fillFrom(result: GeocodingResult): void {
    const values = {
      street: result.street, streetNumber: result.streetNumber, city: result.city, zipCode: result.zipCode,
      province: result.province, countryCode: result.countryCode
    };

    const found = Object.entries(values).filter((entry): entry is [string, string] => !!entry[1]);
    const current = this.form().getRawValue();
    const normalize = (value: string) => value.trim().toLowerCase();

    this.replaced.set(Object.fromEntries(found
      .filter(([field, value]) => current[field]?.trim() && normalize(current[field]) !== normalize(value))
      .map(([field]) => [field, current[field]])));
    this.form().patchValue(Object.fromEntries(found));
    this.form().markAsDirty();
  }

  undoFill(): void {
    this.form().patchValue(this.replaced());
    this.replaced.set({});
  }

  confirmLocation(): void {
    this.location.set(confirmPoint(this.location(), this.signature()));
    this.form().markAsDirty();
    if (this.error() === ADDRESS_UNCONFIRMED_MESSAGE) {
      this.error.set('');
    }
  }

  removeLocation(): void {
    this.location.set(removePoint(this.location()));
    this.form().markAsDirty();
  }

  discardLocation(): void {
    this.location.set(discardChange(this.location()));
  }

  showError(controlName: string): boolean {
    const control = this.form().get(controlName);

    return !!control && control.invalid && (control.touched || control.dirty);
  }

  submit(): void {
    if (this.saving()) {
      return;
    }

    this.form().markAllAsTouched();

    if (this.form().invalid) {
      this.fail(ADDRESS_INVALID_MESSAGE);
      return;
    }

    if (needsConfirmation(this.location(), this.signature())) {
      this.fail(ADDRESS_UNCONFIRMED_MESSAGE);
      return;
    }

    const request = this.buildRequest();
    const editing = this.address();

    this.error.set('');
    this.setSaving(true);

    const operation = editing
      ? this.addressService.updateAddress(editing.externalId, request)
      : this.addressService.createAddress(request);

    operation.subscribe({
      next: saved => {
        this.setSaving(false);
        this.saved.emit(saved);
      },
      error: error => {
        this.setSaving(false);
        this.fail(this.resolveError(error, 'No se pudo guardar la dirección.'));
      }
    });
  }

  cancel(): void {
    if (!this.saving()) {
      this.cancelled.emit();
    }
  }

  private fail(message: string): void {
    this.error.set(message);
    this.failed.emit(message);
  }

  private setSaving(value: boolean): void {
    this.saving.set(value);
    this.busyChange.emit(value);
  }

  private buildForm(address: Address | null): FormGroup {
    return this.fb.group({
      street: [address?.street ?? '', notBlank],
      streetNumber: [address?.streetNumber ?? '', notBlank],
      city: [address?.city ?? '', notBlank],
      zipCode: [address?.zipCode ?? '', notBlank],
      province: [address?.province ?? ''],
      countryCode: [address?.countryCode ?? ''],
      floor: [address?.floor ?? ''],
      apartmentNumber: [address?.apartmentNumber ?? ''],
    });
  }

  private buildRequest(): AddressRequest {
    const raw = this.form().getRawValue();
    const stored = this.address();
    const request: AddressRequest = {
      street: raw.street.trim(),
      streetNumber: raw.streetNumber.trim(),
      city: raw.city.trim(),
      zipCode: raw.zipCode.trim(),
      floor: this.cleanOptional(raw.floor),
      apartmentNumber: this.cleanOptional(raw.apartmentNumber),
    };

    // Provincia y país solo viajan si cambiaron: así lo guardado no se pierde ni se pisa.
    for (const field of ['province', 'countryCode'] as const) {
      const value = (raw[field] ?? '').trim();

      if (value !== (stored?.[field] ?? '')) {
        request[field] = value;
      }
    }

    return { ...request, ...locationPayload(this.location(), this.signature()) };
  }

  private signature(): string {
    return signature(this.form().getRawValue());
  }

  private cleanOptional(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private resolveError(error: any, fallback: string): string {
    return error?.error?.message || apiErrorMessage(error, fallback, FIELD_LABELS);
  }
}
