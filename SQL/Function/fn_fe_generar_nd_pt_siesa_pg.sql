-- ============================================================================
-- Función PostgreSQL (AgenciasNew) - NOTA DÉBITO (92) - PT SIESA
-- Tablas: "Invoices", "InvoicesProduct", "InvoicesProductTax",
--         "Client", "Branch", "SystemParameter", "Interfaces"
--
-- Devuelve (invoice_id, facturador = 'PT_SIESA', tipo_documento = '92', payload_final, xml_payload)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_fe_generar_nd_pt_siesa(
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
        'NITCIA', 'EMISOR_NIT', 'DVCIA', 'EMISOR_DV',
        'COMPANIA', 'EMISOR_NOMBRE', 'EMAIL', 'EMISOR_EMAIL',
        'TELCIA', 'EMISOR_TELEFONO'
    )
),
notas_base AS (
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
        i.fuente,
        i.serie,
        c.name AS cliente_nombre,
        c.document AS cliente_documento,
        c."contactInfo" AS cliente_contacto,
        c.address AS cliente_direccion,
        b.code AS sucursal_codigo,
        b.name AS sucursal_nombre
    FROM "Invoices" i
    INNER JOIN "Client" c ON c.id = i."clientId"
    INNER JOIN "Branch" b ON b.id = i."branchId"
    WHERE (
        (p_invoice_id IS NOT NULL AND i.id = p_invoice_id)
        OR (
            p_invoice_id IS NULL
            AND UPPER(COALESCE(i.fuente, '')) IN ('ND', 'NDE', 'NDB')
            AND COALESCE(i.fe_estado, 'PENDIENTE') IN ('PENDIENTE', 'ERROR')
            AND COALESCE(i.fe_intentos, 0) < 5
        )
    )
),
notas_filtradas AS (
    SELECT nb.*
    FROM notas_base nb
    WHERE UPPER(TRIM(nb.facturador_resuelto)) = COALESCE(NULLIF(UPPER(TRIM(p_facturador)), ''), 'PT_SIESA')
)
SELECT
    nf.invoice_id,
    nf.facturador_resuelto AS facturador,
    '92'::TEXT AS tipo_documento,

    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'REST' THEN
        jsonb_build_object(
            'encabezado', jsonb_build_object(
                'version_lote', '1.0',
                'tipodocumento', '92',
                'tipo_operacion', '32',
                'fecha_emision', TO_CHAR(nf.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD'),
                'hora_emision', TO_CHAR(nf.date AT TIME ZONE 'America/Bogota', 'HH24:MI:SS') || '-05:00',
                'prefijo', COALESCE(nf.serie, nf.fuente, 'ND'),
                'consecutivo', COALESCE(nf.consecutivo, nf."internalNumber"),
                'moneda', COALESCE(nf.currency, 'COP'),
                'tasa_cambio', COALESCE(nf."exchangeRate", 1),
                'referencia_interna', nf."internalNumber",
                'documento_referencia', jsonb_build_object(
                    'codigo_concepto_dian', '4',
                    'motivo', 'Cargo / Ajuste Nota Débito'
                )
            ),
            'emisor', jsonb_build_object(
                'nit', COALESCE(ep.nit, ''),
                'dv', COALESCE(ep.dv, ''),
                'razon_social', COALESCE(ep.razon_social, nf.sucursal_nombre, ''),
                'correo', COALESCE(ep.correo, ''),
                'telefono', COALESCE(ep.telefono, ''),
                'sucursal', nf.sucursal_codigo
            ),
            'adquirente', jsonb_build_object(
                'tipo_identificacion', '31',
                'numero_identificacion', nf.cliente_documento,
                'razon_social', nf.cliente_nombre,
                'correo', COALESCE(nf.cliente_contacto, ''),
                'direccion', COALESCE(nf.cliente_direccion, '')
            ),
            'totales', jsonb_build_object(
                'bruto', ROUND(ABS(COALESCE(nf."totalAmount" - nf."chargesAndTaxes", 0))::NUMERIC, 2),
                'impuestos', ROUND(ABS(COALESCE(nf."chargesAndTaxes", 0))::NUMERIC, 2),
                'total', ROUND(ABS(COALESCE(nf."totalAmount", 0))::NUMERIC, 2)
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
                            COALESCE(NULLIF(ip.descripcion, ''), NULLIF(ip.servicios, ''), p.description, 'Nota Débito') AS descripcion,
                            ABS(COALESCE(ip.quantity, 1)) AS cantidad,
                            ROUND(ABS(COALESCE(ip.price, 0))::NUMERIC, 2) AS precio_unitario,
                            ROUND(ABS(COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2) AS valor_total,
                            COALESCE(
                                (
                                    SELECT jsonb_agg(
                                        jsonb_build_object(
                                            'id', COALESCE(eq.cd_codigointe, '01'),
                                            'porcentaje', CASE WHEN ipt."valueTypeSnapshot" = 'PERCENTAGE' THEN ipt."valueSnapshot" ELSE 0 END,
                                            'base', ROUND(ABS(COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2),
                                            'valor', ROUND(ABS(COALESCE(ipt."explicitAmount", ipt."valueSnapshot", 0))::NUMERIC, 2)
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
                        WHERE ip."invoiceId" = nf.invoice_id
                    ) item_row
                ),
                '[]'::JSONB
            )
        )
    ELSE NULL END AS payload_final,

    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'SOAP' THEN
        (
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/><soapenv:Body><EnviarNotaDebito>' ||
            xmlelement(name "Encabezado",
                xmlelement(name "TipoDocumento", '92'),
                xmlelement(name "Prefijo", COALESCE(nf.serie, nf.fuente, 'ND')),
                xmlelement(name "Consecutivo", COALESCE(nf.consecutivo, nf."internalNumber")),
                xmlelement(name "FechaEmision", TO_CHAR(nf.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD'))
            )::TEXT ||
            xmlelement(name "Totales",
                xmlelement(name "Subtotal", ROUND(ABS(COALESCE(nf."totalAmount" - nf."chargesAndTaxes", 0))::NUMERIC, 2)),
                xmlelement(name "Impuestos", ROUND(ABS(COALESCE(nf."chargesAndTaxes", 0))::NUMERIC, 2)),
                xmlelement(name "Total", ROUND(ABS(COALESCE(nf."totalAmount", 0))::NUMERIC, 2))
            )::TEXT ||
            '</EnviarNotaDebito></soapenv:Body></soapenv:Envelope>'
        )
    ELSE NULL END AS xml_payload
FROM notas_filtradas nf
CROSS JOIN emisor_params ep
ORDER BY nf.invoice_id ASC
LIMIT 100;
$$;
