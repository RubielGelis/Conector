import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { encrypt } from '@/lib/crypto';

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const resolvedParams = await params;
        const id = parseInt(resolvedParams.id);
        const data = await req.json();

        // Only update allowed fields
        const updateData: any = {
            nombre_proceso: data.nombre_proceso,
            activo: data.activo,
            db_motor: (data.db_motor || 'MSSQL').toUpperCase(),
            db_host: data.db_host,
            db_port: data.db_port ? parseInt(data.db_port) : null,
            db_schema: data.db_schema || 'public',
            db_name: data.db_name,
            db_user: data.db_user,
            sp_consulta: data.sp_consulta,
            sp_confirmacion: data.sp_confirmacion,
            api_url_base: data.api_url_base,
            api_auth_url: data.api_auth_url || null,
            api_auth_tipo: data.api_auth_tipo,
            api_tipo: data.api_tipo,
            api_user: data.api_user || null,
            api_facturador: data.api_facturador || null,
            api_extra_headers: data.api_extra_headers !== undefined ? data.api_extra_headers : undefined,
            frecuencia_minutos: parseInt(data.frecuencia_minutos) || 15
        };

        if (data.db_pass_enc && data.db_pass_enc !== '******') {
            updateData.db_pass_enc = encrypt(data.db_pass_enc);
        }

        if (data.api_pass_enc !== undefined) {
            if (data.api_pass_enc === '******') {
                // Mantiene validacion
            } else if (data.api_pass_enc === '') {
                updateData.api_pass_enc = null;
            } else {
                updateData.api_pass_enc = encrypt(data.api_pass_enc);
            }
        }

        const updatedConfig = await prisma.configuracionConexion.update({
            where: { id },
            data: updateData
        });

        return NextResponse.json(updatedConfig);
    } catch (error: any) {
        console.error("PUT error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const resolvedParams = await params;
        const id = parseInt(resolvedParams.id);

        // Cleanup cascade if possible (Transacciones will break if they reference this id, better delete them)
        await prisma.transaccion.deleteMany({ where: { config_id: id } });
        await prisma.configuracionConexion.delete({ where: { id } });

        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error("DELETE error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
