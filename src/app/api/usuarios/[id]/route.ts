import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import bcrypt from 'bcrypt';

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const resolvedParams = await params;
        const id = parseInt(resolvedParams.id);
        const { nombre, correo, password, activo } = await req.json();

        if (isNaN(id)) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

        const upData: any = {
            nombre,
            correo,
            activo
        };

        if (password) {
            upData.password_hash = await bcrypt.hash(password, 10);
        }

        const updated = await prisma.usuario.update({
            where: { id },
            data: upData,
            select: { id: true, correo: true, nombre: true, activo: true, fecha_creado: true }
        });

        return NextResponse.json(updated);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const resolvedParams = await params;
        const id = parseInt(resolvedParams.id);
        if (isNaN(id)) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

        // First clean logs referencing this UI? Let's just update logs to null
        await prisma.logAuditoria.updateMany({
            where: { usuario_id: id },
            data: { usuario_id: null }
        });

        await prisma.usuario.delete({
            where: { id }
        });

        return NextResponse.json({ success: true });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
