import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { UserService } from '../../../services/user.service';
import { UserRequest } from '../../../models/user';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import {
    USER_EMAIL_MAX_LENGTH,
    USER_EMAIL_PATTERN,
    USER_FIELD_LABELS,
    USER_NAME_MAX_LENGTH,
    USER_NAME_MIN_LENGTH,
    USER_PASSWORD_MAX_LENGTH,
    USER_PASSWORD_MIN_LENGTH
} from '../../../shared/validation/user-rules';

@Component({
    imports: [FormsModule],
    selector: 'app-user-form',
    styleUrl: './user-form.css',
    templateUrl: './user-form.html',
})
export class UserForm {
    errorMessage = '';

    // Mismas reglas que UserRequestDTO en el backend.
    readonly nameMinLength = USER_NAME_MIN_LENGTH;
    readonly nameMaxLength = USER_NAME_MAX_LENGTH;
    readonly emailMaxLength = USER_EMAIL_MAX_LENGTH;
    readonly emailPattern = USER_EMAIL_PATTERN;
    readonly passwordMinLength = USER_PASSWORD_MIN_LENGTH;
    readonly passwordMaxLength = USER_PASSWORD_MAX_LENGTH;

    user: UserRequest = {
        email: '',
        name: '',
        lastName: '',
        password: '',
        role: 'ROLE_EMPLOYEE'
    };

    title = '';

    constructor(
        private userService: UserService,
        private route: ActivatedRoute,
        private router: Router
    ) {
        const role = this.route.snapshot.paramMap.get('role');

        if (role === 'admin') {
            this.user.role = 'ROLE_ADMIN';
            this.title = 'Agregar administrador';
        } else if (role === 'employee') {
            this.user.role = 'ROLE_EMPLOYEE';
            this.title = 'Agregar empleado';
        }
    }

    saveUser(form: any): void {
        this.errorMessage = '';

        if (form.invalid) {
            form.control.markAllAsTouched();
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

    cancel(): void {
        const section = this.user.role === 'ROLE_ADMIN' ? 'admin' : 'employee';
        this.router.navigate(['/management/users', section]);
    }
}
