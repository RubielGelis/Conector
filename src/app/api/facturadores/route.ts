import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

const DEFAULT_FACTURADORES = ['PT_SIESA', 'FACTURE', 'GURUSOFT', 'SATCOM'];

export async function GET() {
    try {
        let facturadores = await prisma.facturador.findMany({
            where: { activo: true },
            orderBy: { nombre: 'asc' },
        });

        // Auto-sembrar facturadores iniciales si la tabla está vacía
        if (facturadores.length === 0) {
            await prisma.facturador.createMany({
                data: DEFAULT_FACTURADORES.map((nombre) => ({ nombre, activo: true })),
                skipDuplicates: true,
            });
            facturadores = await prisma.facturador.findMany({
                where: { activo: true },
                orderBy: { nombre: 'asc' },
            });
        }

        return NextResponse.json(facturadores);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const rawNombre = String(body.nombre || '').trim().toUpperCase().replace(/\s+/g, '_');

        if (!rawNombre) {
            return NextResponse.json({ error: 'El nombre del facturador es obligatorio.' }, { status: 400 });
        }

        const created = await prisma.facturador.upsert({
            where: { nombre: rawNombre },
            update: { activo: true },
            create: { nombre: rawNombre, activo: true },
        });

        return NextResponse.json(created, { status: 201 });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function DELETE(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const id = parseInt(searchParams.get('id') || '0');

        if (!id) {
            return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
        }

        await prisma.facturador.update({
            where: { id },
            data: { activo: false },
        });

        return NextResponse.json({ success: true });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
