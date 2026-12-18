-- ============================================================================
-- Función PostgreSQL (AgenciasNew) - NOTA CRÉDITO (91) - FACTURE (Estela)
-- Tablas: "Invoices", "NotasCreditoNoRef", "InvoicesProduct", "InvoicesProductTax",
--         "Client", "Branch", "SystemParameter", "Interfaces"
--
-- Devuelve (invoice_id, facturador = 'FACTURE', tipo_documento = '91', payload_final, xml_payload)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_fe_generar_nc_facture(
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
        b.name AS sucursal_nombre,
        ncr.factura_serie AS ref_serie,
        ncr.factura_numero AS ref_numero,
        fref.fe_cufe AS ref_cufe,
        fref.date AS ref_fecha
    FROM "Invoices" i
    INNER JOIN "Client" c ON c.id = i."clientId"
    INNER JOIN "Branch" b ON b.id = i."branchId"
    LEFT JOIN "NotasCreditoNoRef" ncr
        ON COALESCE(ncr.fuente, '') = COALESCE(i.fuente, '')
       AND COALESCE(ncr.serie, '') = COALESCE(i.serie, '')
       AND COALESCE(ncr.consecutivo, '') = COALESCE(i.consecutivo, '')
    LEFT JOIN "Invoices" fref
        ON ncr.factura_numero IS NOT NULL
       AND COALESCE(fref.fuente, '') = COALESCE(ncr.factura_fuente, '')
       AND COALESCE(fref.serie, '') = COALESCE(ncr.factura_serie, '')
       AND COALESCE(fref.consecutivo, '') = COALESCE(ncr.factura_numero, '')
    WHERE (
        (p_invoice_id IS NOT NULL AND i.id = p_invoice_id)
        OR (
            p_invoice_id IS NULL
            AND (
                UPPER(COALESCE(i.fuente, '')) IN ('NC', 'NCE', 'NCR')
                OR ncr.id IS NOT NULL
            )
            AND COALESCE(i.fe_estado, 'PENDIENTE') IN ('PENDIENTE', 'ERROR')
            AND COALESCE(i.fe_intentos, 0) < 5
        )
    )
),
notas_filtradas AS (
    SELECT nb.*
    FROM notas_base nb
    WHERE UPPER(TRIM(nb.facturador_resuelto)) = COALESCE(NULLIF(UPPER(TRIM(p_facturador)), ''), 'FACTURE')
)
SELECT
    nf.invoice_id,
    nf.facturador_resuelto AS facturador,
    '91'::TEXT AS tipo_documento,

    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'REST' THEN
        jsonb_build_object(
            'documentType', '91',
            'operationType', CASE WHEN nf.ref_numero IS NOT NULL THEN '20' ELSE '22' END,
            'prefix', COALESCE(nf.serie, nf.fuente, 'NC'),
            'number', COALESCE(nf.consecutivo, nf."internalNumber"),
            'issueDate', TO_CHAR(nf.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD'),
            'issueTime', TO_CHAR(nf.date AT TIME ZONE 'America/Bogota', 'HH24:MI:SS') || '-05:00',
            'currency', COALESCE(nf.currency, 'COP'),
            'exchangeRate', COALESCE(nf."exchangeRate", 1),
            'externalReference', nf."internalNumber",
            'billingReference', CASE WHEN nf.ref_numero IS NOT NULL THEN
                jsonb_build_object(
                    'prefix', COALESCE(nf.ref_serie, ''),
                    'number', nf.ref_numero,
                    'uuid', COALESCE(nf.ref_cufe, ''),
                    'issueDate', CASE WHEN nf.ref_fecha IS NOT NULL THEN TO_CHAR(nf.ref_fecha AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') ELSE NULL END,
                    'discrepancyResponseCode', '2',
                    'discrepancyDescription', 'Anulación / Devolución Nota Crédito'
                )
            ELSE NULL END,
            'issuer', jsonb_build_object(
                'identificationNumber', COALESCE(ep.nit, ''),
                'dv', COALESCE(ep.dv, ''),
                'legalName', COALESCE(ep.razon_social, nf.sucursal_nombre, ''),
                'email', COALESCE(ep.correo, ''),
                'phone', COALESCE(ep.telefono, '')
            ),
            'customer', jsonb_build_object(
                'identificationType', '31',
                'identificationNumber', nf.cliente_documento,
                'legalName', nf.cliente_nombre,
                'email', COALESCE(nf.cliente_contacto, ''),
                'address', COALESCE(nf.cliente_direccion, '')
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
                            COALESCE(NULLIF(ip.descripcion, ''), NULLIF(ip.servicios, ''), p.description, 'Nota Crédito') AS descripcion,
                            ABS(COALESCE(ip.quantity, 1)) AS cantidad,
                            ROUND(ABS(COALESCE(ip.price, 0))::NUMERIC, 2) AS precio_unitario,
                            ROUND(ABS(COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2) AS valor_total,
                            COALESCE(
                                (
                                    SELECT jsonb_agg(
                                        jsonb_build_object(
                                            'taxCode', COALESCE(eq.cd_codigointe, '01'),
                                            'taxPercentage', CASE WHEN ipt."valueTypeSnapshot" = 'PERCENTAGE' THEN ipt."valueSnapshot" ELSE 0 END,
                                            'taxableAmount', ROUND(ABS(COALESCE(ip.quantity, 1) * COALESCE(ip.price, 0))::NUMERIC, 2),
                                            'taxAmount', ROUND(ABS(COALESCE(ipt."explicitAmount", ipt."valueSnapshot", 0))::NUMERIC, 2)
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
                        WHERE ip."invoiceId" = nf.invoice_id
                    ) item_row
                ),
                '[]'::JSONB
            ),
            'totals', jsonb_build_object(
                'lineExtensionAmount', ROUND(ABS(COALESCE(nf."totalAmount" - nf."chargesAndTaxes", 0))::NUMERIC, 2),
                'taxAmount', ROUND(ABS(COALESCE(nf."chargesAndTaxes", 0))::NUMERIC, 2),
                'payableAmount', ROUND(ABS(COALESCE(nf."totalAmount", 0))::NUMERIC, 2)
            )
        )
    ELSE NULL END AS payload_final,

    CASE WHEN UPPER(COALESCE(p_tipo, 'REST')) = 'SOAP' THEN
        (
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/><soapenv:Body><EmitirNotaCredito>' ||
            xmlelement(name "CreditNote",
                xmlelement(name "DocumentType", '91'),
                xmlelement(name "Prefix", COALESCE(nf.serie, nf.fuente, 'NC')),
                xmlelement(name "Number", COALESCE(nf.consecutivo, nf."internalNumber")),
                xmlelement(name "IssueDate", TO_CHAR(nf.date AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD')),
                xmlelement(name "ReferenceUUID", COALESCE(nf.ref_cufe, '')),
                xmlelement(name "PayableAmount", ROUND(ABS(COALESCE(nf."totalAmount", 0))::NUMERIC, 2))
            )::TEXT ||
            '</EmitirNotaCredito></soapenv:Body></soapenv:Envelope>'
        )
    ELSE NULL END AS xml_payload
FROM notas_filtradas nf
CROSS JOIN emisor_params ep
ORDER BY nf.invoice_id ASC
LIMIT 100;
$$;
