-- ============================================================================
-- Stored Procedure PostgreSQL para AgenciasNew
-- Confirma el resultado del envío a PT_SIESA / FACTURE en "Invoices"
-- y guarda el log completo en "EquivalenciasInterfaces_Log"
-- ============================================================================

CREATE OR REPLACE PROCEDURE public.sp_fe_confirmar_envio_agencias(
    IN p_invoice_id INTEGER,
    IN p_facturador TEXT,
    IN p_status_code INTEGER,
    IN p_estado TEXT,
    IN p_cufe TEXT,
    IN p_respuesta TEXT,
    IN p_latencia_ms INTEGER
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_interface_id INTEGER;
BEGIN
    SELECT id INTO v_interface_id
    FROM "Interfaces"
    WHERE UPPER(code) = UPPER(TRIM(p_facturador))
    LIMIT 1;

    UPDATE "Invoices"
    SET
        fe_facturador = UPPER(TRIM(p_facturador)),
        fe_estado = COALESCE(NULLIF(UPPER(TRIM(p_estado)), ''), CASE WHEN p_status_code BETWEEN 200 AND 299 THEN 'ENVIADO' ELSE 'ERROR' END),
        fe_cufe = COALESCE(NULLIF(TRIM(p_cufe), ''), fe_cufe),
        fe_ultimo_error = CASE WHEN p_status_code BETWEEN 200 AND 299 AND UPPER(COALESCE(p_estado, '')) NOT IN ('ERROR', 'RECHAZADO') THEN NULL ELSE LEFT(COALESCE(p_respuesta, ''), 2000) END,
        fe_fecha_envio = NOW(),
        fe_intentos = COALESCE(fe_intentos, 0) + 1
    WHERE id = p_invoice_id;

    INSERT INTO "EquivalenciasInterfaces_Log" (
        "Id_Interfaces",
        cd_maestro,
        cd_codigo,
        "cd_codigoInte",
        cd_operacion,
        ds_xmlrespuesta,
        "ds_Logpeticion",
        fecha_creacion
    ) VALUES (
        v_interface_id,
        'INVOICE_FE',
        p_invoice_id::TEXT,
        LEFT(COALESCE(p_cufe, ''), 50),
        UPPER(TRIM(p_facturador)) || '_' || COALESCE(p_estado, 'ENVIO'),
        p_respuesta,
        'HTTP ' || COALESCE(p_status_code::TEXT, '0') || ' | Latencia: ' || COALESCE(p_latencia_ms::TEXT, '0') || 'ms',
        NOW()
    );
END;
$$;
