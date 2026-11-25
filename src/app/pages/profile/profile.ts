import { ChangeDetectorRef, Component, OnInit, signal } from '@angular/core';
import {
    AbstractControl,
    FormBuilder,
    FormGroup,
    ReactiveFormsModule,
    ValidationErrors,
    Validators
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { Address, AddressRequest } from '../../models/address';
import { Role, User } from '../../models/user';
import { apiErrorMessage } from '../../shared/validation/api-error';
import {
    BIRTH_DATE_MESSAGES,
    USER_FIELD_LABELS,
    USER_PASSWORD_MAX_LENGTH,
    USER_PASSWORD_MIN_LENGTH,
    birthDateProblem,
    birthDateValidator,
    newPasswordValidators
} from '../../shared/validation/user-rules';
import { DatePicker } from '../../shared/date-picker/date-picker';
import { formatDisplayDate } from '../../shared/date-picker/calendar-math';
import { AddressService } from '../../services/address.service';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';

const trimmedRequired = (control: AbstractControl): ValidationErrors | null => {
    return typeof control.value === 'string' && control.value.trim().length > 0
        ? null
        : { required: true };
};
import { PasswordToggle } from '../../shared/password-toggle/password-toggle';

@Component({
    imports: [ReactiveFormsModule, ConfirmDialog, PasswordToggle, DatePicker],
    selector: 'app-profile',
    styleUrl: './profile.css',
    templateUrl: './profile.html',
})
export class Profile implements OnInit {

    user = signal<User | null>(null);
    addresses = signal<Address[]>([]);

    loadingProfile = signal(true);
    loadingAddresses = signal(false);
    savingAddress = signal(false);
    deletingAddress = signal(false);

    profileError = signal('');
    addressError = signal('');
    addressSuccess = signal('');

    showAddressForm = signal(false);
    editingAddressId = signal<string | null>(null);
    pendingDeletion = signal<Address | null>(null);

    editingProfile = signal(false);
    savingProfile = signal(false);
    profileSuccess = signal('');
    profileFormError = signal('');

    // Cambio de correo pendiente de confirmar (pendingEmail).
    resendingEmailChange = signal(false);
    emailChangeMessage = signal('');
    emailChangeError = signal('');

    addressForm: FormGroup;
    profileForm: FormGroup;

    // Cambio de contraseña. Limitación conocida: las demás sesiones abiertas
    // con la contraseña anterior no se cierran (los tokens de sesión no se
    // pueden revocar individualmente todavía).
    passwordRecoveryEnabled = signal(false);
    readonly passwordMinLength = USER_PASSWORD_MIN_LENGTH;
    readonly passwordMaxLength = USER_PASSWORD_MAX_LENGTH;
    showPasswordForm = signal(false);
    savingPassword = signal(false);
    passwordError = signal('');
    passwordSuccess = signal('');
    passwordForm: FormGroup;

    private openEditOnLoad = false;

    private readonly roleLabels: Record<Role, string> = {
        ROLE_GUEST: 'Invitado',
        ROLE_CUSTOMER: 'Cliente',
        ROLE_EMPLOYEE: 'Empleado',
        ROLE_ADMIN: 'Administrador',
    };

    constructor(
        private fb: FormBuilder,
        private userService: UserService,
        private addressService: AddressService,
        private authService: AuthService,
        private route: ActivatedRoute,
        private router: Router,
        private cdr: ChangeDetectorRef
    ) {
        this.addressForm = this.buildAddressForm();
        this.profileForm = this.buildProfileForm();
        this.passwordForm = this.buildPasswordForm();
    }

    ngOnInit(): void {
        this.authService.isPasswordRecoveryEnabled().subscribe(enabled => this.passwordRecoveryEnabled.set(enabled));

        this.openEditOnLoad = this.route.snapshot.queryParamMap.get('edit') === '1';
        this.loadProfile();
    }

    get isCustomer(): boolean {
        return this.user()?.roles?.includes('ROLE_CUSTOMER') ?? false;
    }

    get isEditing(): boolean {
        return this.editingAddressId() !== null;
    }

    loadProfile(): void {
        this.loadingProfile.set(true);
        this.profileError.set('');

        this.userService.getMe().subscribe({
            next: user => {
                this.user.set(user);
                this.loadingProfile.set(false);
                this.syncProfileForm(user);

                if (this.isCustomer) {
                    this.loadAddresses(user.id);

                    if (this.openEditOnLoad) {
                        this.openEditOnLoad = false;
                        this.startProfileEdit();
                    }
                }

                this.cdr.markForCheck();
            },
            error: () => {
                this.loadingProfile.set(false);
                this.profileError.set('No se pudieron cargar tus datos. Intentá nuevamente.');
                this.cdr.markForCheck();
            }
        });
    }

    retryLoadProfile(): void {
        this.loadProfile();
    }

    startProfileEdit(): void {
        const currentUser = this.user();

        if (!currentUser || !this.isCustomer || this.savingProfile()) {
            return;
        }

        this.profileForm = this.buildProfileForm(currentUser);
        this.profileFormError.set('');
        this.profileSuccess.set('');
        this.editingProfile.set(true);
        this.cdr.markForCheck();
    }

    cancelProfileEdit(): void {
        if (this.savingProfile()) {
            return;
        }

        this.editingProfile.set(false);
        this.profileFormError.set('');
        this.profileForm = this.buildProfileForm();
        this.cdr.markForCheck();
    }

    saveProfile(): void {
        const currentUser = this.user();

        if (!currentUser || !this.isCustomer || this.savingProfile()) {
            return;
        }

        this.profileForm.markAllAsTouched();

        if (this.profileForm.invalid) {
            this.profileFormError.set('Revisá los datos ingresados.');
            this.cdr.markForCheck();
            return;
        }

        const raw = this.profileForm.getRawValue();
        const name = raw.name.trim();
        const lastName = raw.lastName.trim();
        const email = raw.email.trim();
        const birthDate: string = raw.birthDate;
        const emailChanged = email.toLowerCase() !== currentUser.email.toLowerCase();

        this.profileFormError.set('');
        this.profileSuccess.set('');
        this.savingProfile.set(true);
        this.cdr.markForCheck();

        this.userService.updateMyProfile({ name, lastName, email, birthDate }).subscribe({
            next: updated => {
                this.savingProfile.set(false);
                this.user.set(updated);
                this.editingProfile.set(false);
                this.profileForm = this.buildProfileForm();

                if (updated.pendingEmail) {
                    // El correo actual sigue vigente hasta confirmar el nuevo desde su casilla:
                    // la sesion NO se cierra.
                    this.profileSuccess.set(
                        `Perfil actualizado. Te enviamos un enlace a ${updated.pendingEmail}: ` +
                        `confirmalo para cambiar tu email. Hasta entonces seguís ingresando con ${updated.email}.`
                    );
                    this.cdr.markForCheck();
                    return;
                }

                if (emailChanged && updated.email.toLowerCase() !== currentUser.email.toLowerCase()) {
                    this.profileSuccess.set(
                        'Perfil actualizado. Como cambiaste tu email, volvé a iniciar sesión con tu nueva dirección.'
                    );
                    this.cdr.markForCheck();

                    this.authService.logout();
                    this.router.navigate(['/login'], {
                        queryParams: { emailChanged: '1' }
                    });
                    return;
                }

                this.profileSuccess.set('Perfil actualizado correctamente.');
                this.cdr.markForCheck();
            },
            error: error => {
                this.savingProfile.set(false);
                this.profileFormError.set(
                    apiErrorMessage(error, 'No se pudo actualizar tu perfil.', USER_FIELD_LABELS)
                );
                this.cdr.markForCheck();
            }
        });
    }

    /** Reenvia el enlace de confirmacion del cambio de correo pendiente. */
    resendEmailChange(): void {
        if (this.resendingEmailChange() || !this.user()?.pendingEmail) {
            return;
        }

        this.emailChangeMessage.set('');
        this.emailChangeError.set('');
        this.resendingEmailChange.set(true);

        this.userService.resendEmailChangeVerification().subscribe({
            next: () => {
                this.resendingEmailChange.set(false);
                this.emailChangeMessage.set(
                    `Te enviamos un nuevo enlace a ${this.user()?.pendingEmail}. Revisá también la carpeta de spam.`
                );
                this.cdr.markForCheck();
            },
            error: error => {
                this.resendingEmailChange.set(false);
                this.emailChangeError.set(
                    apiErrorMessage(error, 'No pudimos reenviar el enlace. Intentá nuevamente en unos minutos.')
                );
                this.cdr.markForCheck();
            }
        });
    }

    /** Pide el enlace de recuperación sin cerrar la sesión. */
    openPasswordRecovery(event: Event): void {
        event.preventDefault();
        this.router.navigate(['/forgot-password']);
    }

    startPasswordChange(): void {
        this.passwordForm = this.buildPasswordForm();
        this.passwordError.set('');
        this.passwordSuccess.set('');
        this.showPasswordForm.set(true);
    }

    cancelPasswordChange(): void {
        if (this.savingPassword()) {
            return;
        }

        this.showPasswordForm.set(false);
        this.passwordError.set('');
        this.passwordForm = this.buildPasswordForm();
    }

    savePassword(): void {
        if (this.savingPassword()) {
            return;
        }

        this.passwordForm.markAllAsTouched();

        if (this.passwordForm.invalid) {
            this.passwordError.set(
                this.passwordForm.hasError('mismatch')
                    ? 'Las contraseñas nuevas no coinciden.'
                    : 'Revisá los datos ingresados.'
            );
            return;
        }

        const raw = this.passwordForm.getRawValue();

        this.passwordError.set('');
        this.passwordSuccess.set('');
        this.savingPassword.set(true);

        this.userService.changeMyPassword({
            currentPassword: raw.currentPassword,
            newPassword: raw.newPassword
        }).subscribe({
            next: () => {
                this.savingPassword.set(false);
                this.showPasswordForm.set(false);
                this.passwordForm = this.buildPasswordForm();
                this.passwordSuccess.set('Contraseña actualizada correctamente.');
                this.cdr.markForCheck();
            },
            error: error => {
                this.savingPassword.set(false);
                this.passwordError.set(
                    apiErrorMessage(error, 'No se pudo cambiar la contraseña. Intentá nuevamente.')
                );
                this.cdr.markForCheck();
            }
        });
    }

    showPasswordFieldError(controlName: string): boolean {
        const control = this.passwordForm.get(controlName);

        return !!control && control.invalid && (control.touched || control.dirty);
    }

    showProfileError(controlName: string): boolean {
        const control = this.profileForm.get(controlName);

        return !!control && control.invalid && (control.touched || control.dirty);
    }

    /** Motivo por el que la fecha de nacimiento no sirve, en español; vacío si es válida. */
    get birthDateMessage(): string {
        const problem = birthDateProblem(this.profileForm.get('birthDate')?.value);

        return problem ? BIRTH_DATE_MESSAGES[problem] : '';
    }

    /** `1990-05-20` → `20/05/1990`. */
    formatBirthDate(isoDate: string | null | undefined): string {
        return formatDisplayDate(isoDate);
    }

    loadAddresses(userExternalId: string): void {
        this.loadingAddresses.set(true);
        this.addressError.set('');

        this.addressService.getAddressesByUser(userExternalId).subscribe({
            next: addresses => {
                this.addresses.set(addresses);
                this.loadingAddresses.set(false);
                this.cdr.markForCheck();
            },
            error: () => {
                this.loadingAddresses.set(false);
                this.addressError.set('No se pudieron cargar tus direcciones.');
                this.cdr.markForCheck();
            }
        });
    }

    startCreate(): void {
        if (this.savingAddress()) {
            return;
        }

        this.editingAddressId.set(null);
        this.addressForm = this.buildAddressForm();
        this.addressError.set('');
        this.addressSuccess.set('');
        this.showAddressForm.set(true);
        this.cdr.markForCheck();
    }

    startEdit(address: Address): void {
        if (this.savingAddress()) {
            return;
        }

        this.editingAddressId.set(address.externalId);
        this.addressForm = this.buildAddressForm(address);
        this.addressError.set('');
        this.addressSuccess.set('');
        this.showAddressForm.set(true);
        this.cdr.markForCheck();
    }

    cancelForm(): void {
        if (this.savingAddress()) {
            return;
        }

        this.resetAddressForm();
        this.cdr.markForCheck();
    }

    saveAddress(): void {
        if (this.savingAddress()) {
            return;
        }

        this.addressForm.markAllAsTouched();

        if (this.addressForm.invalid) {
            this.addressError.set('Completá calle, número, ciudad y código postal.');
            this.cdr.markForCheck();
            return;
        }

        const request = this.buildRequest();
        const editingId = this.editingAddressId();

        this.addressError.set('');
        this.addressSuccess.set('');
        this.savingAddress.set(true);
        this.cdr.markForCheck();

        const operation = editingId
            ? this.addressService.updateAddress(editingId, request)
            : this.addressService.createAddress(request);

        operation.subscribe({
            next: () => {
                this.savingAddress.set(false);
                this.addressSuccess.set(
                    editingId
                        ? 'Dirección actualizada correctamente.'
                        : 'Dirección agregada correctamente.'
                );
                this.resetAddressForm();
                this.reloadAddresses();
                this.cdr.markForCheck();
            },
            error: (error) => {
                this.savingAddress.set(false);
                this.addressError.set(
                    this.resolveError(error, 'No se pudo guardar la dirección.')
                );
                this.cdr.markForCheck();
            }
        });
    }

    requestDelete(address: Address): void {
        if (this.deletingAddress() || this.savingAddress()) {
            return;
        }

        this.addressError.set('');
        this.addressSuccess.set('');
        this.pendingDeletion.set(address);
        this.cdr.markForCheck();
    }

    confirmDelete(): void {
        const address = this.pendingDeletion();

        if (!address || this.deletingAddress()) {
            return;
        }

        this.deletingAddress.set(true);
        this.cdr.markForCheck();

        this.addressService.deleteAddress(address.externalId).subscribe({
            next: () => {
                this.deletingAddress.set(false);
                this.pendingDeletion.set(null);
                this.addressSuccess.set('Dirección eliminada correctamente.');

                if (this.editingAddressId() === address.externalId) {
                    this.resetAddressForm();
                }

                this.reloadAddresses();
                this.cdr.markForCheck();
            },
            error: (error) => {
                this.deletingAddress.set(false);
                this.pendingDeletion.set(null);
                this.addressError.set(
                    this.resolveError(error, 'No se pudo eliminar la dirección.')
                );
                this.cdr.markForCheck();
            }
        });
    }

    cancelDelete(): void {
        if (this.deletingAddress()) {
            return;
        }

        this.pendingDeletion.set(null);
        this.cdr.markForCheck();
    }

    deleteMessage(address: Address): string {
        return `¿Querés eliminar la dirección "${this.addressLabel(address)}"?`;
    }

    addressLabel(address: Address): string {
        return `${address.street} ${address.streetNumber}, ${address.city}`;
    }

    showError(controlName: string): boolean {
        const control = this.addressForm.get(controlName);

        return !!control && control.invalid && (control.touched || control.dirty);
    }

    roleLabel(role: Role): string {
        return this.roleLabels[role] ?? role;
    }

    initials(user: User): string {
        const first = user.name?.trim().charAt(0) ?? '';
        const last = user.lastName?.trim().charAt(0) ?? '';
        const initials = `${first}${last}`.toUpperCase();

        return initials || user.email.charAt(0).toUpperCase();
    }

    private reloadAddresses(): void {
        const userId = this.user()?.id;

        if (userId) {
            this.loadAddresses(userId);
        }
    }

    private buildProfileForm(user?: User): FormGroup {
        return this.fb.group({
            name: [user?.name ?? '', trimmedRequired],
            lastName: [user?.lastName ?? '', trimmedRequired],
            email: [user?.email ?? '', [trimmedRequired, Validators.email]],
            birthDate: [user?.birthDate ?? '', birthDateValidator],
        });
    }

    private buildPasswordForm(): FormGroup {
        return this.fb.group(
            {
                currentPassword: ['', Validators.required],
                newPassword: ['', newPasswordValidators],
                confirmPassword: ['']
            },
            {
                validators: (group: AbstractControl): ValidationErrors | null =>
                    group.get('newPassword')?.value === group.get('confirmPassword')?.value
                        ? null
                        : { mismatch: true }
            }
        );
    }

    private syncProfileForm(user: User): void {
        if (this.savingProfile()) {
            return;
        }

        this.profileForm = this.buildProfileForm(user);
    }

    private buildAddressForm(address?: Address): FormGroup {
        return this.fb.group({
            street: [address?.street ?? '', trimmedRequired],
            streetNumber: [address?.streetNumber ?? '', trimmedRequired],
            city: [address?.city ?? '', trimmedRequired],
            zipCode: [address?.zipCode ?? '', trimmedRequired],
            floor: [address?.floor ?? ''],
            apartmentNumber: [address?.apartmentNumber ?? ''],
        });
    }

    private buildRequest(): AddressRequest {
        const raw = this.addressForm.getRawValue();

        return {
            street: raw.street.trim(),
            streetNumber: raw.streetNumber.trim(),
            city: raw.city.trim(),
            zipCode: raw.zipCode.trim(),
            floor: this.cleanOptional(raw.floor),
            apartmentNumber: this.cleanOptional(raw.apartmentNumber),
        };
    }

    private resetAddressForm(): void {
        this.showAddressForm.set(false);
        this.editingAddressId.set(null);
        this.addressForm = this.buildAddressForm();
    }

    private cleanOptional(value: unknown): string | null {
        if (typeof value !== 'string') {
            return null;
        }

        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
    }

    private resolveError(error: any, fallback: string): string {
        if (typeof error?.error === 'string' && error.error.trim()) {
            return error.error;
        }

        return error?.error?.message || fallback;
    }
}
