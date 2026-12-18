-- ============================================================================
-- Función PostgreSQL (AgenciasNew) - Facturador Electrónico: FACTURE (Estela)
-- Genera la estructura específica de Facture en formato REST (JSONB -> payload_final)
-- o SOAP (TEXT -> xml_payload), devolviendo el campo "facturador" = 'FACTURE'.
--
-- Compatible con Conector (Cron y Tiempo Real):
--   SELECT * FROM public.fn_fe_generar_facture('FACTURE', NULL);       -- Lote Cron
--   SELECT * FROM public.fn_fe_generar_facture(NULL, 1054);            -- Tiempo real
--   SELECT * FROM public.fn_fe_generar_facture('FACTURE', 1054, 'SOAP');
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_fe_generar_facture(
    p_facturador TEXT DEFAULT 'FACTURE',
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
    WHERE UPPER(TRIM(fb.facturador_resuelto)) = COALESCE(NULLIF(UPPER(TRIM(p_facturador)), ''), 'FACTURE')
)
SELECT
    ff.invoice_id,
    ff.facturador_resuelto AS facturador,
    '01'::TEXT AS tipo_documento,

    -- 1) PAYLOAD JSON ESPECÍFICO DE FACTURE / ESTELA (cuando p_tipo = 'REST')
    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'REST' THEN
        jsonb_build_object(
            'documentType', '01',
            'prefix', COALESCE(ff.resolucion_prefijo, ff.serie, ''),
            'number', COALESCE(ff.consecutivo, ff."internalNumber"),
            'issueDate', TO_CHAR(ff.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD'),
            'issueTime', TO_CHAR(ff.date AT TIME ZONE 'America/Bogota', 'HH24:MI:SS') || '-05:00',
            'currency', COALESCE(ff.currency, 'COP'),
            'exchangeRate', COALESCE(ff."exchangeRate", 1),
            'externalReference', ff."internalNumber",
            'resolution', jsonb_build_object(
                'numero', ff.resolucion_numero,
                'prefijo', ff.resolucion_prefijo,
                'rango_inicial', ff.resolucion_desde,
                'rango_final', ff.resolucion_hasta
            ),
            'issuer', jsonb_build_object(
                'identificationNumber', COALESCE(ep.nit, ''),
                'dv', COALESCE(ep.dv, ''),
                'legalName', COALESCE(ep.razon_social, ff.sucursal_nombre, ''),
                'email', COALESCE(ep.correo, ''),
                'phone', COALESCE(ep.telefono, '')
            ),
            'customer', jsonb_build_object(
                'identificationType', '31',
                'identificationNumber', ff.cliente_documento,
                'legalName', ff.cliente_nombre,
                'email', COALESCE(ff.cliente_contacto, ''),
                'address', COALESCE(ff.cliente_direccion, '')
            ),
            'lines', COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'lineNumber', item_row.rn,
                            'code', item_row.codigo,
                            'description', item_row.descripcion,
                            'quantity', item_row.cantidad,
                            'unitMeasure', '94',
                            'unitPrice', item_row.precio_unitario,
                            'lineExtensionAmount', item_row.valor_total,
                            'taxes', item_row.impuestos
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
                                            'taxCode', COALESCE(eq.cd_codigointe, '01'),
                                            'taxPercentage', CASE WHEN ipt."valueTypeSnapshot" = 'PERCENTAGE' THEN ipt."valueSnapshot" ELSE 0 END,
                                            'taxableAmount', ROUND((COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2),
                                            'taxAmount', ROUND(COALESCE(ipt."explicitAmount", ipt."valueSnapshot", 0)::NUMERIC, 2)
                                        )
                                    )
                                    FROM "InvoicesProductTax" ipt
                                    INNER JOIN "ChargeAndTax" ct ON ct.id = ipt."chargeAndTaxId"
                                    LEFT JOIN "Interfaces" intf ON UPPER(intf.code) = 'FACTURE'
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
            'paymentMeans', COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'paymentMeanCode', '10',
                            'amount', ROUND(COALESCE(ipp.amount, 0)::NUMERIC, 2),
                            'reference', ipp.reference
                        )
                    )
                    FROM "InvoicesProductPayment" ipp
                    INNER JOIN "InvoicesProduct" ip ON ip.id = ipp."invoiceProductId"
                    WHERE ip."invoiceId" = ff.invoice_id
                ),
                '[]'::JSONB
            ),
            'totals', jsonb_build_object(
                'lineExtensionAmount', ROUND(COALESCE(ff."totalAmount" - ff."chargesAndTaxes", 0)::NUMERIC, 2),
                'taxAmount', ROUND(COALESCE(ff."chargesAndTaxes", 0)::NUMERIC, 2),
                'payableAmount', ROUND(COALESCE(ff."totalAmount", 0)::NUMERIC, 2)
            )
        )
    ELSE NULL END AS payload_final,

    -- 2) PAYLOAD XML/SOAP ESPECÍFICO DE FACTURE (cuando p_tipo = 'SOAP')
    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'SOAP' THEN
        (
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">' ||
            '<soapenv:Header/><soapenv:Body><EmitirFactura>' ||
            xmlelement(name "Document",
                xmlelement(name "DocumentType", '01'),
                xmlelement(name "Prefix", COALESCE(ff.resolucion_prefijo, ff.serie, '')),
                xmlelement(name "Number", COALESCE(ff.consecutivo, ff."internalNumber")),
                xmlelement(name "IssueDate", TO_CHAR(ff.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD')),
                xmlelement(name "Currency", COALESCE(ff.currency, 'COP')),
                xmlelement(name "Issuer",
                    xmlelement(name "IdentificationNumber", COALESCE(ep.nit, '')),
                    xmlelement(name "LegalName", COALESCE(ep.razon_social, ff.sucursal_nombre, ''))
                ),
                xmlelement(name "Customer",
                    xmlelement(name "IdentificationType", '31'),
                    xmlelement(name "IdentificationNumber", ff.cliente_documento),
                    xmlelement(name "LegalName", ff.cliente_nombre),
                    xmlelement(name "Email", COALESCE(ff.cliente_contacto, ''))
                ),
                xmlelement(name "Totals",
                    xmlelement(name "LineExtensionAmount", ROUND(COALESCE(ff."totalAmount" - ff."chargesAndTaxes", 0)::NUMERIC, 2)),
                    xmlelement(name "TaxAmount", ROUND(COALESCE(ff."chargesAndTaxes", 0)::NUMERIC, 2)),
                    xmlelement(name "PayableAmount", ROUND(COALESCE(ff."totalAmount", 0)::NUMERIC, 2))
                )
            )::TEXT ||
            '</EmitirFactura></soapenv:Body></soapenv:Envelope>'
        )
    ELSE NULL END AS xml_payload
FROM facturas_filtradas ff
CROSS JOIN emisor_params ep
ORDER BY ff.invoice_id ASC
LIMIT 100;
$$;
