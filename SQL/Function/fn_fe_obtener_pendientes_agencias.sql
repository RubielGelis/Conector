-- ============================================================================
-- Función PostgreSQL para AgenciasNew
-- Extrae facturas pendientes desde las tablas "Invoices" y relacionadas,
-- devolviendo explícitamente el campo "facturador" (PT_SIESA, FACTURE, etc.)
-- y filtrando por facturador (para Cron) o por invoice_id (para tiempo real).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_fe_obtener_pendientes_agencias(
    p_facturador TEXT DEFAULT NULL,
    p_invoice_id INTEGER DEFAULT NULL
)
RETURNS TABLE (
    invoice_id INTEGER,
    facturador TEXT,
    tipo_documento TEXT,
    payload JSONB
)
LANGUAGE sql
STABLE
AS $$
WITH emisor_params AS (
    SELECT
        MAX(CASE WHEN code IN ('NITCIA', 'EMISOR_NIT') THEN value END) AS nit,
        MAX(CASE WHEN code IN ('DVCIA', 'EMISOR_DV') THEN value END) AS dv,
        MAX(CASE WHEN code IN ('COMPANIA', 'EMISOR_NOMBRE') THEN value END) AS razon_social,
        MAX(CASE WHEN code IN ('EMAIL', 'EMISOR_EMAIL') THEN value END) AS correo,
        MAX(CASE WHEN code IN ('TELCIA', 'EMISOR_TELEFONO') THEN value END) AS telefono
    FROM "SystemParameter"
    WHERE code IN (
        'NITCIA', 'EMISOR_NIT',
        'DVCIA', 'EMISOR_DV',
        'COMPANIA', 'EMISOR_NOMBRE',
        'EMAIL', 'EMISOR_EMAIL',
        'TELCIA', 'EMISOR_TELEFONO'
    )
),
facturas_base AS (
    SELECT
        i.id AS invoice_id,
        COALESCE(
            NULLIF(UPPER(TRIM(i.fe_facturador)), ''),
            public.fn_fe_obtener_facturador_agencias(i."branchId", i."implantId")
        ) AS facturador_resuelto,
        i."internalNumber",
        i.date,
        i.currency,
        i."exchangeRate",
        i."baseCommissionable",
        i."chargesAndTaxes",
        i."totalAmount",
        i.consecutivo,
        i.fuente,
        i.serie,
        i.state,
        c.name AS cliente_nombre,
        c.document AS cliente_documento,
        c."contactInfo" AS cliente_contacto,
        c.address AS cliente_direccion,
        b.code AS sucursal_codigo,
        b.name AS sucursal_nombre,
        r.prefijo AS resolucion_prefijo,
        r.autoriza AS resolucion_numero,
        r.date AS resolucion_fecha_inicio,
        r.expira AS resolucion_fecha_fin,
        r.inicial AS resolucion_desde,
        r."end" AS resolucion_hasta
    FROM "Invoices" i
    INNER JOIN "Client" c ON c.id = i."clientId"
    INNER JOIN "Branch" b ON b.id = i."branchId"
    LEFT JOIN "Implant" imp ON imp.id = i."implantId"
    LEFT JOIN "Resolution" r ON r.id = COALESCE(imp."resolutionId", b."resolutionId")
    WHERE (
        (p_invoice_id IS NOT NULL AND i.id = p_invoice_id)
        OR (
            p_invoice_id IS NULL
            AND COALESCE(i.fe_estado, 'PENDIENTE') IN ('PENDIENTE', 'ERROR')
            AND COALESCE(i.fe_intentos, 0) < 5
        )
    )
)
SELECT
    fb.invoice_id,
    fb.facturador_resuelto AS facturador,
    '01'::TEXT AS tipo_documento,
    jsonb_build_object(
        'factura', jsonb_build_object(
            'id', fb.invoice_id,
            'tipo_documento', '01',
            'numero_interno', fb."internalNumber",
            'fuente', fb.fuente,
            'serie', fb.serie,
            'prefijo', COALESCE(fb.resolucion_prefijo, fb.serie, ''),
            'consecutivo', COALESCE(fb.consecutivo, fb."internalNumber"),
            'fecha_emision', TO_CHAR(fb.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD'),
            'hora_emision', TO_CHAR(fb.date AT TIME ZONE 'America/Bogota', 'HH24:MI:SS') || '-05:00',
            'moneda', COALESCE(fb.currency, 'COP'),
            'tasa_cambio', COALESCE(fb."exchangeRate", 1),
            'resolucion', jsonb_build_object(
                'numero', fb.resolucion_numero,
                'prefijo', fb.resolucion_prefijo,
                'fecha_inicio', fb.resolucion_fecha_inicio,
                'fecha_fin', fb.resolucion_fecha_fin,
                'rango_inicial', fb.resolucion_desde,
                'rango_final', fb.resolucion_hasta
            )
        ),
        'emisor', jsonb_build_object(
            'nit', COALESCE(ep.nit, ''),
            'dv', COALESCE(ep.dv, ''),
            'razon_social', COALESCE(ep.razon_social, fb.sucursal_nombre, ''),
            'correo', COALESCE(ep.correo, ''),
            'telefono', COALESCE(ep.telefono, ''),
            'sucursal_codigo', fb.sucursal_codigo
        ),
        'receptor', jsonb_build_object(
            'tipo_identificacion', '31',
            'numero_identificacion', fb.cliente_documento,
            'razon_social', fb.cliente_nombre,
            'correo', COALESCE(fb.cliente_contacto, ''),
            'direccion', COALESCE(fb.cliente_direccion, '')
        ),
        'totales', jsonb_build_object(
            'subtotal', ROUND(COALESCE(fb."totalAmount" - fb."chargesAndTaxes", 0)::NUMERIC, 2),
            'impuestos', ROUND(COALESCE(fb."chargesAndTaxes", 0)::NUMERIC, 2),
            'total', ROUND(COALESCE(fb."totalAmount", 0)::NUMERIC, 2)
        ),
        'detalles', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', ip.id,
                        'producto_id', ip."productId",
                        'codigo', COALESCE(p.code, ip."productId"::TEXT),
                        'descripcion', COALESCE(NULLIF(ip.descripcion, ''), NULLIF(ip.servicios, ''), p.description, 'Servicio'),
                        'cantidad', COALESCE(ip.quantity, 1),
                        'unidad_medida', '94',
                        'precio_unitario', ROUND(COALESCE(ip.price, 0)::NUMERIC, 2),
                        'valor_total', ROUND((COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2),
                        'codigo_reserva', ip."reservationCode",
                        'aerolinea', ip.airline,
                        'impuestos', COALESCE(
                            (
                                SELECT jsonb_agg(
                                    jsonb_build_object(
                                        'codigo', COALESCE(ct.code, 'IVA'),
                                        'nombre', ct.name,
                                        'codigo_dian', COALESCE(eq.cd_codigointe, '01'),
                                        'porcentaje', CASE WHEN ipt."valueTypeSnapshot" = 'PERCENTAGE' THEN ipt."valueSnapshot" ELSE 0 END,
                                        'valor', ROUND(COALESCE(ipt."explicitAmount", ipt."valueSnapshot", 0)::NUMERIC, 2)
                                    )
                                )
                                FROM "InvoicesProductTax" ipt
                                INNER JOIN "ChargeAndTax" ct ON ct.id = ipt."chargeAndTaxId"
                                LEFT JOIN "Interfaces" intf ON UPPER(intf.code) = fb.facturador_resuelto
                                LEFT JOIN "EquivalencesInterfaces" eq
                                    ON eq.id_interfaces = intf.id
                                   AND UPPER(eq.cd_maestro) IN ('IMPUESTO', 'TAX', 'TRIBUTO')
                                   AND eq.cd_codigo = COALESCE(ct.code, ct.id::TEXT)
                                WHERE ipt."invoiceProductId" = ip.id
                            ),
                            '[]'::JSONB
                        )
                    )
                    ORDER BY ip.id ASC
                )
                FROM "InvoicesProduct" ip
                LEFT JOIN "Product" p ON p.id = ip."productId"
                WHERE ip."invoiceId" = fb.invoice_id
            ),
            '[]'::JSONB
        ),
        'pagos', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'metodo', COALESCE(ipp."paymentMethod", 'CONTADO'),
                        'codigo_dian', '10',
                        'monto', ROUND(COALESCE(ipp.amount, 0)::NUMERIC, 2),
                        'referencia', ipp.reference,
                        'autorizacion', ipp."authorizationCode"
                    )
                )
                FROM "InvoicesProductPayment" ipp
                INNER JOIN "InvoicesProduct" ip ON ip.id = ipp."invoiceProductId"
                WHERE ip."invoiceId" = fb.invoice_id
            ),
            '[]'::JSONB
        ),
        'agencia', jsonb_build_object(
            'pasajeros', COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'nombre', pas.name,
                            'documento', pas.document
                        )
                    )
                    FROM "InvoicesProductPasenger" pas
                    INNER JOIN "InvoicesProduct" ip ON ip.id = pas."invoiceProductId"
                    WHERE ip."invoiceId" = fb.invoice_id
                ),
                '[]'::JSONB
            ),
            'itinerarios', COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'origen', it.origin,
                            'destino', it.destination,
                            'vuelo', it."Numflight",
                            'clase', it.class,
                            'fecha_salida', it."checkInDate",
                            'fecha_llegada', it."checkOutDate"
                        )
                        ORDER BY it.orden ASC, it.id ASC
                    )
                    FROM "InvoicesProductItinerary" it
                    INNER JOIN "InvoicesProduct" ip ON ip.id = it."invoiceProductId"
                    WHERE ip."invoiceId" = fb.invoice_id
                ),
                '[]'::JSONB
            )
        )
    ) AS payload
FROM facturas_base fb
CROSS JOIN emisor_params ep
WHERE (
    p_facturador IS NULL
    OR TRIM(p_facturador) = ''
    OR UPPER(TRIM(fb.facturador_resuelto)) = UPPER(TRIM(p_facturador))
)
ORDER BY fb.invoice_id ASC
LIMIT 100;
$$;
