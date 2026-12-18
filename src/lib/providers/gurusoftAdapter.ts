import {
    BuiltProviderRequest,
    FacturadorAdapter,
    NormalizedSourceRecord,
    ParsedProviderResponse,
    ProviderConfig,
} from './types';
import { buildFacturaConsumidorFinalXml } from '@/lib/builders/facturaConsumidorFinal';
import { buildFacturaConsumidorFinalRestJson } from '@/lib/builders/facturaConsumidorFinalRest';

export const gurusoftAdapter: FacturadorAdapter = {
    code: 'GURUSOFT',

    buildRequest(
        record: NormalizedSourceRecord,
        config: ProviderConfig,
        authHeaders: Record<string, string>
    ): BuiltProviderRequest {
        const headers: Record<string, string> = { ...authHeaders };

        if (config.api_tipo === 'SOAP') {
            headers['Content-Type'] = 'text/xml;charset=UTF-8';
            let xmlBody: string;
            if (record.rawRecord.xml_payload) {
                xmlBody = String(record.rawRecord.xml_payload);
            } else if (typeof record.payload === 'string' && record.payload.trim().startsWith('<')) {
                xmlBody = record.payload;
            } else {
                xmlBody = buildFacturaConsumidorFinalXml(config.api_user || '', record.payload);
            }
            return {
                url: config.api_url_base,
                headers,
                body: xmlBody,
                reqPayloadStr: xmlBody,
            };
        }

        headers['Content-Type'] = 'application/json';
        const body =
            record.payload && typeof record.payload === 'object'
                ? buildFacturaConsumidorFinalRestJson(record.payload)
                : record.payload;

        return {
            url: config.api_url_base,
            headers,
            body,
            reqPayloadStr: JSON.stringify(body),
        };
    },

    parseResponse(statusCode: number, data: any): ParsedProviderResponse {
        const obj = typeof data === 'object' && data !== null ? data : {};
        const cufe = obj.cufe || obj.codigoGeneracion || obj.selloRecibido || null;
        const httpOk = statusCode >= 200 && statusCode < 300;
        return {
            success: httpOk,
            estado: httpOk ? (cufe ? 'ACEPTADO' : 'ENVIADO') : 'ERROR',
            cufe,
            trackId: obj.id || null,
            mensaje: obj.mensaje || obj.message || null,
        };
    },
};

export const genericAdapter: FacturadorAdapter = {
    code: 'GENERIC',

    buildRequest(
        record: NormalizedSourceRecord,
        config: ProviderConfig,
        authHeaders: Record<string, string>
    ): BuiltProviderRequest {
        const headers: Record<string, string> = { ...authHeaders };

        if (config.api_tipo === 'SOAP') {
            headers['Content-Type'] = 'text/xml;charset=UTF-8';
            const reqPayloadStr =
                record.rawRecord.xml_payload ||
                (typeof record.payload === 'string'
                    ? record.payload
                    : `<soapenv:Envelope><soapenv:Body>${JSON.stringify(record.payload)}</soapenv:Body></soapenv:Envelope>`);
            return {
                url: config.api_url_base,
                headers,
                body: reqPayloadStr,
                reqPayloadStr,
            };
        }

        headers['Content-Type'] = 'application/json';
        return {
            url: config.api_url_base,
            headers,
            body: record.payload,
            reqPayloadStr: JSON.stringify(record.payload),
        };
    },

    parseResponse(statusCode: number, data: any): ParsedProviderResponse {
        const obj = typeof data === 'object' && data !== null ? data : {};
        const httpOk = statusCode >= 200 && statusCode < 300;
        return {
            success: httpOk,
            estado: httpOk ? 'ENVIADO' : 'ERROR',
            cufe: obj.cufe || obj.CUFE || null,
            trackId: obj.trackId || obj.id || null,
            mensaje: obj.mensaje || obj.message || null,
        };
    },
};
