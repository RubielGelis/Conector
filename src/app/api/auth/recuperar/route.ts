import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import nodemailer from 'nodemailer';
import crypto from 'crypto';

export async function POST(req: Request) {
    try {
        const { correo } = await req.json();

        if (!correo) {
            return NextResponse.json({ error: 'El correo electrónico es requerido' }, { status: 400 });
        }

        const user = await prisma.usuario.findUnique({
            where: { correo },
        });

        if (!user || !user.activo) {
            // Don't leak if user exists or not, but for internal portal it might be ok to show message
            return NextResponse.json({ error: 'No se encontró un usuario activo con ese correo' }, { status: 404 });
        }

        // Generar token
        const token = crypto.randomBytes(32).toString('hex');
        const resetTokenExpira = new Date(Date.now() + 60 * 60 * 1000); // 1 hora de validez

        await prisma.usuario.update({
            where: { correo },
            data: {
                reset_token: token,
                reset_token_expira: resetTokenExpira,
            },
        });

        // Configuración SMTP para Gmail
        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465, // o 587
            secure: true, // true for 465, false for other ports
            auth: {
                user: 'rubiel1985@gmail.com',
                pass: 'dijevekyghvtrssu', // Contraseña de aplicación
            },
        });

        const resetUrl = `${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001'}/reset?token=${token}`;

        const mailOptions = {
            from: '"Conector Integral" <rubiel1985@gmail.com>',
            to: correo,
            subject: 'Recuperación de Contraseña - Conector Integral',
            html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
          <h2 style="color: #1e40af; text-align: center;">Recuperación de Contraseña</h2>
          <p>Hola <strong>${user.nombre}</strong>,</p>
          <p>Has solicitado restablecer tu contraseña para el panel de administración del <strong>Conector Integral</strong>.</p>
          <p>Para establecer una nueva contraseña, haz clic en el siguiente enlace:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetUrl}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Restablecer Contraseña</a>
          </div>
          <p style="font-size: 14px; color: #64748b;">Este enlace expirará en 1 hora. Si no solicitaste este cambio, puedes ignorar este correo.</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          <p style="font-size: 12px; color: #94a3b8; text-align: center;">Sistema Orquestador Conector Integral © ${new Date().getFullYear()}</p>
        </div>
      `,
        };

        await transporter.sendMail(mailOptions);

        await prisma.logAuditoria.create({
            data: {
                usuario_id: user.id,
                accion: 'RECUPERAR_CLAVE',
                descripcion: `Solicitud de recuperación de contraseña enviada al correo.`,
            }
        });

        return NextResponse.json({ success: true, message: 'Correo enviado exitosamente' });

    } catch (error: any) {
        console.error("Forgot password error:", error);
        return NextResponse.json({ error: 'Error al enviar el correo' }, { status: 500 });
    }
}
