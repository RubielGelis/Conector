-- ============================================================================
-- Función PostgreSQL (AgenciasNew) - Facturador Electrónico: PT SIESA
-- Genera la estructura específica de PT Siesa en formato REST (JSONB -> payload_final)
-- o SOAP (TEXT -> xml_payload), devolviendo el campo "facturador" = 'PT_SIESA'.
--
-- Compatible con Conector (Cron y Tiempo Real):
--   SELECT * FROM public.fn_fe_generar_pt_siesa('PT_SIESA', NULL);       -- Lote Cron
--   SELECT * FROM public.fn_fe_generar_pt_siesa(NULL, 1054);             -- Tiempo real
--   SELECT * FROM public.fn_fe_generar_pt_siesa('PT_SIESA', 1054, 'SOAP');
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_fe_generar_pt_siesa(
    p_facturador TEXT DEFAULT 'PT_SIESA',
    p_invoice_id INTEGER DEFAULT NULL,
    p_tipo TEXT DEFAULT 'REST'
)
RETURNS TABLE (
    invoice_id INTEGER,
    facturador TEXT,
    tipo_documento TEXT,
    payload_final JSONB,
    xml_payload TEXT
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
        i."chargesAndTaxes",
        i."totalAmount",
        i.consecutivo,
        i.serie,
        c.name AS cliente_nombre,
        c.document AS cliente_documento,
        c."contactInfo" AS cliente_contacto,
        c.address AS cliente_direccion,
        b.code AS sucursal_codigo,
        b.name AS sucursal_nombre,
        r.prefijo AS resolucion_prefijo,
        r.autoriza AS resolucion_numero,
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
),
facturas_filtradas AS (
    SELECT fb.*
    FROM facturas_base fb
    WHERE UPPER(TRIM(fb.facturador_resuelto)) = COALESCE(NULLIF(UPPER(TRIM(p_facturador)), ''), 'PT_SIESA')
)
SELECT
    ff.invoice_id,
    ff.facturador_resuelto AS facturador,
    '01'::TEXT AS tipo_documento,

    -- 1) PAYLOAD JSON ESPECÍFICO DE PT SIESA (cuando p_tipo = 'REST')
    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'REST' THEN
        jsonb_build_object(
            'encabezado', jsonb_build_object(
                'version_lote', '1.0',
                'tipodocumento', '01',
                'fecha_emision', TO_CHAR(ff.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD'),
                'hora_emision', TO_CHAR(ff.date AT TIME ZONE 'America/Bogota', 'HH24:MI:SS') || '-05:00',
                'prefijo', COALESCE(ff.resolucion_prefijo, ff.serie, ''),
                'consecutivo', COALESCE(ff.consecutivo, ff."internalNumber"),
                'moneda', COALESCE(ff.currency, 'COP'),
                'tasa_cambio', COALESCE(ff."exchangeRate", 1),
                'resolucion', jsonb_build_object(
                    'numero', ff.resolucion_numero,
                    'prefijo', ff.resolucion_prefijo,
                    'rango_inicial', ff.resolucion_desde,
                    'rango_final', ff.resolucion_hasta
                ),
                'referencia_interna', ff."internalNumber"
            ),
            'emisor', jsonb_build_object(
                'nit', COALESCE(ep.nit, ''),
                'dv', COALESCE(ep.dv, ''),
                'razon_social', COALESCE(ep.razon_social, ff.sucursal_nombre, ''),
                'correo', COALESCE(ep.correo, ''),
                'telefono', COALESCE(ep.telefono, ''),
                'sucursal', ff.sucursal_codigo
            ),
            'adquirente', jsonb_build_object(
                'tipo_identificacion', '31',
                'numero_identificacion', ff.cliente_documento,
                'razon_social', ff.cliente_nombre,
                'correo', COALESCE(ff.cliente_contacto, ''),
                'direccion', COALESCE(ff.cliente_direccion, '')
            ),
            'totales', jsonb_build_object(
                'bruto', ROUND(COALESCE(ff."totalAmount" - ff."chargesAndTaxes", 0)::NUMERIC, 2),
                'impuestos', ROUND(COALESCE(ff."chargesAndTaxes", 0)::NUMERIC, 2),
                'total', ROUND(COALESCE(ff."totalAmount", 0)::NUMERIC, 2)
            ),
            'pagos', COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'medio_pago', '10',
                            'monto', ROUND(COALESCE(ipp.amount, 0)::NUMERIC, 2),
                            'referencia', ipp.reference
                        )
                    )
                    FROM "InvoicesProductPayment" ipp
                    INNER JOIN "InvoicesProduct" ip ON ip.id = ipp."invoiceProductId"
                    WHERE ip."invoiceId" = ff.invoice_id
                ),
                '[]'::JSONB
            ),
            'detalles', COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'consecutivo', item_row.rn,
                            'codigo_producto', item_row.codigo,
                            'descripcion', item_row.descripcion,
                            'cantidad', item_row.cantidad,
                            'unidad_medida', '94',
                            'precio_unitario', item_row.precio_unitario,
                            'valor_total', item_row.valor_total,
                            'impuestos', item_row.impuestos
                        )
                        ORDER BY item_row.rn
                    )
                    FROM (
                        SELECT
                            ROW_NUMBER() OVER (ORDER BY ip.id ASC) AS rn,
                            COALESCE(p.code, ip."productId"::TEXT) AS codigo,
                            COALESCE(NULLIF(ip.descripcion, ''), NULLIF(ip.servicios, ''), p.description, 'Servicio') AS descripcion,
                            COALESCE(ip.quantity, 1) AS cantidad,
                            ROUND(COALESCE(ip.price, 0)::NUMERIC, 2) AS precio_unitario,
                            ROUND((COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2) AS valor_total,
                            COALESCE(
                                (
                                    SELECT jsonb_agg(
                                        jsonb_build_object(
                                            'id', COALESCE(eq.cd_codigointe, '01'),
                                            'porcentaje', CASE WHEN ipt."valueTypeSnapshot" = 'PERCENTAGE' THEN ipt."valueSnapshot" ELSE 0 END,
                                            'base', ROUND((COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2),
                                            'valor', ROUND(COALESCE(ipt."explicitAmount", ipt."valueSnapshot", 0)::NUMERIC, 2)
                                        )
                                    )
                                    FROM "InvoicesProductTax" ipt
                                    INNER JOIN "ChargeAndTax" ct ON ct.id = ipt."chargeAndTaxId"
                                    LEFT JOIN "Interfaces" intf ON UPPER(intf.code) = 'PT_SIESA'
                                    LEFT JOIN "EquivalencesInterfaces" eq
                                        ON eq.id_interfaces = intf.id
                                       AND UPPER(eq.cd_maestro) IN ('IMPUESTO', 'TAX', 'TRIBUTO')
                                       AND eq.cd_codigo = COALESCE(ct.code, ct.id::TEXT)
                                    WHERE ipt."invoiceProductId" = ip.id
                                ),
                                '[]'::JSONB
                            ) AS impuestos
                        FROM "InvoicesProduct" ip
                        LEFT JOIN "Product" p ON p.id = ip."productId"
                        WHERE ip."invoiceId" = ff.invoice_id
                    ) item_row
                ),
                '[]'::JSONB
            ),
            'extension_agencia', jsonb_build_object(
                'pasajeros', COALESCE(
                    (
                        SELECT jsonb_agg(jsonb_build_object('nombre', pas.name, 'documento', pas.document))
                        FROM "InvoicesProductPasenger" pas
                        INNER JOIN "InvoicesProduct" ip ON ip.id = pas."invoiceProductId"
                        WHERE ip."invoiceId" = ff.invoice_id
                    ),
                    '[]'::JSONB
                )
            )
        )
    ELSE NULL END AS payload_final,

    -- 2) PAYLOAD XML/SOAP ESPECÍFICO DE PT SIESA (cuando p_tipo = 'SOAP')
    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'SOAP' THEN
        (
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">' ||
            '<soapenv:Header/><soapenv:Body><EnviarDocumento>' ||
            xmlelement(name "Encabezado",
                xmlelement(name "TipoDocumento", '01'),
                xmlelement(name "Prefijo", COALESCE(ff.resolucion_prefijo, ff.serie, '')),
                xmlelement(name "Consecutivo", COALESCE(ff.consecutivo, ff."internalNumber")),
                xmlelement(name "FechaEmision", TO_CHAR(ff.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD')),
                xmlelement(name "Moneda", COALESCE(ff.currency, 'COP'))
            )::TEXT ||
            xmlelement(name "Emisor",
                xmlelement(name "Nit", COALESCE(ep.nit, '')),
                xmlelement(name "RazonSocial", COALESCE(ep.razon_social, ff.sucursal_nombre, ''))
            )::TEXT ||
            xmlelement(name "Adquirente",
                xmlelement(name "TipoIdentificacion", '31'),
                xmlelement(name "NumeroIdentificacion", ff.cliente_documento),
                xmlelement(name "RazonSocial", ff.cliente_nombre),
                xmlelement(name "Correo", COALESCE(ff.cliente_contacto, ''))
            )::TEXT ||
            '<Detalles>' || COALESCE(
                (
                    SELECT string_agg(
                        xmlelement(name "Item",
                            xmlelement(name "Codigo", COALESCE(p.code, ip."productId"::TEXT)),
                            xmlelement(name "Descripcion", COALESCE(NULLIF(ip.descripcion, ''), p.description, 'Servicio')),
                            xmlelement(name "Cantidad", COALESCE(ip.quantity, 1)),
                            xmlelement(name "PrecioUnitario", ROUND(COALESCE(ip.price, 0)::NUMERIC, 2)),
                            xmlelement(name "ValorTotal", ROUND((COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2))
                        )::TEXT,
                        ''
                        ORDER BY ip.id ASC
                    )
                    FROM "InvoicesProduct" ip
                    LEFT JOIN "Product" p ON p.id = ip."productId"
                    WHERE ip."invoiceId" = ff.invoice_id
                ),
                ''
            ) || '</Detalles>' ||
            xmlelement(name "Totales",
                xmlelement(name "Subtotal", ROUND(COALESCE(ff."totalAmount" - ff."chargesAndTaxes", 0)::NUMERIC, 2)),
                xmlelement(name "Impuestos", ROUND(COALESCE(ff."chargesAndTaxes", 0)::NUMERIC, 2)),
                xmlelement(name "Total", ROUND(COALESCE(ff."totalAmount", 0)::NUMERIC, 2))
            )::TEXT ||
            '</EnviarDocumento></soapenv:Body></soapenv:Envelope>'
        )
    ELSE NULL END AS xml_payload
FROM facturas_filtradas ff
CROSS JOIN emisor_params ep
ORDER BY ff.invoice_id ASC
LIMIT 100;
$$;
