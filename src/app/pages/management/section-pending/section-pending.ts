import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

/**
 * Marcador de las pantallas de campañas y promociones mientras se implementan por etapas. Las rutas y sus permisos ya
 * están definidos; cada etapa reemplaza este componente por la pantalla real. Se retira cuando no quede ninguna ruta
 * que lo use.
 */
@Component({
    selector: 'app-section-pending',
    imports: [RouterLink],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="pending">
            <h1>{{ title }}</h1>
            <p>Esta pantalla se habilita en una próxima etapa.</p>
            <a routerLink="/management" class="back">Volver a Gestión interna</a>
        </div>
    `,
    styles: [`
        :host { display: block; min-width: 0; color: var(--wine-text); }
        .pending { width: 100%; max-width: 760px; margin: 0 auto; padding: 60px 32px 90px; box-sizing: border-box; }
        h1 { margin: 0 0 12px; font: 500 clamp(28px, 4vw, 38px)/1.2 Georgia, 'Times New Roman', serif; letter-spacing: -.6px; }
        p { margin: 0 0 24px; color: var(--wine-muted); font-size: 15px; line-height: 1.6; }
        .back { color: var(--wine-primary); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    `]
})
export class SectionPending {
    readonly title: string = inject(ActivatedRoute).snapshot.data['title'] ?? 'Próximamente';
}
