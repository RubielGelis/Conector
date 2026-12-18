import axios from 'axios';
import prisma from '@/lib/prisma';
import { decrypt } from '@/lib/crypto';
import { ProviderConfig } from './types';

function parseExtraHeaders(raw: unknown): Record<string, string> {
    if (!raw) return {};
    let obj: any = raw;
    if (typeof raw === 'string') {
        try {
            obj = JSON.parse(raw);
        } catch {
            return {};
        }
    }
    if (typeof obj !== 'object' || Array.isArray(obj) || obj === null) return {};

    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined && v !== null) {
            result[k] = String(v);
        }
    }
    return result;
}

export async function resolveAuthHeaders(config: ProviderConfig): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
        ...parseExtraHeaders(config.api_extra_headers),
    };

    const authType = (config.api_auth_tipo || 'BODY_TOKEN').toUpperCase();
    if (authType === 'NONE' || authType === 'CUSTOM_HEADERS') {
        return headers;
    }

    const pass = config.api_pass_enc ? decrypt(config.api_pass_enc) : '';

    if (authType === 'BASIC') {
        const credentials = Buffer.from(`${config.api_user || ''}:${pass}`).toString('base64');
        headers['Authorization'] = `Basic ${credentials}`;
        return headers;
    }

    // Flujos con Token en caché (BODY_TOKEN, BASIC_TOKEN, OAUTH2_CLIENT_CREDENTIALS)
    const now = new Date();
    let currentToken = config.token_actual || null;

    if (config.api_auth_url && (!currentToken || !config.token_expiracion || config.token_expiracion < now)) {
        let authRes;

        if (authType === 'BASIC_TOKEN') {
            const credentials = Buffer.from(`${config.api_user || ''}:${pass}`).toString('base64');
            authRes = await axios.get(config.api_auth_url, {
                headers: {
                    ...headers,
                    Authorization: `Basic ${credentials}`,
                },
                timeout: 15000,
            });
        } else if (authType === 'OAUTH2_CLIENT_CREDENTIALS') {
            authRes = await axios.post(
                config.api_auth_url,
                {
                    grant_type: 'client_credentials',
                    client_id: config.api_user,
                    client_secret: pass,
                },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        ...headers,
                    },
                    timeout: 15000,
                }
            );
        } else {
            // BODY_TOKEN (compatible con username/password y usuario/password)
            authRes = await axios.post(
                config.api_auth_url,
                {
                    username: config.api_user,
                    usuario: config.api_user,
                    password: pass,
                },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        ...headers,
                    },
                    timeout: 15000,
                }
            );
        }

        const data = authRes.data || {};
        currentToken =
            data.access_token ||
            data.token ||
            data.Token ||
            data.data?.access_token ||
            data.data?.token ||
            null;

        const expiresInSec = Number(data.expires_in || data.expiresIn || 3300);
        const expiration = new Date(Date.now() + Math.max(60, expiresInSec - 60) * 1000);

        if (currentToken) {
            await prisma.configuracionConexion.update({
                where: { id: config.id },
                data: {
                    token_actual: currentToken,
                    token_expiracion: expiration,
                },
            });
        }
    }

    if (currentToken) {
        headers['Authorization'] = `Bearer ${currentToken}`;
    }

    return headers;
}
