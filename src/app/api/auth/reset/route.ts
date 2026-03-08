import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import bcrypt from 'bcrypt';

export async function POST(req: Request) {
    try {
        const { token, newPassword } = await req.json();

        if (!token || !newPassword) {
            return NextResponse.json({ error: 'Token y nueva contraseña son requeridos' }, { status: 400 });
        }

        if (newPassword.length < 5) {
            return NextResponse.json({ error: 'La contraseña debe tener al menos 5 caracteres' }, { status: 400 });
        }

        const user = await prisma.usuario.findFirst({
            where: {
                reset_token: token,
                reset_token_expira: {
                    gt: new Date()
                }
            }
        });

        if (!user || (!user.activo)) {
            return NextResponse.json({ error: 'Token inválido o expirado' }, { status: 401 });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // Guardar en Base de Datos e Inactivar Token
        await prisma.usuario.update({
            where: { id: user.id },
            data: {
                password_hash: hashedPassword,
                reset_token: null,
                reset_token_expira: null
            }
        });

        // Log the action
        await prisma.logAuditoria.create({
            data: {
                usuario_id: user.id,
                accion: 'RESET_CLAVE',
                descripcion: `Contraseña actualizada exitosamente desde enlace recuperado.`,
            }
        });

        return NextResponse.json({ success: true, message: 'La contraseña ha sido actualizada exitosamente' });

    } catch (error: any) {
        console.error("Reset password error:", error);
        return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
    }
}
