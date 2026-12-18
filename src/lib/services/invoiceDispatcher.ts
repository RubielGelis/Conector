import axios from 'axios';
import prisma from '@/lib/prisma';
import {
    confirmDocumentInSource,
    extractPendingRecords,
    SourceConnectionConfig,
} from '@/lib/db/sourceClient';
import { resolveAuthHeaders } from '@/lib/providers/authHelper';
import { getFacturadorAdapter } from '@/lib/providers/registry';
import {
    extractNormalizedRecord,
    normalizeFacturadorCode,
    ProviderConfig,
} from '@/lib/providers/types';

export interface DispatchItemResult {
    documentId: number;
    facturador: string;
    configUsed: string;
    success: boolean;
    estado: string;
    statusCode: number;
    cufe?: string | null;
    trackId?: string | null;
    mensaje?: string | null;
    latenciaMs: number;
    transaccionId: number;
}

type FullConfig = SourceConnectionConfig & ProviderConfig & {
    activo: boolean;
    frecuencia_minutos: number;
    ultima_ejecucion: Date | null;
};

async function resolveTargetConfigForFacturador(
    facturadorCode: string,
    defaultConfig: FullConfig,
    allActiveConfigs?: FullConfig[]
): Promise<FullConfig> {
    const defaultCode = normalizeFacturadorCode(defaultConfig.api_facturador);
    if (defaultCode === facturadorCode || facturadorCode === 'GENERIC') {
        return defaultConfig;
    }

    const pool =
        allActiveConfigs ||
        ((await prisma.configuracionConexion.findMany({
            where: { activo: true },
        })) as unknown as FullConfig[]);

    const matched = pool.find(
        (c) => normalizeFacturadorCode(c.api_facturador) === facturadorCode
    );

    if (!matched) {
        throw new Error(
            `No existe una configuración activa en Conector para el facturador "${facturadorCode}" retornado por la base de datos.`
        );
    }
    return matched;
}

export async function dispatchSingleRecord(
    rawRecord: Record<string, any>,
    sourceConfig: FullConfig,
    allActiveConfigs?: FullConfig[]
): Promise<DispatchItemResult> {
    const startTime = Date.now();
    const normalized = extractNormalizedRecord(rawRecord, sourceConfig.api_facturador);
    const targetConfig = await resolveTargetConfigForFacturador(
        normalized.facturador,
        sourceConfig,
        allActiveConfigs
    );

    const adapter = getFacturadorAdapter(normalized.facturador);
    let statusCode = 500;
    let resPayloadStr = '';
    let reqPayloadStr = JSON.stringify(normalized.payload);
    let estado: 'ACEPTADO' | 'ENVIADO' | 'RECHAZADO' | 'ERROR' = 'ERROR';
    let success = false;
    let cufe: string | null = null;
    let trackId: string | null = null;
    let mensaje: string | null = null;

    try {
        const authHeaders = await resolveAuthHeaders(targetConfig);
        const built = adapter.buildRequest(normalized, targetConfig, authHeaders);
        reqPayloadStr = built.reqPayloadStr;

        const apiResponse = await axios.post(built.url, built.body, {
            headers: built.headers,
            timeout: 30000,
        });

        statusCode = apiResponse.status;
        resPayloadStr =
            typeof apiResponse.data === 'string'
                ? apiResponse.data
                : JSON.stringify(apiResponse.data);

        const parsed = adapter.parseResponse(statusCode, apiResponse.data);
        success = parsed.success;
        estado = parsed.estado;
        cufe = parsed.cufe || null;
        trackId = parsed.trackId || null;
        mensaje = parsed.mensaje || null;
    } catch (apiError: any) {
        statusCode = apiError.response?.status || 500;
        const rawErrData = apiError.response?.data || apiError.message;
        resPayloadStr =
            typeof rawErrData === 'string' ? rawErrData : JSON.stringify(rawErrData);
        estado = 'ERROR';
        success = false;
        mensaje = apiError.message || 'Error enviando documento al facturador';

        await prisma.logAuditoria.create({
            data: {
                accion: 'ERROR_SISTEMA',
                descripcion: `Error enviando documento ${normalized.documentId} (${normalized.facturador}) en ${targetConfig.nombre_proceso}`,
                metadata: {
                    error: apiError.message,
                    configId: targetConfig.id,
                    documentId: normalized.documentId,
                    facturador: normalized.facturador,
                },
            },
        });
    }

    const latenciaMs = Date.now() - startTime;

    // Confirmar resultado en la base de datos origen (PostgreSQL o SQL Server)
    try {
        await confirmDocumentInSource(sourceConfig, {
            documentId: normalized.documentId,
            facturador: normalized.facturador,
            statusCode,
            estado,
            cufe,
            respuesta: resPayloadStr,
            latenciaMs,
        });
    } catch (confirmErr: any) {
        await prisma.logAuditoria.create({
            data: {
                accion: 'ERROR_SISTEMA',
                descripcion: `Error ejecutando confirmación (${sourceConfig.sp_confirmacion}) para doc ${normalized.documentId}`,
                metadata: {
                    error: confirmErr.message,
                    configId: sourceConfig.id,
                    documentId: normalized.documentId,
                },
            },
        });
    }

    const tx = await prisma.transaccion.create({
        data: {
            config_id: targetConfig.id,
            req_payload: reqPayloadStr,
            res_payload: resPayloadStr,
            status_code: statusCode,
            latencia_ms: latenciaMs,
        },
    });

    return {
        documentId: normalized.documentId,
        facturador: normalized.facturador,
        configUsed: targetConfig.nombre_proceso,
        success,
        estado,
        statusCode,
        cufe,
        trackId,
        mensaje,
        latenciaMs,
        transaccionId: tx.id,
    };
}

