import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { testSourceConnection } from '@/lib/db/sourceClient';

export async function POST(req: Request) {
    try {
        const { id } = await req.json();

        if (!id) {
            return NextResponse.json({ error: 'ID de configuración no proporcionado' }, { status: 400 });
        }

        const config = await prisma.configuracionConexion.findUnique({
            where: { id: parseInt(id) },
        });

        if (!config) {
            return NextResponse.json({ error: 'Configuración no encontrada' }, { status: 404 });
        }

        try {
            const result = await testSourceConnection(config);
            return NextResponse.json(result);
        } catch (err: any) {
            console.error('Source DB Connection Error:', err);
            return NextResponse.json(
                {
                    success: false,
                    error: `Fallo al conectar a ${config.db_motor || 'MSSQL'}: ${err.message}`,
                },
                { status: 500 }
            );
        }
    } catch (error: any) {
        console.error('API Error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
