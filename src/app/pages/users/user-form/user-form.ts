import { DatePicker } from '../../../shared/date-picker/date-picker';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PasswordToggle } from '../../../shared/password-toggle/password-toggle';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { UserService } from '../../../services/user.service';
import { Role, UserRequest } from '../../../models/user';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import {
    USER_EMAIL_MAX_LENGTH,
    USER_EMAIL_PATTERN,
    USER_FIELD_LABELS,
    USER_NAME_MAX_LENGTH,
    USER_NAME_MIN_LENGTH,
    USER_PASSWORD_MAX_BYTES,
    USER_PASSWORD_MAX_LENGTH,
    USER_PASSWORD_MIN_LENGTH,
    BIRTH_DATE_MESSAGES,
    USER_BIRTH_DATE_MIN,
    birthDateProblem,
    hasPasswordLetter,
    hasPasswordNumber,
    todayIso,
    utf8Length
} from '../../../shared/validation/user-rules';

@Component({
    imports: [FormsModule, PasswordToggle, DatePicker],
    selector: 'app-user-form',
    styleUrl: './user-form.css',
    templateUrl: './user-form.html',
})
export class UserForm {
    errorMessage = '';
    saving = false;
    private cdr = inject(ChangeDetectorRef);

    // Mismas reglas que UserRequestDTO en el backend.
    readonly nameMinLength = USER_NAME_MIN_LENGTH;
    readonly nameMaxLength = USER_NAME_MAX_LENGTH;
    readonly emailMaxLength = USER_EMAIL_MAX_LENGTH;
    readonly emailPattern = USER_EMAIL_PATTERN;
    readonly passwordMinLength = USER_PASSWORD_MIN_LENGTH;
    readonly birthDateMin = USER_BIRTH_DATE_MIN;
    readonly maxBirthDate = todayIso();
    readonly birthDateMessages = BIRTH_DATE_MESSAGES;
    readonly hasPasswordLetter = hasPasswordLetter;
    readonly hasPasswordNumber = hasPasswordNumber;
    readonly passwordMaxLength = USER_PASSWORD_MAX_LENGTH;

    user: UserRequest = {
        email: '',
        name: '',
        lastName: '',
        password: '',
        birthDate: '',
        role: 'ROLE_EMPLOYEE'
    };

    title = '';

    // Edición (USR-01): el administrador cambia nombre, apellido y email; el
    // rol solo entre administrador y empleado; nunca la contraseña.
    editMode = false;
    isCustomer = false;
    isSelf = false;
    loadError = false;
    private userId: string | null = null;

    constructor(
        private userService: UserService,
        private route: ActivatedRoute,
        private router: Router
    ) {
        const id = this.route.snapshot.paramMap.get('id');

        if (id) {
            this.editMode = true;
            this.userId = id;
            this.title = 'Editar usuario';
            this.loadUser(id);
            return;
        }

        const role = this.route.snapshot.paramMap.get('role');

        if (role === 'admin') {
            this.user.role = 'ROLE_ADMIN';
            this.title = 'Agregar administrador';
        } else if (role === 'employee') {
            this.user.role = 'ROLE_EMPLOYEE';
            this.title = 'Agregar empleado';
        }
    }

    private loadUser(id: string): void {
        forkJoin({
            user: this.userService.getUserById(id),
            me: this.userService.getMe()
        }).subscribe({
            next: ({ user, me }) => {
                const role: Role = user.roles.includes('ROLE_ADMIN')
                    ? 'ROLE_ADMIN'
                    : user.roles.includes('ROLE_EMPLOYEE') ? 'ROLE_EMPLOYEE' : 'ROLE_CUSTOMER';

                this.user = {
                    email: user.email,
                    name: user.name,
                    lastName: user.lastName,
                    password: '',
                    birthDate: '',
                    role
                };
                this.isCustomer = role === 'ROLE_CUSTOMER';
                this.isSelf = me.id === user.id;
                this.cdr.markForCheck();
            },
            error: error => {
                this.loadError = true;
                this.errorMessage = apiErrorMessage(error, 'No se pudo cargar el usuario.');
                this.cdr.markForCheck();
            }
        });
    }

    private section(): string {
        if (this.user.role === 'ROLE_ADMIN') {
            return 'admin';
        }

        return this.user.role === 'ROLE_CUSTOMER' ? 'customer' : 'employee';
    }

    /** Motivo por el que la fecha de nacimiento escrita no sirve, o null. */
    birthDateIssue() {
        return birthDateProblem(this.user.birthDate);
    }

    saveUser(form: any): void {
        this.errorMessage = '';

        if (form.invalid) {
            form.control.markAllAsTouched();
            return;
        }

        if (this.editMode) {
            this.updateUser();
            return;
        }

        // Mayoría de edad (el backend la vuelve a validar).
        const birthDateIssue = birthDateProblem(this.user.birthDate);

        if (birthDateIssue) {
            this.errorMessage = BIRTH_DATE_MESSAGES[birthDateIssue];
            return;
        }

        // Misma política que el backend: al menos una letra y un número.
        if (!hasPasswordLetter(this.user.password) || !hasPasswordNumber(this.user.password)) {
            this.errorMessage = 'La contraseña debe tener al menos una letra y un número.';
            return;
        }

        // BCrypt admite 72 bytes: con acentos, 72 caracteres pueden pasarse.
        if (utf8Length(this.user.password) > USER_PASSWORD_MAX_BYTES) {
            this.errorMessage = 'La contraseña es demasiado larga. Las letras con acento y la ñ cuentan como más de un carácter.';
            return;
        }

        this.userService.createUser(this.user).subscribe({
            next: () => {
                const section = this.user.role === 'ROLE_ADMIN' ? 'admin' : 'employee';
                this.router.navigate(['/management/users', section]);
            },
            error: (error) => {
                if (error.status === 409) {
                    this.errorMessage = error.error || 'El correo electrónico ya está registrado.';
                } else if (error.status === 400) {
                    this.errorMessage = apiErrorMessage(
                        error,
                        'Los datos ingresados no son válidos. Revisá el formulario.',
                        USER_FIELD_LABELS
                    );
                } else {
                    this.errorMessage = 'No se pudo crear el usuario. Intentá nuevamente.';
                }
            }
        });
    }

    private updateUser(): void {
        if (!this.userId || this.saving) {
            return;
        }

        this.saving = true;

        this.userService.updateUser(this.userId, {
            name: this.user.name.trim(),
            lastName: this.user.lastName.trim(),
            email: this.user.email.trim(),
            // Los clientes no cambian de rol; el propio usuario tampoco.
            role: this.isCustomer || this.isSelf ? undefined : this.user.role
        }).subscribe({
            next: () => {
                this.saving = false;
                this.router.navigate(['/management/users', this.section()]);
            },
            error: error => {
                this.saving = false;
                this.errorMessage = apiErrorMessage(
                    error,
                    'No se pudo actualizar el usuario. Intentá nuevamente.',
                    USER_FIELD_LABELS
                );
                this.cdr.markForCheck();
            }
        });
    }

    cancel(): void {
        this.router.navigate(['/management/users', this.section()]);
    }
}
