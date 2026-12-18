import { FacturadorAdapter, normalizeFacturadorCode } from './types';
import { ptSiesaAdapter } from './ptSiesaAdapter';
import { factureAdapter } from './factureAdapter';
import { genericAdapter, gurusoftAdapter } from './gurusoftAdapter';

const ADAPTERS: Record<string, FacturadorAdapter> = {
    PT_SIESA: ptSiesaAdapter,
    FACTURE: factureAdapter,
    GURUSOFT: gurusoftAdapter,
    GENERIC: genericAdapter,
};

export function getFacturadorAdapter(facturador?: string | null): FacturadorAdapter {
    const code = normalizeFacturadorCode(facturador);
    return ADAPTERS[code] || genericAdapter;
}
