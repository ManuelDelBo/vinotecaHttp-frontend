import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserService } from '../../../services/user.service';

@Component({
    imports: [RouterLink],
    selector: 'app-user-list',
    styleUrl: './user-list.css',
    templateUrl: './user-list.html',
})
export class UserList implements OnInit {

    adminCount = signal(0);
    employeeCount = signal(0);

    /** Solo clientes que confirmaron su correo (lo calcula el backend; no es un filtro de esta pantalla). */
    customerCount = signal(0);

    /** Se informan aparte: no se suman a la tarjeta de Clientes. */
    pendingCustomerCount = signal(0);
    expiredCustomerCount = signal(0);

    loadFailed = signal(false);

    constructor(private userService: UserService) {}

    ngOnInit(): void {
        this.loadSummary();
    }

    loadSummary(): void {
        this.loadFailed.set(false);

        this.userService.getSummary().subscribe({
            next: summary => {
                this.adminCount.set(summary.administrators);
                this.employeeCount.set(summary.employees);
                this.customerCount.set(summary.verifiedCustomers);
                this.pendingCustomerCount.set(summary.pendingCustomers);
                this.expiredCustomerCount.set(summary.expiredCustomers);
            },
            error: () => this.loadFailed.set(true)
        });
    }
}
