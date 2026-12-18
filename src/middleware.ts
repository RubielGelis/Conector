import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// Utilizando jose para edge runtimes (NextJS Middleware no soporta bcrypt o jsonwebtoken nativo de node)
const JWT_SECRET = process.env.ENCRYPTION_KEY || 'default_secret_key_change_me_later';

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    // Public routes (o rutas con su propia autenticación por API Key)
    if (
        pathname.startsWith('/login') ||
        pathname.startsWith('/recuperar') ||
        pathname.startsWith('/reset') ||
        pathname.startsWith('/api/auth/') ||
        pathname.startsWith('/api/cron/process') ||
        pathname.startsWith('/api/facturacion/enviar') ||
        pathname.includes('.') // static files
    ) {
        return NextResponse.next();
    }

    const token = request.cookies.get('conector_auth_token')?.value;

    if (!token) {
        if (pathname.startsWith('/api/')) {
            return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
        }
        return NextResponse.redirect(new URL('/login', request.url));
    }

    try {
        const encodedSecret = new TextEncoder().encode(JWT_SECRET);
        await jwtVerify(token, encodedSecret);
        return NextResponse.next();
    } catch (error) {
        if (pathname.startsWith('/api/')) {
            return NextResponse.json({ error: 'Token inválido o expirado' }, { status: 401 });
        }
        // Delete invalid token
        const response = NextResponse.redirect(new URL('/login', request.url));
        response.cookies.delete('conector_auth_token');
        return response;
    }
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
