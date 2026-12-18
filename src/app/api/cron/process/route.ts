import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { processConfigBatch } from '@/lib/services/invoiceDispatcher';

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const force = searchParams.get('force') === 'true';
        const configIdParam = searchParams.get('configId');
        const now = new Date();

        const configs = await prisma.configuracionConexion.findMany({
            where: {
                activo: true,
                ...(configIdParam ? { id: parseInt(configIdParam) } : {}),
            },
        });

        const toProcess = force
            ? configs
            : configs.filter((cfg: any) => {
                  if (!cfg.ultima_ejecucion) return true;
                  const msDiff = now.getTime() - cfg.ultima_ejecucion.getTime();
                  return msDiff >= cfg.frecuencia_minutos * 60 * 1000;
              });

        if (toProcess.length === 0) {
            return NextResponse.json({ message: 'No processes pending', logs: [] });
        }

        const processLogs: any[] = [];

        for (const config of toProcess) {
            try {
                const summary = await processConfigBatch(config as any, configs as any);
                processLogs.push({
                    status: 'Success',
                    ...summary,
                });
            } catch (procError: any) {
                processLogs.push({
                    config: config.nombre_proceso,
                    facturador: config.api_facturador,
                    status: 'Error',
                    message: procError.message,
                });

                await prisma.logAuditoria.create({
                    data: {
                        accion: 'ERROR_SISTEMA',
                        descripcion: `Process failed for config ${config.nombre_proceso}`,
                        metadata: {
                            error: procError.message,
                            stack: procError.stack,
                            configId: config.id,
                        },
                    },
                });
            }
        }

        return NextResponse.json({ message: 'Process run completed', logs: processLogs });
    } catch (error: any) {
        return NextResponse.json({ message: 'Critical Error', error: error.message }, { status: 500 });
    }
}
