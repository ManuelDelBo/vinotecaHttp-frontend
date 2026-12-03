/**
 * Estado calculado por el backend a partir del interruptor y las fechas (hora de Argentina, inicio inclusivo y fin
 * exclusivo): INACTIVE (desactivada), SCHEDULED (activa pero todavía no empezó), ACTIVE (vigente) o EXPIRED (venció).
 */
export type ScheduleStatus = 'INACTIVE' | 'SCHEDULED' | 'ACTIVE' | 'EXPIRED';

/**
 * Campaña para la administración. Las fechas son «fecha y hora local de Argentina» sin zona, con la forma
 * `AAAA-MM-DDTHH:mm:ss` (ver shared/datetime/local-datetime.ts): nunca se convierten con `toISOString()`.
 */
export interface Campaign {
    id: string;
    name: string;
    description: string | null;
    slug: string;
    /** URL absoluta de la portada, o null si no tiene. */
    coverImageUrl: string | null;
    startAt: string;
    endAt: string;
    active: boolean;
    status: ScheduleStatus;
    promotionCount: number;
    /** «Enviar email al publicar»: se usa una sola vez, al publicar con la campaña ya vigente. */
    sendEmailOnPublish: boolean;
    /** Solo en la respuesta de publicar con la casilla marcada. */
    emailOutcome: PublishEmailOutcome | null;
    createdAt: string;
    updatedAt: string;
}

/** Alta o edición. Sin `slug` el backend lo genera (alta) o conserva el actual (edición). */
export interface CampaignRequest {
    name: string;
    description?: string | null;
    slug?: string | null;
    startAt: string;
    endAt: string;
    /** Solo lo puede pedir quien tiene CAMPAIGN_SEND_EMAIL; sin valor, el backend conserva el actual. */
    sendEmailOnPublish?: boolean;
}

export interface CampaignFilters {
    /** Nulo o ausente = todas. */
    active?: boolean | null;
}

/**
 * Qué pasó con el correo pedido al publicar. Solo viene en la respuesta de publicar, y solo si la casilla estaba marcada.
 * STARTED: el envío se inició (sigue en segundo plano). Los demás códigos significan que NO se envió, y `message` dice por
 * qué; la campaña se publicó igual.
 */
export type PublishEmailCode =
    | 'STARTED'
    | 'NOT_STARTED'
    | 'NOT_ALLOWED'
    | 'MAIL_DISABLED'
    | 'PROMOTIONS_DISABLED'
    | 'NO_RECIPIENTS'
    | 'COULD_NOT_START';

export interface PublishEmailOutcome {
    code: PublishEmailCode;
    message: string;
    recipients: number | null;
}
