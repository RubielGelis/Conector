import {
    BuiltProviderRequest,
    FacturadorAdapter,
    NormalizedSourceRecord,
    ParsedProviderResponse,
    ProviderConfig,
} from './types';

function mapCanonicalToFacture(canonical: any): any {
    // Si ya viene con estructura propia de Facture/Estela, respetar sin alterar
    if (!canonical || typeof canonical !== 'object' || canonical.DocumentType || canonical.Invoice) {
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
        documentType: header.tipo_documento || '01',
        prefix: header.prefijo || header.serie || '',
        number: String(header.consecutivo || header.numero || ''),
        issueDate: header.fecha_emision,
        issueTime: header.hora_emision || '00:00:00-05:00',
        currency: header.moneda || 'COP',
        exchangeRate: Number(header.tasa_cambio || 1),
        externalReference: header.numero_interno || undefined,
        resolution: header.resolucion || undefined,
        billingReference: docRef,
        issuer: {
            identificationNumber: emisor.nit || '',
            dv: emisor.dv || '',
            legalName: emisor.razon_social || '',
            email: emisor.correo || '',
            phone: emisor.telefono || '',
        },
        customer: {
            identificationType: receptor.tipo_identificacion || '31',
            identificationNumber: receptor.numero_identificacion || receptor.documento || '',
            legalName: receptor.razon_social || receptor.nombre || '',
            email: receptor.correo || '',
            address: receptor.direccion || '',
        },
        lines: items.map((item: any, idx: number) => ({
            lineNumber: idx + 1,
            code: item.codigo || String(item.producto_id || idx + 1),
            description: item.descripcion || 'Servicio de agencia de viajes',
            quantity: Number(item.cantidad || 1),
            unitMeasure: item.unidad_medida || '94',
            unitPrice: Number(item.precio_unitario || 0),
            lineExtensionAmount: Number(
                item.valor_total ?? Number(item.cantidad || 1) * Number(item.precio_unitario || 0)
            ),
            taxes: Array.isArray(item.impuestos)
                ? item.impuestos.map((imp: any) => ({
                      taxCode: imp.codigo_dian || '01',
                      taxPercentage: Number(imp.porcentaje || 0),
                      taxableAmount: Number(imp.base ?? item.valor_total ?? 0),
                      taxAmount: Number(imp.valor || 0),
                  }))
                : [],
        })),
        paymentMeans: pagos.map((p: any) => ({
            paymentMeanCode: p.codigo_dian || p.metodo || '10',
            amount: Number(p.monto || 0),
            reference: p.referencia || undefined,
        })),
        totals: {
            lineExtensionAmount: Number(totales.subtotal ?? totales.bruto ?? 0),
            taxAmount: Number(totales.impuestos ?? 0),
            payableAmount: Number(totales.total ?? 0),
        },
        notes: canonical.agencia ? JSON.stringify(canonical.agencia) : undefined,
    };
}

export const factureAdapter: FacturadorAdapter = {
    code: 'FACTURE',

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
            : mapCanonicalToFacture(record.payload);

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
            obj.uuid ||
            obj.data?.cufe ||
            obj.document?.cufe ||
            null;
        const trackId = obj.trackId || obj.TrackId || obj.id || obj.data?.trackId || null;
        const rawStatus = String(obj.status || obj.estado || obj.StatusDescription || '').toUpperCase();
        const mensaje =
            obj.message ||
            obj.mensaje ||
            obj.StatusMessage ||
            obj.error ||
            (typeof data === 'string' ? data.slice(0, 500) : null);

        const httpOk = statusCode >= 200 && statusCode < 300;
        const rejected = rawStatus.includes('REJECT') || rawStatus.includes('RECHAZ') || obj.isValid === false || obj.success === false;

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
            mensaje: mensaje || 'Documento enviado a Facture',
        };
    },
};
