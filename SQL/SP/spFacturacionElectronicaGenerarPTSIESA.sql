-- ============================================================================
-- Stored Procedure SQL Server (BD: Agencias) - Facturador Electrónico: PT SIESA
-- Tablas origen: fac_factura, Tiquetes, Fac_Servicios, fac_TAO,
--                tiquetecargos, fac_taocargos, impuestos, TiqueteFormaspago,
--                TERCEROS, parametr
--
-- Genera la estructura específica de PT Siesa en formato REST (payload_final)
-- o SOAP (xml_payload), devolviendo el campo "facturador" = 'PT_SIESA'.
--
-- Modos de ejecución:
--   EXEC dbo.spFacturacionElectronicaGenerarPTSIESA;                         -- Lote Cron (REST)
--   EXEC dbo.spFacturacionElectronicaGenerarPTSIESA @fuente='FV', @numero='1054', @tipo='REST';
--   EXEC dbo.spFacturacionElectronicaGenerarPTSIESA @fuente='FV', @numero='1054', @tipo='SOAP';
-- ============================================================================

CREATE OR ALTER PROCEDURE dbo.spFacturacionElectronicaGenerarPTSIESA
    @fuente VARCHAR(10) = NULL,
    @numero VARCHAR(20) = NULL,
    @tipo   VARCHAR(10) = 'REST' -- 'REST' o 'SOAP'
