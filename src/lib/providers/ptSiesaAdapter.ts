import {
    BuiltProviderRequest,
    FacturadorAdapter,
    NormalizedSourceRecord,
    ParsedProviderResponse,
    ProviderConfig,
} from './types';

function mapCanonicalToPtSiesa(canonical: any): any {
    // Si ya trae estructura propia de Siesa o passthrough, respetar sin alterar
    if (!canonical || typeof canonical !== 'object' || canonical.encabezado || canonical.Documento) {
        return canonical;
    }

    const header = canonical.factura || canonical.header || {};
    const emisor = canonical.emisor || {};
    const receptor = canonical.receptor || canonical.adquirente || canonical.cliente || {};
    const items = Array.isArray(canonical.detalles || canonical.items) ? (canonical.detalles || canonical.items) : [];
    const totales = canonical.totales || {};
    const pagos = Array.isArray(canonical.pagos) ? canonical.pagos : [];
    const docRef = canonical.documento_referencia || header.documento_referencia || undefined;

    return {
        encabezado: {
            version_lote: '1.0',
            tipodocumento: header.tipo_documento || '01',
            fecha_emision: header.fecha_emision,
            hora_emision: header.hora_emision || '00:00:00-05:00',
            prefijo: header.prefijo || header.serie || '',
            consecutivo: String(header.consecutivo || header.numero || ''),
            moneda: header.moneda || 'COP',
            tasa_cambio: Number(header.tasa_cambio || 1),
            resolucion: header.resolucion || undefined,
            referencia_interna: header.numero_interno || undefined,
            documento_referencia: docRef,
        },
        emisor: {
            nit: emisor.nit || '',
            dv: emisor.dv || '',
            razon_social: emisor.razon_social || '',
            correo: emisor.correo || '',
            telefono: emisor.telefono || '',
            sucursal: emisor.sucursal_codigo || '',
        },
        adquirente: {
            tipo_identificacion: receptor.tipo_identificacion || '31',
            numero_identificacion: receptor.numero_identificacion || receptor.documento || '',
            razon_social: receptor.razon_social || receptor.nombre || '',
            correo: receptor.correo || '',
            direccion: receptor.direccion || '',
        },
        totales: {
            bruto: Number(totales.subtotal ?? totales.bruto ?? 0),
            impuestos: Number(totales.impuestos ?? 0),
            total: Number(totales.total ?? 0),
        },
        pagos: pagos.map((p: any) => ({
            medio_pago: p.codigo_dian || p.metodo || '10',
            monto: Number(p.monto || 0),
            referencia: p.referencia || undefined,
        })),
        detalles: items.map((item: any, idx: number) => ({
            consecutivo: idx + 1,
            codigo_producto: item.codigo || String(item.producto_id || idx + 1),
            descripcion: item.descripcion || 'Servicio de agencia de viajes',
            cantidad: Number(item.cantidad || 1),
            unidad_medida: item.unidad_medida || '94',
            precio_unitario: Number(item.precio_unitario || 0),
            valor_total: Number(item.valor_total ?? Number(item.cantidad || 1) * Number(item.precio_unitario || 0)),
            impuestos: Array.isArray(item.impuestos)
                ? item.impuestos.map((imp: any) => ({
                      id: imp.codigo_dian || '01',
                      porcentaje: Number(imp.porcentaje || 0),
                      base: Number(imp.base ?? item.valor_total ?? 0),
                      valor: Number(imp.valor || 0),
                  }))
                : [],
        })),
        extension_agencia: canonical.agencia || undefined,
    };
}

export const ptSiesaAdapter: FacturadorAdapter = {
    code: 'PT_SIESA',

    buildRequest(
        record: NormalizedSourceRecord,
        config: ProviderConfig,
        authHeaders: Record<string, string>
    ): BuiltProviderRequest {
        const headers: Record<string, string> = { ...authHeaders };

        if (config.api_tipo === 'SOAP') {
            headers['Content-Type'] = 'text/xml;charset=UTF-8';
            const xmlBody =
                record.rawRecord.xml_payload ||
                (typeof record.payload === 'string'
                    ? record.payload
                    : `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body>${JSON.stringify(record.payload)}</soapenv:Body></soapenv:Envelope>`);
            return {
                url: config.api_url_base,
                headers,
                body: xmlBody,
                reqPayloadStr: String(xmlBody),
            };
        }

        headers['Content-Type'] = 'application/json';
        headers['Accept'] = 'application/json';
        const body = record.rawRecord.payload_final
            ? record.payload
            : mapCanonicalToPtSiesa(record.payload);

        return {
            url: config.api_url_base,
            headers,
            body,
            reqPayloadStr: JSON.stringify(body),
        };
    },

    parseResponse(statusCode: number, data: any): ParsedProviderResponse {
        const obj = typeof data === 'object' && data !== null ? data : {};
        const cufe =
            obj.cufe ||
            obj.CUFE ||
            obj.cude ||
            obj.CUDE ||
            obj.data?.cufe ||
            obj.resultado?.cufe ||
            null;
        const trackId = obj.trackId || obj.track_id || obj.idTransaccion || null;
        const rawResultado = String(obj.resultado || obj.estado || obj.status || '').toUpperCase();
        const mensaje =
            obj.mensaje_dian ||
            obj.mensaje ||
            obj.message ||
            obj.error ||
            (typeof data === 'string' ? data.slice(0, 500) : null);

        const httpOk = statusCode >= 200 && statusCode < 300;
        const rejected = rawResultado.includes('RECHAZ') || rawResultado.includes('ERROR') || obj.success === false;

        if (!httpOk) {
            return { success: false, estado: 'ERROR', cufe, trackId, mensaje };
        }
        if (rejected) {
            return { success: false, estado: 'RECHAZADO', cufe, trackId, mensaje };
        }
        return {
            success: true,
            estado: cufe ? 'ACEPTADO' : 'ENVIADO',
            cufe,
            trackId,
            mensaje: mensaje || 'Documento enviado a PT Siesa',
        };
    },
};
