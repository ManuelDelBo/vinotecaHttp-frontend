import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Mismas reglas que el backend (`CampaignService`): el backend sigue siendo quien decide. */
export const CAMPAIGN_NAME_MAX = 255;
export const CAMPAIGN_DESCRIPTION_MAX = 2000;
export const CAMPAIGN_SLUG_MAX = 120;

/** Minúsculas, números y guiones; sin guiones al inicio, al final ni repetidos. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Slug sugerido a partir de un nombre («Fin de Semana Ñandú» → `fin-de-semana-nandu`). Es la misma transformación que
 * hace el backend cuando no se le da un slug.
 */
export function slugify(text: string): string {
    const slug = (text ?? '')
        .normalize('NFD')
        .replace(/\p{M}+/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    return slug.length > CAMPAIGN_SLUG_MAX ? slug.slice(0, CAMPAIGN_SLUG_MAX).replace(/-+$/g, '') : slug;
}

/** Validador del slug: opcional (vacío = que lo genere el backend) y, si hay, con el formato permitido. */
export function slugValidator(control: AbstractControl): ValidationErrors | null {
    const value = String(control.value ?? '').trim();

    if (!value) {
        return null;
    }

    if (value.length > CAMPAIGN_SLUG_MAX) {
        return { slugLength: true };
    }

    return SLUG_PATTERN.test(value) ? null : { slugFormat: true };
}

// ---------------------------------------------------------------------------------------------------------------------
// Portada
// ---------------------------------------------------------------------------------------------------------------------

export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

const COVER_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Mensaje si el archivo no sirve como portada (JPG, PNG o WEBP de hasta 5 MB), o null. El backend revisa el contenido real. */
export function coverProblem(file: Pick<File, 'name' | 'size' | 'type'> | null | undefined): string | null {
    if (!file) {
        return 'Elegí una imagen.';
    }

    const extension = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';

    if (!COVER_EXTENSIONS.includes(extension) || (file.type && !COVER_TYPES.includes(file.type))) {
        return 'La portada tiene que ser una imagen JPG, PNG o WEBP.';
    }

    if (file.size <= 0) {
        return 'El archivo está vacío.';
    }

    if (file.size > COVER_MAX_BYTES) {
        return 'La imagen tiene que pesar menos de 5 MB.';
    }

    return null;
}

/** Dirección pública de la campaña, para mostrar como vista previa: `<sitio>/campaigns/<slug>`. */
export function campaignPublicPath(slug: string): string {
    return `/campaigns/${slug}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Etiquetas
// ---------------------------------------------------------------------------------------------------------------------

/** Nombres de los campos del backend para los mensajes de validación (`apiErrorMessage`). */
export const CAMPAIGN_FIELD_LABELS: Record<string, string> = {
    name: 'nombre',
    description: 'descripción',
    slug: 'slug',
    startAt: 'inicio',
    endAt: 'fin'
};

/** Cómo se llama cada estado para una campaña (el interruptor es «publicada»). */
export const CAMPAIGN_STATUS_LABELS: Record<'INACTIVE' | 'SCHEDULED' | 'ACTIVE' | 'EXPIRED', string> = {
    INACTIVE: 'No publicada',
    SCHEDULED: 'Publicada, programada',
    ACTIVE: 'Publicada y vigente',
    EXPIRED: 'Vencida'
};
