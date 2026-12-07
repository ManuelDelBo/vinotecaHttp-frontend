export type GeocodingFailureType = 'connection' | 'timeout' | 'rate-limit' | 'unavailable' | 'invalid' | 'unexpected';

export interface GeocodingFailure {
  type: GeocodingFailureType;
  message: string;
}

const MANUAL = 'Podés agregar la dirección manualmente y marcar el punto en el mapa.';

/** Traduce un error del backend de geocodificación. "Sin resultados" no pasa por acá: es una respuesta correcta. */
export function describeFailure(error: any): GeocodingFailure {
  const status: number = error?.status ?? -1;
  const code: string = error?.error?.code ?? '';
  const sent: string = typeof error?.error === 'string' ? error.error.trim() : error?.error?.message ?? '';

  if (status === 0) {
    return { type: 'connection', message: `No pudimos conectar. Revisá tu conexión. ${MANUAL}` };
  }

  if (status === 504 || code === 'GEOCODING_TIMEOUT') {
    return {
      type: 'timeout',
      message: `El servicio de mapas tardó demasiado en responder. La dirección puede existir: reintentá. ${MANUAL}`
    };
  }

  if (status === 429) {
    return { type: 'rate-limit', message: `${sent || 'Se alcanzó el límite de búsquedas. Probá en un momento.'} ${MANUAL}` };
  }

  if (status === 502 || status === 503) {
    return { type: 'unavailable', message: `El servicio de mapas no está disponible en este momento. ${MANUAL}` };
  }

  if (status === 400 && sent) {
    return { type: 'invalid', message: sent };
  }

  return { type: 'unexpected', message: `Ocurrió un error inesperado al buscar. ${MANUAL}` };
}
