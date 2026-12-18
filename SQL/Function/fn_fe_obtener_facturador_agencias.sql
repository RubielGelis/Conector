-- ============================================================================
-- Función PostgreSQL para AgenciasNew
-- Determina qué facturador electrónico corresponde a una factura (PT_SIESA, FACTURE, etc.)
-- Prioridad de consulta en BD:
--   1. Parámetro por sucursal en "SystemParameter": FE_FACTURADOR_BRANCH_<codigo_sucursal>
--   2. Parámetro global en "SystemParameter": FE_FACTURADOR
--   3. Interfaz activa con bl_facturador = true en "Interfaces"
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_fe_obtener_facturador_agencias(
    p_branch_id INTEGER,
    p_implant_id INTEGER DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_branch_code TEXT;
    v_implant_code TEXT;
    v_facturador TEXT;
BEGIN
    -- 1. Override por Implant (si existe)
    IF p_implant_id IS NOT NULL THEN
        SELECT code INTO v_implant_code
        FROM "Implant"
        WHERE id = p_implant_id;

        IF v_implant_code IS NOT NULL THEN
            SELECT UPPER(TRIM(value)) INTO v_facturador
            FROM "SystemParameter"
            WHERE code = 'FE_FACTURADOR_IMPLANT_' || UPPER(TRIM(v_implant_code))
            LIMIT 1;

            IF v_facturador IS NOT NULL AND v_facturador <> '' THEN
                RETURN v_facturador;
            END IF;
        END IF;
    END IF;

    -- 2. Override por Sucursal / Branch (si existe)
    IF p_branch_id IS NOT NULL THEN
        SELECT code INTO v_branch_code
        FROM "Branch"
        WHERE id = p_branch_id;

        IF v_branch_code IS NOT NULL THEN
            SELECT UPPER(TRIM(value)) INTO v_facturador
            FROM "SystemParameter"
            WHERE code = 'FE_FACTURADOR_BRANCH_' || UPPER(TRIM(v_branch_code))
            LIMIT 1;

            IF v_facturador IS NOT NULL AND v_facturador <> '' THEN
                RETURN v_facturador;
            END IF;
        END IF;
    END IF;

    -- 3. Parámetro global en SystemParameter
    SELECT UPPER(TRIM(value)) INTO v_facturador
    FROM "SystemParameter"
    WHERE code = 'FE_FACTURADOR'
    LIMIT 1;

    IF v_facturador IS NOT NULL AND v_facturador <> '' THEN
        RETURN v_facturador;
    END IF;

    -- 4. Interfaz de facturación electrónica activa en "Interfaces"
    SELECT UPPER(TRIM(code)) INTO v_facturador
    FROM "Interfaces"
    WHERE bl_facturador = true
      AND inactivo = false
    ORDER BY id ASC
    LIMIT 1;

    RETURN COALESCE(v_facturador, 'PT_SIESA');
END;
$$;