AS
BEGIN
    SET NOCOUNT ON;

    -- 1. CARGAR PARÁMETROS DEL EMISOR Y FACTURADOR ACTIVO DESDE parametr
    DECLARE @ParamNitEmisor VARCHAR(30),
            @ParamDvEmisor  VARCHAR(5),
            @ParamCompania  VARCHAR(200),
            @ParamEmail     VARCHAR(200),
            @ParamTelefono  VARCHAR(50),
            @FacturadorBD   VARCHAR(50);

    SELECT
        @ParamNitEmisor = MAX(CASE WHEN parametro = 'NITCIA' THEN valopar END),
        @ParamDvEmisor  = MAX(CASE WHEN parametro = 'DVCIA' THEN valopar END),
        @ParamCompania  = MAX(CASE WHEN parametro = 'COMPANIA' THEN valopar END),
        @ParamEmail     = MAX(CASE WHEN parametro = 'EMAIL' THEN valopar END),
        @ParamTelefono  = MAX(CASE WHEN parametro = 'TELCIA' THEN valopar END),
        @FacturadorBD   = MAX(CASE WHEN parametro = 'FACTURADOR_ELECTRONICO' THEN UPPER(LTRIM(RTRIM(valopar))) END)
    FROM parametr
    WHERE parametro IN ('NITCIA', 'DVCIA', 'COMPANIA', 'EMAIL', 'TELCIA', 'FACTURADOR_ELECTRONICO');

    SET @FacturadorBD = ISNULL(NULLIF(@FacturadorBD, ''), 'PT_SIESA');

    -- Si la BD no está configurada para PT_SIESA y es ejecución en lote, no retornar filas
    IF @fuente IS NULL AND @numero IS NULL AND @FacturadorBD <> 'PT_SIESA'
    BEGIN
        SELECT TOP 0
            CAST(0 AS INT) AS document_id,
            CAST('PT_SIESA' AS VARCHAR(50)) AS facturador,
            CAST('01' AS VARCHAR(10)) AS tipo_documento,
            CAST(NULL AS NVARCHAR(MAX)) AS payload_final,
            CAST(NULL AS NVARCHAR(MAX)) AS xml_payload;
        RETURN;
    END

    -- 2. SELECCIONAR FACTURAS A PROCESAR
    IF OBJECT_ID('tempdb..#FacturasTarget') IS NOT NULL DROP TABLE #FacturasTarget;
    SELECT TOP 100
        F.id,
        F.cd_fuente,
        F.numero,
        F.dt_fecha,
        F.cd_cliente_codigo,
        F.ds_cliente_nombre,
        F.ds_cliente_email,
        F.ds_cliente_dir
    INTO #FacturasTarget
    FROM fac_factura F
    WHERE (@fuente IS NULL OR F.cd_fuente = @fuente)
      AND (@numero IS NULL OR F.numero = @numero)
    ORDER BY F.id ASC;

    -- 3. CONSOLIDAR IMPUESTOS Y CARGOS DESDE tiquetecargos, fac_taocargos E impuestos
    -- (Ajustar nombres de columnas de valor/codigo si difieren en tu esquema de BD Agencias)
    IF OBJECT_ID('tempdb..#ImpuestosDetalle') IS NOT NULL DROP TABLE #ImpuestosDetalle;
    CREATE TABLE #ImpuestosDetalle (
        id_fac_factura INT NOT NULL,
        tabla_ori      VARCHAR(20) NOT NULL,
        item_id        INT NOT NULL,
        codigo_dian    VARCHAR(10) NOT NULL,
        porcentaje     DECIMAL(10,4) NOT NULL,
        base_imp       DECIMAL(18,2) NOT NULL,
        valor_imp      DECIMAL(18,2) NOT NULL
    );

    -- Impuestos / cargos de Tiquetes (tiquetecargos + impuestos)
    INSERT INTO #ImpuestosDetalle (id_fac_factura, tabla_ori, item_id, codigo_dian, porcentaje, base_imp, valor_imp)
    SELECT
        T.id_fac_factura,
        '1_TIQ',
        T.id,
        ISNULL(NULLIF(LTRIM(RTRIM(IMP.cd_coddian)), ''), '01'),
        CAST(ISNULL(IMP.pr_porcentaje, 0) AS DECIMAL(10,4)),
        CAST(ISNULL(T.am_tarifa, 0) AS DECIMAL(18,2)),
        CAST(ISNULL(TC.am_valor, 0) AS DECIMAL(18,2))
    FROM tiquetecargos TC
    INNER JOIN Tiquetes T ON T.id = TC.id_tiquetes
    INNER JOIN #FacturasTarget FT ON FT.id = T.id_fac_factura
    LEFT JOIN impuestos IMP ON IMP.cd_impuesto = TC.cd_impuesto;

    -- Impuestos / cargos de TAO (fac_taocargos + impuestos)
    INSERT INTO #ImpuestosDetalle (id_fac_factura, tabla_ori, item_id, codigo_dian, porcentaje, base_imp, valor_imp)
    SELECT
        TAO.id_fac_factura,
        '3_TAO',
        TAO.id,
        ISNULL(NULLIF(LTRIM(RTRIM(IMP.cd_coddian)), ''), '01'),
        CAST(ISNULL(IMP.pr_porcentaje, 0) AS DECIMAL(10,4)),
        CAST(ISNULL(TAO.Valor_Comision, 0) AS DECIMAL(18,2)),
        CAST(ISNULL(FTC.am_valor, 0) AS DECIMAL(18,2))
    FROM fac_taocargos FTC
    INNER JOIN fac_TAO TAO ON TAO.id = FTC.id_fac_tao
    INNER JOIN #FacturasTarget FT ON FT.id = TAO.id_fac_factura
    LEFT JOIN impuestos IMP ON IMP.cd_impuesto = FTC.cd_impuesto;

    -- 4. MODO REST (JSON ESPECÍFICO PT SIESA)
    IF UPPER(ISNULL(@tipo, 'REST')) = 'REST'
    BEGIN
        SELECT
            F.id AS document_id,
            @FacturadorBD AS facturador,
            '01' AS tipo_documento,
            (
                SELECT
                    -- Encabezado PT Siesa
                    (
                        SELECT
                            '1.0' AS version_lote,
                            '01' AS tipodocumento,
                            CONVERT(VARCHAR(10), F.dt_fecha, 126) AS fecha_emision,
                            CONVERT(VARCHAR(8), F.dt_fecha, 108) + '-05:00' AS hora_emision,
                            RTRIM(ISNULL(F.cd_fuente, '')) AS prefijo,
                            RTRIM(ISNULL(CAST(F.numero AS VARCHAR(30)), '')) AS consecutivo,
                            'COP' AS moneda,
                            CAST(1 AS DECIMAL(10,4)) AS tasa_cambio
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS encabezado,

                    -- Emisor
                    (
                        SELECT
                            RTRIM(ISNULL(@ParamNitEmisor, '')) AS nit,
                            RTRIM(ISNULL(@ParamDvEmisor, '')) AS dv,
                            RTRIM(ISNULL(@ParamCompania, '')) AS razon_social,
                            RTRIM(ISNULL(@ParamEmail, '')) AS correo,
                            RTRIM(ISNULL(@ParamTelefono, '')) AS telefono
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS emisor,

                    -- Adquirente
                    (
                        SELECT
                            '31' AS tipo_identificacion,
                            RTRIM(ISNULL(F.cd_cliente_codigo, '')) AS numero_identificacion,
                            RTRIM(ISNULL(F.ds_cliente_nombre, '')) AS razon_social,
                            RTRIM(ISNULL(F.ds_cliente_email, '')) AS correo,
                            RTRIM(ISNULL(F.ds_cliente_dir, '')) AS direccion
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS adquirente,

                    -- Detalles (Tiquetes + Servicios + TAO + impuestos por ítem)
                    (
                        SELECT
                            ROW_NUMBER() OVER (ORDER BY Items.tabla_ori, Items.id_reg) AS consecutivo,
                            Items.codigo_producto,
                            Items.descripcion,
                            Items.cantidad,
                            '94' AS unidad_medida,
                            Items.precio_unitario,
                            CAST(Items.cantidad * Items.precio_unitario AS DECIMAL(18,2)) AS valor_total,
                            (
                                SELECT
                                    IMP.codigo_dian AS id,
                                    IMP.porcentaje,
                                    IMP.base_imp AS base,
                                    IMP.valor_imp AS valor
                                FROM #ImpuestosDetalle IMP
                                WHERE IMP.id_fac_factura = F.id
                                  AND IMP.tabla_ori = Items.tabla_ori
                                  AND IMP.item_id = Items.id_reg
                                FOR JSON PATH
                            ) AS impuestos
                        FROM (
                            SELECT id AS id_reg, '1_TIQ' AS tabla_ori,
                                   RTRIM(ISNULL(cd_tiquete, 'TIQ')) AS codigo_producto,
                                   RTRIM(ISNULL(ds_paxname, '') + ' ' + ISNULL(ds_paxape, '')) AS descripcion,
                                   CAST(1 AS DECIMAL(18,2)) AS cantidad,
                                   CAST(ISNULL(am_tarifa, 0) AS DECIMAL(18,2)) AS precio_unitario
                            FROM Tiquetes
                            WHERE id_fac_factura = F.id
                            UNION ALL
                            SELECT id, '2_SRV',
                                   RTRIM(ISNULL(cd_item, 'SRV')),
                                   RTRIM(ISNULL(ds_servicio, 'Servicio')),
                                   CAST(ISNULL(in_cantpax, 1) AS DECIMAL(18,2)),
                                   CAST(ISNULL(am_valorprov, 0) AS DECIMAL(18,2))
                            FROM Fac_Servicios
                            WHERE id_fac_factura = F.id
                            UNION ALL
                            SELECT id, '3_TAO',
                                   RTRIM(ISNULL(cd_coditem, 'TAO')),
                                   RTRIM(ISNULL(ds_descrip, 'TAO')),
                                   CAST(1 AS DECIMAL(18,2)),
                                   CAST(ISNULL(Valor_Comision, 0) AS DECIMAL(18,2))
                            FROM fac_TAO
                            WHERE id_fac_factura = F.id
                        ) AS Items
                        FOR JSON PATH
                    ) AS detalles,

                    -- Formas de pago (TiqueteFormaspago)
                    (
                        SELECT
                            ISNULL(NULLIF(LTRIM(RTRIM(P.cd_formapago)), ''), '10') AS medio_pago,
                            CAST(ISNULL(P.am_valor, 0) AS DECIMAL(18,2)) AS monto
                        FROM TiqueteFormaspago P
                        WHERE P.id_fac_factura = F.id
                        FOR JSON PATH
                    ) AS pagos,

                    -- Totales (Bruto + Impuestos consolidados)
                    (
                        SELECT
                            Tot.bruto,
                            Tot.impuestos,
                            CAST(Tot.bruto + Tot.impuestos AS DECIMAL(18,2)) AS total
                        FROM (
                            SELECT
                                CAST(
                                    ISNULL((SELECT SUM(CAST(ISNULL(am_tarifa, 0) AS DECIMAL(18,2))) FROM Tiquetes WHERE id_fac_factura = F.id), 0)
                                    + ISNULL((SELECT SUM(CAST(ISNULL(in_cantpax, 1) * ISNULL(am_valorprov, 0) AS DECIMAL(18,2))) FROM Fac_Servicios WHERE id_fac_factura = F.id), 0)
                                    + ISNULL((SELECT SUM(CAST(ISNULL(Valor_Comision, 0) AS DECIMAL(18,2))) FROM fac_TAO WHERE id_fac_factura = F.id), 0)
                                AS DECIMAL(18,2)) AS bruto,
                                CAST(
                                    ISNULL((SELECT SUM(valor_imp) FROM #ImpuestosDetalle WHERE id_fac_factura = F.id), 0)
                                AS DECIMAL(18,2)) AS impuestos
                        ) Tot
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS totales
                FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
            ) AS payload_final,
            CAST(NULL AS NVARCHAR(MAX)) AS xml_payload
        FROM #FacturasTarget F
        ORDER BY F.id ASC;
    END

    -- 5. MODO SOAP (XML ESPECÍFICO PT SIESA)
    ELSE
    BEGIN
        SELECT
            F.id AS document_id,
            @FacturadorBD AS facturador,
            '01' AS tipo_documento,
            CAST(NULL AS NVARCHAR(MAX)) AS payload_final,
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/><soapenv:Body><EnviarDocumento>' +
            CAST((
                SELECT
                    '01' AS [Encabezado/TipoDocumento],
                    RTRIM(ISNULL(F.cd_fuente, '')) AS [Encabezado/Prefijo],
                    RTRIM(ISNULL(CAST(F.numero AS VARCHAR(30)), '')) AS [Encabezado/Consecutivo],
                    CONVERT(VARCHAR(10), F.dt_fecha, 126) AS [Encabezado/FechaEmision],
                    'COP' AS [Encabezado/Moneda],
                    RTRIM(ISNULL(@ParamNitEmisor, '')) AS [Emisor/Nit],
                    RTRIM(ISNULL(@ParamCompania, '')) AS [Emisor/RazonSocial],
                    '31' AS [Adquirente/TipoIdentificacion],
                    RTRIM(ISNULL(F.cd_cliente_codigo, '')) AS [Adquirente/NumeroIdentificacion],
                    RTRIM(ISNULL(F.ds_cliente_nombre, '')) AS [Adquirente/RazonSocial],
                    RTRIM(ISNULL(F.ds_cliente_email, '')) AS [Adquirente/Correo],
                    ISNULL((SELECT SUM(valor_imp) FROM #ImpuestosDetalle WHERE id_fac_factura = F.id), 0) AS [Totales/Impuestos]
                FOR XML PATH(''), TYPE
            ) AS NVARCHAR(MAX)) +
            '</EnviarDocumento></soapenv:Body></soapenv:Envelope>' AS xml_payload
        FROM #FacturasTarget F
        ORDER BY F.id ASC;
    END

    DROP TABLE #ImpuestosDetalle;
    DROP TABLE #FacturasTarget;
END;
GO
