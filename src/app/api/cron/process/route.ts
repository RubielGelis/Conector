import { NextResponse } from 'next/server';
import sql from 'mssql';
import axios from 'axios';
import prisma from '@/lib/prisma';
import { decrypt } from '@/lib/crypto';

export async function GET() {
    try {
        const now = new Date();

        // 1. Fetch configurations where the schedule allows execution
        // (i.e., difference between now and last execution >= frequency_minutos)
        const configs = await prisma.configuracionConexion.findMany({
            where: {
                activo: true,
            },
        });

        const toProcess = configs.filter((cfg: any) => {
            if (!cfg.ultima_ejecucion) return true;
            const msDiff = now.getTime() - cfg.ultima_ejecucion.getTime();
            return msDiff >= cfg.frecuencia_minutos * 60 * 1000;
        });

        if (toProcess.length === 0) {
            return NextResponse.json({ message: 'No processes pending' });
        }

        const processLogs: any[] = [];

        for (const config of toProcess) {
            try {
                let currentToken = config.token_actual;

                // 2. Auth handling
                if (config.api_auth_url && config.api_auth_tipo !== 'BASIC' && config.api_auth_tipo !== 'NONE') {
                    if (!config.token_expiracion || config.token_expiracion < now) {
                        const pass = config.api_pass_enc ? decrypt(config.api_pass_enc) : '';
                        let authRes;

                        // Solicitud GET con Header Basic Auth para recuperar Token
                        if (config.api_auth_tipo === 'BASIC_TOKEN') {
                            const credentials = Buffer.from(`${config.api_user}:${pass}`).toString('base64');
                            authRes = await axios.get(config.api_auth_url, {
                                headers: { Authorization: `Basic ${credentials}` }
                            });
                        } else {
                            // Default 'BODY_TOKEN' (envío payload)
                            authRes = await axios.post(config.api_auth_url, {
                                username: config.api_user,
                                password: pass,
                            });
                        }

                        currentToken = authRes.data?.token || authRes.data?.access_token;

                        const expiration = new Date();
                        expiration.setHours(expiration.getHours() + 1);

                        await prisma.configuracionConexion.update({
                            where: { id: config.id },
                            data: {
                                token_actual: currentToken,
                                token_expiracion: expiration,
                            },
                        });
                    }
                }

                // 3. Connect to SQL Server
                const dbConfig = {
                    user: config.db_user,
                    password: decrypt(config.db_pass_enc),
                    database: config.db_name,
                    server: config.db_host,
                    pool: {
                        max: 10,
                        min: 0,
                        idleTimeoutMillis: 30000,
                    },
                    options: {
                        encrypt: false,
                        trustServerCertificate: true,
                    },
                };

                const pool = await sql.connect(dbConfig);

                // 4. Extraction
                const queryRes = await pool.request().execute(config.sp_consulta);
                const dataToProcess = (queryRes.recordsets as any[])[0] || [];

                for (const record of dataToProcess) {
                    const startTime = Date.now();
                    let statusCode = null;
                    let resPayload = '';
                    const reqPayload = JSON.stringify(record);

                    try {
                        // 5. Execution (Send to External API)
                        const headers: Record<string, string> = {};
                        if (config.api_auth_tipo === 'BASIC') {
                            const pass = config.api_pass_enc ? decrypt(config.api_pass_enc) : '';
                            const credentials = Buffer.from(`${config.api_user}:${pass}`).toString('base64');
                            headers['Authorization'] = `Basic ${credentials}`;
                        } else if (currentToken) {
                            headers['Authorization'] = `Bearer ${currentToken}`;
                        }

                        let apiResponse;
                        if (config.api_tipo === 'SOAP') {
                            headers['Content-Type'] = 'text/xml;charset=UTF-8';
                            // Si se maneja SOAP genérico, se espera que el record de SQL Server devuelva una columna \`xml_payload\`
                            // o si no se crea el Envelope dinámicamente con el request en bruto.
                            const payload = record.xml_payload ? record.xml_payload : `<soapenv:Envelope><soapenv:Body>${reqPayload}</soapenv:Body></soapenv:Envelope>`;
                            apiResponse = await axios.post(config.api_url_base, payload, { headers });
                        } else {
                            headers['Content-Type'] = 'application/json';
                            apiResponse = await axios.post(config.api_url_base, record, { headers });
                        }

                        statusCode = apiResponse.status;
                        resPayload = JSON.stringify(apiResponse.data);

                        // 6. Confirmation in SQL Server
                        // Assume the returned record contains an `id` that can be passed back via sp_confirmacion
                        await pool.request()
                            .input('document_id', sql.Int, record.id || record.documento_id || 0)
                            .input('latencia', sql.Int, Date.now() - startTime)
                            .input('status', sql.Int, statusCode)
                            .execute(config.sp_confirmacion);

                    } catch (apiError: any) {
                        statusCode = apiError.response?.status || 500;
                        resPayload = JSON.stringify(apiError.response?.data || apiError.message);

                        await prisma.logAuditoria.create({
                            data: {
                                accion: 'ERROR_SISTEMA',
                                descripcion: `Error sending payload in config ${config.nombre_proceso}`,
                                metadata: { error: apiError.message, configId: config.id },
                            },
                        });
                    }

                    // 7. Store Transaction Log
                    await prisma.transaccion.create({
                        data: {
                            config_id: config.id,
                            req_payload: reqPayload,
                            res_payload: resPayload,
                            status_code: statusCode,
                            latencia_ms: Date.now() - startTime,
                        },
                    });
                }

                // Close pool when done
                await pool.close();

                // 8. Update execution time
                await prisma.configuracionConexion.update({
                    where: { id: config.id },
                    data: { ultima_ejecucion: new Date() },
                });

                processLogs.push({ config: config.nombre_proceso, status: 'Success', records: dataToProcess.length });

            } catch (procError: any) {
                processLogs.push({ config: config.nombre_proceso, status: 'Error', message: procError.message });
                await prisma.logAuditoria.create({
                    data: {
                        accion: 'ERROR_SISTEMA',
                        descripcion: `Process failed for config ${config.nombre_proceso}`,
                        metadata: { error: procError.message, stack: procError.stack, configId: config.id },
                    },
                });
            }
        }

        return NextResponse.json({ message: 'Process run completed', logs: processLogs });
    } catch (error: any) {
        return NextResponse.json({ message: 'Critical Error', error: error.message }, { status: 500 });
    }
}
