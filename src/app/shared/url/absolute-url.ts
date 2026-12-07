import { API_URL } from '../../config/api';

/**
 * URL absoluta de un recurso. Las imágenes llegan ya absolutas (Cloudinary); una ruta relativa se resuelve contra el
 * backend. Las que ya son absolutas (`http...`) se dejan como están; las vacías dan null.
 */
export function toAbsoluteUrl(url: string | null | undefined): string | null {
    if (!url) {
        return null;
    }

    return url.startsWith('http') ? url : `${API_URL}${url}`;
}
