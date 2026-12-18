import sql from 'mssql';
import { Client as PgClient } from 'pg';
import { decrypt } from '@/lib/crypto';

export type DbMotor = 'MSSQL' | 'POSTGRES';

export interface SourceConnectionConfig {
    id: number;
    nombre_proceso: string;
    db_motor?: string | null;
    db_host: string;
    db_port?: number | null;
    db_schema?: string | null;
    db_name: string;
    db_user: string;
    db_pass_enc: string;
    sp_consulta: string;
    sp_confirmacion: string;
    api_facturador?: string | null;
}

export interface ExtractOptions {
    facturador?: string | null;
    invoiceId?: number | null;
}

export interface ConfirmDocumentParams {
    documentId: number;
    facturador: string;
    statusCode: number;
    estado: string;
    cufe?: string | null;
    respuesta?: string | null;
    latenciaMs: number;
}

export interface SourceTestResult {
    success: boolean;
    motor: DbMotor;
    message: string;
    serverTime?: string;
    details?: string;
}

const SAFE_IDENTIFIER_REGEX = /^[a-zA-Z0-9_."]+$/;

function sanitizeRoutineName(name: string): string {
    const trimmed = name.trim();
    if (!trimmed || !SAFE_IDENTIFIER_REGEX.test(trimmed)) {
        throw new Error(`Nombre de procedimiento/función inválido: "${name}"`);
    }
    return trimmed;
}

export function getNormalizedMotor(motor?: string | null): DbMotor {
    return (motor || 'MSSQL').toUpperCase() === 'POSTGRES' ? 'POSTGRES' : 'MSSQL';
}

function buildMssqlConfig(config: SourceConnectionConfig, password: string): sql.config {
    const hostParts = config.db_host.replace('/', '\\').split('\\');
    const server = hostParts[0];
    const instanceName = hostParts.length > 1 ? hostParts[1] : undefined;

    return {
        user: config.db_user,
        password,
        database: config.db_name,
        server,
        port: config.db_port || undefined,
        pool: {
            max: 10,
            min: 0,
            idleTimeoutMillis: 30000,
        },
        options: {
            encrypt: false,
            trustServerCertificate: true,
            instanceName,
        },
    };
}

function buildPgClient(config: SourceConnectionConfig, password: string): PgClient {
    return new PgClient({
        host: config.db_host,
        port: config.db_port || 5432,
        database: config.db_name,
        user: config.db_user,
        password,
        connectionTimeoutMillis: 10000,
    });
}

export async function testSourceConnection(config: SourceConnectionConfig): Promise<SourceTestResult> {
    const motor = getNormalizedMotor(config.db_motor);
    const password = decrypt(config.db_pass_enc);

    if (motor === 'POSTGRES') {
        const client = buildPgClient(config, password);
        try {
            await client.connect();
            const res = await client.query('SELECT NOW() AS server_time, current_database() AS db_name');
            return {
                success: true,
                motor,
                message: `Conexión exitosa a PostgreSQL (${res.rows[0]?.db_name || config.db_name})`,
                serverTime: res.rows[0]?.server_time ? String(res.rows[0].server_time) : undefined,
            };
        } finally {
            await client.end().catch(() => {});
        }
    }

    const pool = await new sql.ConnectionPool(buildMssqlConfig(config, password)).connect();
    try {
        const result = await pool.request().query('SELECT GETDATE() as serverTime');
        return {
            success: true,
            motor,
            message: 'Conexión exitosa a SQL Server',
            serverTime: result.recordset[0]?.serverTime ? String(result.recordset[0].serverTime) : undefined,
        };
    } finally {
        await pool.close().catch(() => {});
    }
}

export async function extractPendingRecords(
    config: SourceConnectionConfig,
    options: ExtractOptions = {}
): Promise<Record<string, any>[]> {
    const motor = getNormalizedMotor(config.db_motor);
    const password = decrypt(config.db_pass_enc);
    const routine = sanitizeRoutineName(config.sp_consulta);

    if (motor === 'POSTGRES') {
        const client = buildPgClient(config, password);
        try {
            await client.connect();
            if (config.db_schema && SAFE_IDENTIFIER_REGEX.test(config.db_schema)) {
                await client.query(`SET search_path TO ${config.db_schema}, public`);
            }

            const facturadorParam = options.facturador !== undefined ? options.facturador : (config.api_facturador || null);
            const invoiceIdParam = options.invoiceId ?? null;

            // Intentar firma completa: fn(p_facturador, p_invoice_id)
            try {
                const res = await client.query(
                    `SELECT * FROM ${routine}($1::text, $2::integer)`,
                    [facturadorParam, invoiceIdParam]
                );
                return res.rows || [];
            } catch (err: any) {
                if (err?.code !== '42883') throw err;
            }

            // Fallback firma de 1 parámetro: fn(p_facturador)
            try {
                const res = await client.query(
                    `SELECT * FROM ${routine}($1::text)`,
                    [facturadorParam]
                );
                return res.rows || [];
            } catch (err: any) {
                if (err?.code !== '42883') throw err;
            }

            // Fallback firma sin parámetros: fn()
            const res = await client.query(`SELECT * FROM ${routine}()`);
            return res.rows || [];
        } finally {
            await client.end().catch(() => {});
        }
    }

    // SQL Server
    const pool = await new sql.ConnectionPool(buildMssqlConfig(config, password)).connect();
    try {
        const req = pool.request();
        const queryRes = await req.execute(routine);
        return (queryRes.recordsets as any[])[0] || [];
    } finally {
        await pool.close().catch(() => {});
    }
}

export async function confirmDocumentInSource(
    config: SourceConnectionConfig,
    params: ConfirmDocumentParams
): Promise<void> {
    if (!config.sp_confirmacion || !config.sp_confirmacion.trim()) {
        return;
    }

    const motor = getNormalizedMotor(config.db_motor);
    const password = decrypt(config.db_pass_enc);
    const routine = sanitizeRoutineName(config.sp_confirmacion);

    if (motor === 'POSTGRES') {
        const client = buildPgClient(config, password);
        try {
            await client.connect();
            if (config.db_schema && SAFE_IDENTIFIER_REGEX.test(config.db_schema)) {
                await client.query(`SET search_path TO ${config.db_schema}, public`);
            }

            const fullArgs = [
                params.documentId,
                params.facturador,
                params.statusCode,
                params.estado,
                params.cufe || null,
                params.respuesta || null,
                params.latenciaMs,
            ];

            // 1. Intentar CALL PROCEDURE con 7 argumentos
            try {
                await client.query(
                    `CALL ${routine}($1::integer, $2::text, $3::integer, $4::text, $5::text, $6::text, $7::integer)`,
                    fullArgs
                );
                return;
            } catch (err: any) {
                // 42809 = wrong_object_type (es FUNCTION, no PROCEDURE), 42883 = undefined_function
                if (err?.code !== '42809' && err?.code !== '42883') throw err;
            }

            // 2. Intentar SELECT FUNCTION con 7 argumentos
            try {
                await client.query(
                    `SELECT ${routine}($1::integer, $2::text, $3::integer, $4::text, $5::text, $6::text, $7::integer)`,
                    fullArgs
                );
                return;
            } catch (err: any) {
                if (err?.code !== '42883') throw err;
            }

            // 3. Fallback legacy (3 argumentos: document_id, latencia, status)
            try {
                await client.query(
                    `CALL ${routine}($1::integer, $2::integer, $3::integer)`,
                    [params.documentId, params.latenciaMs, params.statusCode]
                );
            } catch (err: any) {
                if (err?.code === '42809') {
                    await client.query(
                        `SELECT ${routine}($1::integer, $2::integer, $3::integer)`,
                        [params.documentId, params.latenciaMs, params.statusCode]
                    );
                } else {
                    throw err;
                }
            }
        } finally {
            await client.end().catch(() => {});
        }
        return;
    }

    // SQL Server
    const pool = await new sql.ConnectionPool(buildMssqlConfig(config, password)).connect();
    try {
        await pool.request()
            .input('document_id', sql.Int, params.documentId)
            .input('latencia', sql.Int, params.latenciaMs)
            .input('status', sql.Int, params.statusCode)
            .execute(routine);
    } finally {
        await pool.close().catch(() => {});
    }
}
