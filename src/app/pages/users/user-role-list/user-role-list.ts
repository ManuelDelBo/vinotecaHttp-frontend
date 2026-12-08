import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { UserService } from '../../../services/user.service';
import { User, Role } from '../../../models/user';
import { ModalService } from '../../../shared/modal/modal.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { Paginator } from '../../../shared/paginator/paginator';
import { DEFAULT_PAGE_SIZE } from '../../../models/page';

@Component({
    imports: [RouterLink, Paginator],
    selector: 'app-user-role-list',
    styleUrl: './user-role-list.css',
    templateUrl: './user-role-list.html',
})
export class UserRoleList implements OnInit {

    users = signal<User[]>([]);
    role: Role = 'ROLE_ADMIN';
    title = '';
    mensaje = signal('');
    showingInactive = signal(false);
    loading = signal(false);
    page = signal(0);
    size = signal(DEFAULT_PAGE_SIZE);
    totalElements = signal(0);
    totalPages = signal(0);
    private requestId = 0;

    private modal = inject(ModalService);

    constructor(
        private userService: UserService,
        private route: ActivatedRoute
    ) {}

    ngOnInit(): void {
        this.role = this.route.snapshot.data['role'];
        this.setTitle();
        this.loadUsers();
    }

    setTitle(): void {
        switch (this.role) {
            case 'ROLE_ADMIN':
                this.title = 'Administradores';
                break;
            case 'ROLE_EMPLOYEE':
                this.title = 'Empleados';
                break;
            case 'ROLE_CUSTOMER':
                this.title = 'Clientes';
                break;
        }
    }

    /** @param keepMessage conserva el aviso de la acción recién hecha. */
    loadUsers(keepMessage = false): void {
        if (!keepMessage) {
            this.mensaje.set('');
        }

        const requestId = ++this.requestId;
        const pageRequest = { page: this.page(), size: this.size() };
        const request = this.showingInactive()
            ? this.userService.getInactiveUsers(this.role, pageRequest)
            : this.userService.getUsers(this.role, pageRequest);

        this.loading.set(true);
        request.subscribe({
            next: result => {
                if (requestId !== this.requestId) {
                    return;
                }

                // Al deshabilitar o reactivar el último de una página, se vuelve a la anterior.
                if (result.items.length === 0 && result.totalPages > 0 && this.page() >= result.totalPages) {
                    this.page.set(result.totalPages - 1);
                    this.loadUsers(true);
                    return;
                }

                this.users.set(result.items);
                this.totalElements.set(result.totalElements);
                this.totalPages.set(result.totalPages);
                this.loading.set(false);
            },
            error: () => {
                if (requestId !== this.requestId) {
                    return;
                }

                this.users.set([]);
                this.totalElements.set(0);
                this.totalPages.set(0);
                this.loading.set(false);
                this.mensaje.set('No se pudieron cargar los usuarios.');
            }
        });
    }

    goToPage(page: number): void {
        this.page.set(page);
        this.loadUsers();
    }

    changeSize(size: number): void {
        this.size.set(size);
        this.page.set(0);
        this.loadUsers();
    }

    /** Texto de la etiqueta de verificación (solo clientes). */
    statusLabel(user: User): string {
        switch (user.verificationStatus) {
            case 'PENDING':
                return 'Pendiente de verificación';
            case 'LINK_EXPIRED':
                return 'Enlace vencido';
            case 'VERIFIED':
                return 'Verificado';
            default:
                return '';
        }
    }

    /** Un cliente que todavía no confirmó su correo (enlace vigente o vencido). */
    isUnverified(user: User): boolean {
        return user.verificationStatus === 'PENDING' || user.verificationStatus === 'LINK_EXPIRED';
    }

    toggleInactive(): void {
        this.showingInactive.update(value => !value);
        this.page.set(0);
        this.users.set([]);
        this.totalElements.set(0);
        this.totalPages.set(0);
        this.loadUsers();
    }

    async deleteUser(user: User): Promise<void> {
        const confirmed = await this.modal.confirm({
            title: 'Deshabilitar usuario',
            message: `¿Estás seguro de deshabilitar a ${user.name} ${user.lastName}?`,
            confirmLabel: 'Deshabilitar',
            cancelLabel: 'Cancelar',
            variant: 'danger'
        });

        if (!confirmed) {
            return;
        }

        this.userService.deleteUser(user.id).subscribe({
            next: () => {
                this.mensaje.set('Usuario deshabilitado correctamente.');
                this.loadUsers(true);
            },
            error: error => {
                // El backend explica el motivo (por ejemplo, que no se puede
                // deshabilitar la propia cuenta ni al último administrador).
                this.mensaje.set(apiErrorMessage(error, 'No se pudo deshabilitar el usuario.'));
            }
        });
    }

    /** Solo clientes deshabilitados: libera el correo (borrado o anonimización, lo decide el backend). */
    get canPurge(): boolean {
        return this.showingInactive() && this.role === 'ROLE_CUSTOMER';
    }

    async purgeUser(user: User): Promise<void> {
        if (!this.canPurge) {
            return;
        }

        const confirmed = await this.modal.confirm({
            title: 'Eliminar definitivamente',
            message: `¿Querés eliminar definitivamente a ${user.name} ${user.lastName}?`,
            detail: user.email,
            warning: 'No se puede deshacer. Si el cliente no tiene pedidos, se borran todos sus datos. '
                + 'Si tiene pedidos, la cuenta se anonimiza: se conserva el historial de compras sin sus datos personales. '
                + 'En ambos casos el correo queda disponible para un nuevo registro.',
            requiredText: user.email,
            requiredTextLabel: 'Para confirmar, escribí el correo de la cuenta:',
            confirmLabel: 'Eliminar definitivamente',
            cancelLabel: 'Cancelar',
            variant: 'danger'
        });

        if (!confirmed) {
            return;
        }

        this.userService.purgeUser(user.id, user.email).subscribe({
            next: result => {
                this.mensaje.set(result.message);
                this.loadUsers(true);
            },
            error: error => {
                // El backend explica el motivo (cuenta habilitada, pedidos pendientes, etc.).
                this.mensaje.set(apiErrorMessage(error, 'No se pudo eliminar la cuenta.'));
            }
        });
    }

    async activateUser(user: User): Promise<void> {
        const confirmed = await this.modal.confirm({
            title: 'Reactivar usuario',
            message: `¿Querés reactivar a ${user.name} ${user.lastName}?`,
            confirmLabel: 'Reactivar',
            cancelLabel: 'Cancelar',
            variant: 'confirm'
        });

        if (!confirmed) {
            return;
        }

        this.userService.activateUser(user.id).subscribe({
            next: () => {
                this.mensaje.set('Usuario reactivado correctamente.');
                this.loadUsers(true);
            },
            error: () => {
                this.mensaje.set('No se pudo reactivar el usuario.');
            }
        });
    }
}
