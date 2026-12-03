import { TestBed } from '@angular/core/testing';

import { BadgeKind, StatusBadge } from './status-badge';

describe('StatusBadge', () => {
    const render = async (kind: BadgeKind, label?: string) => {
        await TestBed.configureTestingModule({ imports: [StatusBadge] }).compileComponents();

        const fixture = TestBed.createComponent(StatusBadge);
        fixture.componentRef.setInput('kind', kind);
        if (label !== undefined) {
            fixture.componentRef.setInput('label', label);
        }
        fixture.detectChanges();

        const badge = fixture.nativeElement.querySelector('.badge') as HTMLElement;

        return { text: (badge.textContent ?? '').trim(), tone: badge.dataset['tone'] };
    };

    it.each([
        ['INACTIVE', 'Inactiva', 'muted'],
        ['SCHEDULED', 'Programada', 'info'],
        ['ACTIVE', 'Vigente', 'good'],
        ['EXPIRED', 'Vencida', 'bad'],
        ['APPLYING', 'Aplicándose', 'good'],
        ['NOT_APPLYING', 'Activa, no se aplica', 'warn'],
        ['UNKNOWN', 'Activa (campaña sin verificar)', 'muted']
    ] as const)('shows %s as "%s" (%s)', async (kind, text, tone) => {
        expect(await render(kind)).toEqual({ text, tone });
    });

    it('lets the caller choose the text without losing the tone', async () => {
        expect(await render('ACTIVE', 'Publicada')).toEqual({ text: 'Publicada', tone: 'good' });
    });
});
