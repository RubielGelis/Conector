import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import bcrypt from 'bcrypt';

export async function GET() {
    try {
        const usuarios = await prisma.usuario.findMany({
            orderBy: { id: "desc" },
            select: { id: true, correo: true, nombre: true, activo: true, fecha_creado: true }
        });
        return NextResponse.json(usuarios);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const { nombre, correo, password, activo } = await req.json();

        if (!nombre || !correo || !password) {
            return NextResponse.json({ error: "Faltan datos requeridos" }, { status: 400 });
        }

        const exactUser = await prisma.usuario.findUnique({
            where: { correo }
        });

        if (exactUser) {
            return NextResponse.json({ error: "Correo ya existente" }, { status: 400 });
        }

        const password_hash = await bcrypt.hash(password, 10);

        const newUser = await prisma.usuario.create({
            data: { nombre, correo, password_hash, activo },
            select: { id: true, correo: true, nombre: true, activo: true, fecha_creado: true }
        });

        return NextResponse.json(newUser, { status: 201 });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
