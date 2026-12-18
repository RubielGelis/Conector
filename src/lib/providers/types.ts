export interface ProviderConfig {
    id: number;
    nombre_proceso: string;
    api_url_base: string;
    api_auth_url?: string | null;
    api_auth_tipo?: string | null;
    api_tipo: string;
    api_user?: string | null;
    api_pass_enc?: string | null;
    api_facturador?: string | null;
    api_extra_headers?: unknown;
    token_actual?: string | null;
    token_expiracion?: Date | null;
}

export interface NormalizedSourceRecord {
    documentId: number;
    facturador: string;
    tipoDocumento: string;
    payload: any;
    rawRecord: Record<string, any>;
}

export interface BuiltProviderRequest {
    url: string;
    headers: Record<string, string>;
    body: any;
    reqPayloadStr: string;
}

export interface ParsedProviderResponse {
    success: boolean;
    estado: 'ACEPTADO' | 'ENVIADO' | 'RECHAZADO' | 'ERROR';
    cufe?: string | null;
    trackId?: string | null;
    mensaje?: string | null;
}

export interface FacturadorAdapter {
    code: string;
    buildRequest(
        record: NormalizedSourceRecord,
        config: ProviderConfig,
        authHeaders: Record<string, string>
    ): BuiltProviderRequest;
    parseResponse(statusCode: number, data: any): ParsedProviderResponse;
}

export function normalizeFacturadorCode(raw?: string | null): string {
    if (!raw) return 'GENERIC';
    const clean = raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (clean.includes('SIESA')) return 'PT_SIESA';
    if (clean.includes('FACTURE') || clean.includes('ESTELA')) return 'FACTURE';
    if (clean.includes('GURUSOFT')) return 'GURUSOFT';
    return clean;
}

export function extractNormalizedRecord(
    raw: Record<string, any>,
    fallbackFacturador?: string | null
): NormalizedSourceRecord {
    const documentId = Number(
        raw.invoice_id ?? raw.document_id ?? raw.documento_id ?? raw.id ?? 0
    );

    const rawFacturador =
        raw.facturador ??
        raw.nombre_facturador ??
        raw.api_facturador ??
        raw.proveedor_tecnologico ??
        fallbackFacturador ??
        'GENERIC';

    const tipoDocumento = String(
        raw.tipo_documento ?? raw.tipoDocumento ?? '01'
    );

    let payload = raw.payload_final ?? raw.payload ?? raw.Resultado ?? raw.resultado ?? raw;
    if (typeof payload === 'string') {
        const trimmed = payload.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
                payload = JSON.parse(trimmed);
            } catch {
                // Mantener string si no es JSON válido (ej. XML)
            }
        }
    }

    return {
        documentId: Number.isFinite(documentId) ? documentId : 0,
        facturador: normalizeFacturadorCode(String(rawFacturador)),
        tipoDocumento,
        payload,
        rawRecord: raw,
    };
}
