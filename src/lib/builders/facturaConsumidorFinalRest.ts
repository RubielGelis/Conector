export interface Emisor {
    tipoEstablecimiento?: string;
    nombreComercial?: string;
    codEstableMH?: string;
    codEstable?: string;
    codPuntoVentaMH?: string;
    codPuntoVenta?: string;
    nit?: string;
    nrc?: string;
    nombre?: string;
    codActividad?: string;
    descActividad?: string;
    direccion?: {
        departamento?: string;
        municipio?: string;
        complemento?: string;
    };
    telefono?: string;
    correo?: string;
}

export interface Receptor {
    tipoDocumento?: string;
    numDocumento?: string;
    nrc?: string;
    nombre?: string;
    codActividad?: string;
    descActividad?: string;
    direccion?: {
        departamento?: string;
        municipio?: string;
        complemento?: string;
    };
    telefono?: string;
    correo?: string;
}

export interface CuerpoDocumentoItem {
    numItem?: number;
    tipoItem?: number;
    numeroDocumento?: string;
    cantidad?: number;
    codigo?: string;
    codTributo?: string;
    uniMedida?: number;
    descripcion?: string;
    precioUni?: number;
    montoDescu?: number;
    ventaNoSuj?: number;
    ventaExenta?: number;
    ventaGravada?: number;
    tributos?: string[] | number[];
    psv?: number;
    noGravado?: number;
    ivaItem?: number;
}

export interface Resumen {
    porcentajeDescuento?: number;
    ivaRete1?: number;
    reteRenta?: number;
    totalNoGravado?: number;
    totalPagar?: number;
    totalIva?: number;
    condicionOperacion?: number;
    pagos?: Array<{
        codigo?: string;
        montoPago?: number;
        referencia?: string;
        plazo?: string;
        periodo?: number;
    }>;
    saldoFavor?: number;
    numPagoElectronico?: string;
    totalNoSuj?: number;
    totalExenta?: number;
    totalGravada?: number;
    subTotalVentas?: number;
    descuNoSuj?: number;
    descuExenta?: number;
    descuGravada?: number;
    totalDescu?: number;
    tributos?: Array<{
        codigo?: string;
        descripcion?: string;
        valor?: number;
    }>;
    subTotal?: number;
    montoTotalOperacion?: number;
    totalLetras?: string;
}

export interface FacturaConsumidorFinalRestData {
    documentoRelacionado?: Array<{
        tipoDocumento?: string;
        tipoGeneracion?: number;
        numeroDocumento?: string;
        fechaEmision?: string;
    }>;
    emisor?: Emisor;
    receptor?: Receptor;
    cuerpoDocumento?: CuerpoDocumentoItem[];
    resumen?: Resumen;
    extension?: {
        placaVehiculo?: string;
        nombEntrega?: string;
        docuEntrega?: string;
        nombRecibe?: string;
        docuRecibe?: string;
        observaciones?: string;
    };
    otrosDocumentos?: Array<{
        codDocAsociado?: number | string;
        descDocumento?: string;
        detalleDocumento?: string;
        medico?: {
            nombre?: string;
            nit?: string;
            docIdentificacion?: string;
            tipoServicio?: number;
        };
    }>;
    ventaTercero?: {
        nit?: string;
        nombre?: string;
    };
    apendice?: Array<{
        campo?: string;
        etiqueta?: string;
        valor?: string;
    }>;
    tipoContingencia?: number;
    motivoContingencia?: string;
    FechaGeneracion?: string;
    fechaGeneracion?: string;
    NumeroSecuencial?: number;
    numeroSecuencial?: number;
    codigoErp?: string;
    secuencialErp?: string;
    tipoMoneda?: string;
    campo1?: string;
    campo2?: string;
    campo3?: string;
    campo4?: string;
    campo5?: string;
    campo6?: string;
    campo7?: string;
    campo8?: string;
    campo9?: string;
    campo10?: string;
    adjuntos?: Array<{
        nombre?: string;
        archivo?: string;
    }>;
    Adjuntos?: Array<{
        nombre?: string;
        archivo?: string;
    }>;
}

/**
 * Normaliza y construye el payload JSON para la API REST de Factura Consumidor Final.
 * Asegura que se respete la estructura esperada por el endpoint /Factura.
 * Maneja diferencias sutiles de casing como FechaGeneracion vs fechaGeneracion basadas en el test.
 */
export function buildFacturaConsumidorFinalRestJson(data: FacturaConsumidorFinalRestData): any {
    return {
        ...data,
        fechaGeneracion: data.fechaGeneracion || data.FechaGeneracion,
        numeroSecuencial: data.numeroSecuencial || data.NumeroSecuencial,
        adjuntos: data.adjuntos || data.Adjuntos || [],
        // Retiramos las claves en Casing incorrecto si existían
        FechaGeneracion: undefined,
        NumeroSecuencial: undefined,
        Adjuntos: undefined
    };
}
