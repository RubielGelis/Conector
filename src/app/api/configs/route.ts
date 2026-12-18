import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { encrypt } from '@/lib/crypto';

export async function GET() {
    try {
        const configs = await prisma.configuracionConexion.findMany({
            orderBy: { id: 'desc' }
        });

        // Ocultar contraseñas para el frontend
        const safeConfigs = configs.map((c: any) => ({
            ...c,
            db_pass_enc: '******',
            api_pass_enc: c.api_pass_enc ? '******' : null
        }));

        return NextResponse.json(safeConfigs);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const data = await req.json();

        // Encriptar passwords si vienen en texto plano
        if (data.db_pass_enc && data.db_pass_enc !== '******') {
            data.db_pass_enc = encrypt(data.db_pass_enc);
        }
        if (data.api_pass_enc && data.api_pass_enc !== '******') {
            data.api_pass_enc = encrypt(data.api_pass_enc);
        }

        const newConfig = await prisma.configuracionConexion.create({
            data: {
                nombre_proceso: data.nombre_proceso,
                activo: data.activo ?? true,
                db_motor: (data.db_motor || 'MSSQL').toUpperCase(),
                db_host: data.db_host,
                db_port: data.db_port ? parseInt(data.db_port) : null,
                db_schema: data.db_schema || 'public',
                db_name: data.db_name,
                db_user: data.db_user,
                db_pass_enc: data.db_pass_enc,
                sp_consulta: data.sp_consulta,
                sp_confirmacion: data.sp_confirmacion,
                api_url_base: data.api_url_base,
                api_auth_url: data.api_auth_url || null,
                api_auth_tipo: data.api_auth_tipo || 'BODY_TOKEN',
                api_tipo: data.api_tipo || 'REST',
                api_user: data.api_user || null,
                api_pass_enc: data.api_pass_enc || null,
                api_facturador: data.api_facturador || null,
                api_extra_headers: data.api_extra_headers || null,
                frecuencia_minutos: parseInt(data.frecuencia_minutos) || 15
            }
        });

        return NextResponse.json(newConfig);
    } catch (error: any) {
        console.error("CREATE error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
