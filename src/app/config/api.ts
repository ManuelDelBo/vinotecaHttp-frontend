import { environment } from '../../environments/environment';

/**
 * Origen del backend. Vacía cuando la tienda y la API se sirven juntas (detrás de Caddy): los pedidos van a rutas
 * relativas `/api/...`. Se define en src/environments, no en cada servicio.
 */
export const API_URL: string = environment.apiUrl;

/**
 * true solo si `url` es un pedido a nuestra API: mismo origen y ruta dentro de `/api/`, después de resolverla como lo
 * hace el navegador. De esto depende que se envíe el token.
 */
export function isOwnApiUrl(url: string, apiUrl: string = API_URL, pageUrl: string = document.baseURI): boolean {
    try {
        return new URL(url, pageUrl).href.startsWith(new URL(`${apiUrl}/api/`, pageUrl).href);
    } catch {
        return false;
    }
}
