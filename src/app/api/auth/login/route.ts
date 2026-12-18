import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { serialize } from 'cookie';

const JWT_SECRET = process.env.ENCRYPTION_KEY || 'default_secret_key_change_me_later';

export async function POST(req: Request) {
    try {
        const { correo, password } = await req.json();

        if (!correo || !password) {
            return NextResponse.json({ error: 'Correo y contraseña son requeridos' }, { status: 400 });
        }

        // Check default initial user creation if none exists
        const usersCount = await prisma.usuario.count();
        if (usersCount === 0) {
            const hashedDefault = await bcrypt.hash('12345', 10);
            await prisma.usuario.create({
                data: {
                    correo: 'rubiel1985@msn.com',
                    nombre: 'Administrador',
                    password_hash: hashedDefault,
                }
            });
            if (correo === 'rubiel1985@msn.com' && password === '12345') {
                // Passthrough directly just for the first time
            }
        }

        const user = await prisma.usuario.findUnique({
            where: { correo },
        });

        if (!user || (!user.activo)) {
            return NextResponse.json({ error: 'Usuario no encontrado o inactivo' }, { status: 401 });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);

        if (!isMatch) {
            return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
        }

        // Log the action
        await prisma.logAuditoria.create({
            data: {
                usuario_id: user.id,
                accion: 'LOGIN',
                descripcion: `Inicio de sesión exitoso al dashboard.`,
            }
        });

        const token = jwt.sign(
            { id: user.id, nombre: user.nombre, correo: user.correo },
            JWT_SECRET,
            { expiresIn: '8h' }
        );

        const isHttps =
            req.url.startsWith('https://') ||
            req.headers.get('x-forwarded-proto') === 'https';

        const serialized = serialize('conector_auth_token', token, {
            httpOnly: true,
            secure: isHttps,
            sameSite: 'lax',
            maxAge: 60 * 60 * 8, // 8 hours
            path: '/',
        });

        const response = NextResponse.json({ success: true, user: { id: user.id, nombre: user.nombre } });
        response.headers.set('Set-Cookie', serialized);

        return response;

    } catch (error: any) {
        console.error("Login error:", error);
        return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
    }
}