export async function processConfigBatch(
    config: FullConfig,
    allActiveConfigs?: FullConfig[]
) {
    const records = await extractPendingRecords(config, {
        facturador: config.api_facturador || null,
        invoiceId: null,
    });

    const results: DispatchItemResult[] = [];
    for (const record of records) {
        const res = await dispatchSingleRecord(record, config, allActiveConfigs);
        results.push(res);
    }

    await prisma.configuracionConexion.update({
        where: { id: config.id },
        data: { ultima_ejecucion: new Date() },
    });

    return {
        config: config.nombre_proceso,
        facturador: config.api_facturador,
        motor: config.db_motor || 'MSSQL',
        records: records.length,
        results,
    };
}

export interface RealtimeDispatchRequest {
    invoiceId: number;
    facturador?: string | null;
    tipoDocumento?: string | null; // '01' (FV), '91' (NC), '92' (ND)
    configId?: number | null;
    dryRun?: boolean;
}

function normalizeTipoDocumentoHint(raw?: string | null): 'FV' | 'NC' | 'ND' | null {
    if (!raw) return null;
    const upper = raw.trim().toUpperCase();
    if (upper === '91' || upper.includes('CREDITO') || upper === 'NC') return 'NC';
    if (upper === '92' || upper.includes('DEBITO') || upper === 'ND') return 'ND';
    if (upper === '01' || upper.includes('FACTURA') || upper === 'FV') return 'FV';
    return null;
}

function configMatchesTipoDocumento(cfg: FullConfig, tipoHint: 'FV' | 'NC' | 'ND' | null): boolean {
    if (!tipoHint) return true;
    const text = `${cfg.nombre_proceso} ${cfg.sp_consulta}`.toUpperCase();
    if (tipoHint === 'NC') return text.includes('NC') || text.includes('CREDITO');
    if (tipoHint === 'ND') return text.includes('ND') || text.includes('DEBITO');
    return !text.includes('_NC_') && !text.includes('CREDITO') && !text.includes('_ND_') && !text.includes('DEBITO');
}

export async function dispatchRealtimeInvoice(req: RealtimeDispatchRequest) {
    const allActiveConfigs = (await prisma.configuracionConexion.findMany({
        where: { activo: true },
        orderBy: { id: 'asc' },
    })) as unknown as FullConfig[];

    if (allActiveConfigs.length === 0) {
        throw new Error('No existen configuraciones activas en Conector.');
    }

    const tipoHint = normalizeTipoDocumentoHint(req.tipoDocumento);

    // 1. Determinar configuración origen (prioridad: configId -> facturador+tipo -> POSTGRES+tipo -> primera activa)
    let sourceConfig: FullConfig | undefined;

    if (req.configId) {
        sourceConfig = allActiveConfigs.find((c) => c.id === Number(req.configId));
    } else if (req.facturador) {
        const norm = normalizeFacturadorCode(req.facturador);
        sourceConfig =
            allActiveConfigs.find(
                (c) => normalizeFacturadorCode(c.api_facturador) === norm && configMatchesTipoDocumento(c, tipoHint)
            ) ||
            allActiveConfigs.find((c) => normalizeFacturadorCode(c.api_facturador) === norm);
    }

    if (!sourceConfig) {
        sourceConfig =
            allActiveConfigs.find(
                (c) => (c.db_motor || '').toUpperCase() === 'POSTGRES' && configMatchesTipoDocumento(c, tipoHint)
            ) ||
            allActiveConfigs.find((c) => (c.db_motor || '').toUpperCase() === 'POSTGRES') ||
            allActiveConfigs[0];
    }

    // 2. Consultar en la BD origen la factura específica (el SP devuelve la columna `facturador`)
    const records = await extractPendingRecords(sourceConfig, {
        facturador: req.facturador ? normalizeFacturadorCode(req.facturador) : null,
        invoiceId: req.invoiceId,
    });

    if (!records || records.length === 0) {
        return {
            found: false,
            message: `No se encontró la factura ${req.invoiceId} pendiente para facturación electrónica.`,
        };
    }

    const firstRecord = records[0];
    const normalized = extractNormalizedRecord(firstRecord, sourceConfig.api_facturador);
    const targetConfig = await resolveTargetConfigForFacturador(
        normalized.facturador,
        sourceConfig,
        allActiveConfigs
    );

    if (req.dryRun) {
        const adapter = getFacturadorAdapter(normalized.facturador);
        const built = adapter.buildRequest(normalized, targetConfig, {});
        return {
            found: true,
            dryRun: true,
            documentId: normalized.documentId,
            facturador: normalized.facturador,
            configUsed: targetConfig.nombre_proceso,
            endpoint: built.url,
            payload: built.body,
        };
    }

    // 3. Enviar en tiempo real al facturador detectado
    const result = await dispatchSingleRecord(firstRecord, sourceConfig, allActiveConfigs);
    return {
        found: true,
        dryRun: false,
        ...result,
    };
}
