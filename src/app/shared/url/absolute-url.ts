import { API_URL } from '../../config/api';

/**
 * URL absoluta de un recurso del backend (por ejemplo, la portada de una campaña: `/uploads/campaigns/x.jpg`). Las que ya
 * son absolutas (`http...`) se dejan como están; las vacías dan null.
 */
export function toAbsoluteUrl(url: string | null | undefined): string | null {
    if (!url) {
        return null;
    }

    return url.startsWith('http') ? url : `${API_URL}${url}`;
}
