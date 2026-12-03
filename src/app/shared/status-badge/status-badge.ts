import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { EFFECTIVE_LABELS, SCHEDULE_STATUS_LABELS } from '../promotion/promotion-labels';

/**
 * Tipos de insignia: los estados que calcula el backend para campañas y promociones (INACTIVE, SCHEDULED, ACTIVE,
 * EXPIRED) y los estados efectivos de una promoción (APPLYING, NOT_APPLYING, UNKNOWN), que distinguen «activa» de
 * «realmente aplicándose».
 */
export type BadgeKind =
    | 'INACTIVE' | 'SCHEDULED' | 'ACTIVE' | 'EXPIRED'
    | 'APPLYING' | 'NOT_APPLYING' | 'UNKNOWN';

type Tone = 'good' | 'warn' | 'info' | 'muted' | 'bad';

const TONES: Record<BadgeKind, Tone> = {
    ACTIVE: 'good',
    APPLYING: 'good',
    SCHEDULED: 'info',
    NOT_APPLYING: 'warn',
    UNKNOWN: 'muted',
    INACTIVE: 'muted',
    EXPIRED: 'bad'
};

const DEFAULT_LABELS: Record<BadgeKind, string> = {
    INACTIVE: SCHEDULE_STATUS_LABELS.INACTIVE,
    SCHEDULED: SCHEDULE_STATUS_LABELS.SCHEDULED,
    ACTIVE: SCHEDULE_STATUS_LABELS.ACTIVE,
    EXPIRED: SCHEDULE_STATUS_LABELS.EXPIRED,
    APPLYING: EFFECTIVE_LABELS.APPLYING,
    NOT_APPLYING: EFFECTIVE_LABELS.NOT_APPLYING,
    UNKNOWN: EFFECTIVE_LABELS.UNKNOWN
};

/**
 * Insignia de estado de campañas y promociones. El color nunca es lo único que dice el estado: siempre lleva el texto.
 *
 *   <app-status-badge [kind]="campaign.status" />
 *   <app-status-badge [kind]="effective.code" [label]="effective.label" />
 */
@Component({
    selector: 'app-status-badge',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `<span class="badge" [attr.data-tone]="tone()" [attr.data-kind]="kind()">
        <span class="dot" aria-hidden="true"></span>{{ text() }}
    </span>`,
    styles: [`
        :host { display: inline-block; max-width: 100%; }
        .badge {
            --badge-fg: #4b4249;
            --badge-bg: color-mix(in srgb, var(--badge-fg) 11%, transparent);
            display: inline-flex;
            align-items: center;
            gap: 7px;
            max-width: 100%;
            padding: 4px 11px 4px 9px;
            border: 1px solid color-mix(in srgb, var(--badge-fg) 28%, transparent);
            border-radius: 999px;
            background: var(--badge-bg);
            color: var(--badge-fg);
            font-size: 12px;
            font-weight: 600;
            line-height: 1.4;
            white-space: nowrap;
        }
        .dot {
            flex: none;
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: currentColor;
        }
        .badge[data-tone='good'] { --badge-fg: #1f6b45; }
        .badge[data-tone='warn'] { --badge-fg: #8a5a00; }
        .badge[data-tone='info'] { --badge-fg: #29568c; }
        .badge[data-tone='bad'] { --badge-fg: #9b2f38; }
        .badge[data-tone='muted'] { --badge-fg: #5f565c; }
        .badge[data-tone='muted'] .dot { background: transparent; border: 2px solid currentColor; box-sizing: border-box; }
        :host-context(html.dark) .badge[data-tone='good'] { --badge-fg: #7fd1a5; }
        :host-context(html.dark) .badge[data-tone='warn'] { --badge-fg: #e8c06a; }
        :host-context(html.dark) .badge[data-tone='info'] { --badge-fg: #8db8ee; }
        :host-context(html.dark) .badge[data-tone='bad'] { --badge-fg: #f0959c; }
        :host-context(html.dark) .badge[data-tone='muted'] { --badge-fg: #c7b9c2; }
    `]
})
export class StatusBadge {
    readonly kind = input.required<BadgeKind>();
    /** Texto propio; por defecto, el de cada estado. */
    readonly label = input('');

    readonly tone = computed(() => TONES[this.kind()] ?? 'muted');
    readonly text = computed(() => this.label() || DEFAULT_LABELS[this.kind()] || '');
}
