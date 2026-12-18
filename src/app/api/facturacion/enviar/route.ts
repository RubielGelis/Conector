import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';
import { dispatchRealtimeInvoice } from '@/lib/services/invoiceDispatcher';

const JWT_SECRET = process.env.ENCRYPTION_KEY || 'default_secret_key_change_me_later';
const CONECTOR_API_KEY = process.env.CONECTOR_API_KEY || '';

async function isAuthorized(req: NextRequest): Promise<boolean> {
    // 1. Autenticación Server-to-Server desde AgenciasNew mediante header X-Conector-Key
    const providedKey = req.headers.get('x-conector-key');
    if (CONECTOR_API_KEY && providedKey && providedKey === CONECTOR_API_KEY) {
        return true;
    }

    // 2. Autenticación mediante sesión del panel admin de Conector (cookie JWT)
    const token = req.cookies.get('conector_auth_token')?.value;
    if (token) {
        try {
            const encodedSecret = new TextEncoder().encode(JWT_SECRET);
            await jwtVerify(token, encodedSecret);
            return true;
        } catch {
            return false;
        }
    }

    // Si no hay CONECTOR_API_KEY configurada aún en desarrollo local, rechazar por seguridad
    return false;
}

export async function POST(req: NextRequest) {
    try {
        const authorized = await isAuthorized(req);
        if (!authorized) {
            return NextResponse.json(
                { error: 'No autorizado. Proporcione X-Conector-Key válida o sesión activa.' },
                { status: 401 }
            );
        }

        const body = await req.json();
        const invoiceId = Number(body.invoiceId ?? body.invoice_id ?? body.documentId ?? body.document_id ?? body.id);

        if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
            return NextResponse.json(
                { error: 'Debe proporcionar un invoiceId / documentId numérico válido.' },
                { status: 400 }
            );
        }

        const result = await dispatchRealtimeInvoice({
            invoiceId,
            facturador: body.facturador || null,
            tipoDocumento: body.tipoDocumento ?? body.tipo_documento ?? null,
            configId: body.configId ? Number(body.configId) : null,
            dryRun: Boolean(body.dryRun),
        });

        if (!result.found) {
            return NextResponse.json(result, { status: 404 });
        }

        return NextResponse.json(result, { status: 200 });
    } catch (error: any) {
        console.error('Realtime invoice dispatch error:', error);
        return NextResponse.json(
            {
                success: false,
                error: error.message || 'Error procesando envío de factura en tiempo real',
            },
            { status: 500 }
        );
    }
}
