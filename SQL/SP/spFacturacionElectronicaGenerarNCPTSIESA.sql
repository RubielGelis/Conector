-- ============================================================================
-- Stored Procedure SQL Server (BD: Agencias) - NOTA CRÉDITO (91) - PT SIESA
-- Tablas origen: fac_factura, Tiquetes, Fac_Servicios, fac_TAO,
--                tiquetecargos, fac_taocargos, impuestos, parametr
--
-- Devuelve: (document_id, facturador = 'PT_SIESA', tipo_documento = '91', payload_final, xml_payload)
-- ============================================================================

CREATE OR ALTER PROCEDURE dbo.spFacturacionElectronicaGenerarNCPTSIESA
    @fuente         VARCHAR(10) = NULL,
    @numero         VARCHAR(20) = NULL,
    @tipo           VARCHAR(10) = 'REST', -- 'REST' o 'SOAP'
    @cufe_ref       VARCHAR(200) = NULL,
    @numero_ref     VARCHAR(30) = NULL,
    @motivo_nc      VARCHAR(250) = 'Anulación / Devolución Nota Crédito'
AS
BEGIN
    SET NOCOUNT ON;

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

    IF @fuente IS NULL AND @numero IS NULL AND @FacturadorBD <> 'PT_SIESA'
    BEGIN
        SELECT TOP 0
            CAST(0 AS INT) AS document_id,
            CAST('PT_SIESA' AS VARCHAR(50)) AS facturador,
            CAST('91' AS VARCHAR(10)) AS tipo_documento,
            CAST(NULL AS NVARCHAR(MAX)) AS payload_final,
            CAST(NULL AS NVARCHAR(MAX)) AS xml_payload;
        RETURN;
    END

    IF OBJECT_ID('tempdb..#NotasTarget') IS NOT NULL DROP TABLE #NotasTarget;
    SELECT TOP 100
        F.id, F.cd_fuente, F.numero, F.dt_fecha,
        F.cd_cliente_codigo, F.ds_cliente_nombre, F.ds_cliente_email, F.ds_cliente_dir
    INTO #NotasTarget
    FROM fac_factura F
    WHERE (
        (@fuente IS NOT NULL AND F.cd_fuente = @fuente)
        OR (@fuente IS NULL AND UPPER(LTRIM(RTRIM(ISNULL(F.cd_fuente, '')))) IN ('NC', 'NCE', 'NCR'))
    )
      AND (@numero IS NULL OR F.numero = @numero)
    ORDER BY F.id ASC;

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

    INSERT INTO #ImpuestosDetalle
    SELECT T.id_fac_factura, '1_TIQ', T.id,
           ISNULL(NULLIF(LTRIM(RTRIM(IMP.cd_coddian)), ''), '01'),
           CAST(ISNULL(IMP.pr_porcentaje, 0) AS DECIMAL(10,4)),
           ABS(CAST(ISNULL(T.am_tarifa, 0) AS DECIMAL(18,2))),
           ABS(CAST(ISNULL(TC.am_valor, 0) AS DECIMAL(18,2)))
    FROM tiquetecargos TC
    INNER JOIN Tiquetes T ON T.id = TC.id_tiquetes
    INNER JOIN #NotasTarget FT ON FT.id = T.id_fac_factura
    LEFT JOIN impuestos IMP ON IMP.cd_impuesto = TC.cd_impuesto;

    INSERT INTO #ImpuestosDetalle
    SELECT TAO.id_fac_factura, '3_TAO', TAO.id,
           ISNULL(NULLIF(LTRIM(RTRIM(IMP.cd_coddian)), ''), '01'),
           CAST(ISNULL(IMP.pr_porcentaje, 0) AS DECIMAL(10,4)),
           ABS(CAST(ISNULL(TAO.Valor_Comision, 0) AS DECIMAL(18,2))),
           ABS(CAST(ISNULL(FTC.am_valor, 0) AS DECIMAL(18,2)))
    FROM fac_taocargos FTC
    INNER JOIN fac_TAO TAO ON TAO.id = FTC.id_fac_tao
    INNER JOIN #NotasTarget FT ON FT.id = TAO.id_fac_factura
    LEFT JOIN impuestos IMP ON IMP.cd_impuesto = FTC.cd_impuesto;

    IF UPPER(ISNULL(@tipo, 'REST')) = 'REST'
    BEGIN
        SELECT
            F.id AS document_id,
            @FacturadorBD AS facturador,
            '91' AS tipo_documento,
            (
                SELECT
                    (
                        SELECT
                            '1.0' AS version_lote,
                            '91' AS tipodocumento,
                            CASE WHEN @numero_ref IS NOT NULL THEN '20' ELSE '22' END AS tipo_operacion,
                            CONVERT(VARCHAR(10), F.dt_fecha, 126) AS fecha_emision,
                            CONVERT(VARCHAR(8), F.dt_fecha, 108) + '-05:00' AS hora_emision,
                            RTRIM(ISNULL(F.cd_fuente, 'NC')) AS prefijo,
                            RTRIM(ISNULL(CAST(F.numero AS VARCHAR(30)), '')) AS consecutivo,
                            'COP' AS moneda,
                            CAST(1 AS DECIMAL(10,4)) AS tasa_cambio,
                            (
                                SELECT
                                    ISNULL(@numero_ref, '') AS consecutivo,
                                    ISNULL(@cufe_ref, '') AS cufe,
                                    '2' AS codigo_concepto_dian,
                                    @motivo_nc AS motivo
                                FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                            ) AS documento_referencia
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS encabezado,
                    (
                        SELECT
                            RTRIM(ISNULL(@ParamNitEmisor, '')) AS nit,
                            RTRIM(ISNULL(@ParamDvEmisor, '')) AS dv,
                            RTRIM(ISNULL(@ParamCompania, '')) AS razon_social,
                            RTRIM(ISNULL(@ParamEmail, '')) AS correo,
                            RTRIM(ISNULL(@ParamTelefono, '')) AS telefono
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS emisor,
                    (
                        SELECT
                            '31' AS tipo_identificacion,
                            RTRIM(ISNULL(F.cd_cliente_codigo, '')) AS numero_identificacion,
                            RTRIM(ISNULL(F.ds_cliente_nombre, '')) AS razon_social,
                            RTRIM(ISNULL(F.ds_cliente_email, '')) AS correo,
                            RTRIM(ISNULL(F.ds_cliente_dir, '')) AS direccion
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS adquirente,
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
                                SELECT IMP.codigo_dian AS id, IMP.porcentaje, IMP.base_imp AS base, IMP.valor_imp AS valor
                                FROM #ImpuestosDetalle IMP
                                WHERE IMP.id_fac_factura = F.id AND IMP.tabla_ori = Items.tabla_ori AND IMP.item_id = Items.id_reg
                                FOR JSON PATH
                            ) AS impuestos
                        FROM (
                            SELECT id AS id_reg, '1_TIQ' AS tabla_ori, RTRIM(ISNULL(cd_tiquete, 'TIQ')) AS codigo_producto,
                                   RTRIM(ISNULL(ds_paxname, '') + ' ' + ISNULL(ds_paxape, '')) AS descripcion,
                                   CAST(1 AS DECIMAL(18,2)) AS cantidad, ABS(CAST(ISNULL(am_tarifa, 0) AS DECIMAL(18,2))) AS precio_unitario
                            FROM Tiquetes WHERE id_fac_factura = F.id
                            UNION ALL
                            SELECT id, '2_SRV', RTRIM(ISNULL(cd_item, 'SRV')), RTRIM(ISNULL(ds_servicio, 'Servicio')),
                                   ABS(CAST(ISNULL(in_cantpax, 1) AS DECIMAL(18,2))), ABS(CAST(ISNULL(am_valorprov, 0) AS DECIMAL(18,2)))
                            FROM Fac_Servicios WHERE id_fac_factura = F.id
                            UNION ALL
                            SELECT id, '3_TAO', RTRIM(ISNULL(cd_coditem, 'TAO')), RTRIM(ISNULL(ds_descrip, 'TAO')),
                                   CAST(1 AS DECIMAL(18,2)), ABS(CAST(ISNULL(Valor_Comision, 0) AS DECIMAL(18,2)))
                            FROM fac_TAO WHERE id_fac_factura = F.id
                        ) AS Items
                        FOR JSON PATH
                    ) AS detalles,
                    (
                        SELECT
                            Tot.bruto, Tot.impuestos, CAST(Tot.bruto + Tot.impuestos AS DECIMAL(18,2)) AS total
                        FROM (
                            SELECT
                                CAST(
                                    ISNULL((SELECT SUM(ABS(CAST(ISNULL(am_tarifa, 0) AS DECIMAL(18,2)))) FROM Tiquetes WHERE id_fac_factura = F.id), 0)
                                    + ISNULL((SELECT SUM(ABS(CAST(ISNULL(in_cantpax, 1) * ISNULL(am_valorprov, 0) AS DECIMAL(18,2)))) FROM Fac_Servicios WHERE id_fac_factura = F.id), 0)
                                    + ISNULL((SELECT SUM(ABS(CAST(ISNULL(Valor_Comision, 0) AS DECIMAL(18,2)))) FROM fac_TAO WHERE id_fac_factura = F.id), 0)
                                AS DECIMAL(18,2)) AS bruto,
                                CAST(ISNULL((SELECT SUM(valor_imp) FROM #ImpuestosDetalle WHERE id_fac_factura = F.id), 0) AS DECIMAL(18,2)) AS impuestos
                        ) Tot
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS totales
                FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
            ) AS payload_final,
            CAST(NULL AS NVARCHAR(MAX)) AS xml_payload
        FROM #NotasTarget F
        ORDER BY F.id ASC;
    END
    ELSE
    BEGIN
        SELECT
            F.id AS document_id,
            @FacturadorBD AS facturador,
            '91' AS tipo_documento,
            CAST(NULL AS NVARCHAR(MAX)) AS payload_final,
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/><soapenv:Body><EnviarNotaCredito>' +
            CAST((
                SELECT
                    '91' AS [Encabezado/TipoDocumento],
                    RTRIM(ISNULL(F.cd_fuente, 'NC')) AS [Encabezado/Prefijo],
                    RTRIM(ISNULL(CAST(F.numero AS VARCHAR(30)), '')) AS [Encabezado/Consecutivo],
                    CONVERT(VARCHAR(10), F.dt_fecha, 126) AS [Encabezado/FechaEmision],
                    ISNULL(@cufe_ref, '') AS [Encabezado/CufeReferencia],
                    RTRIM(ISNULL(@ParamNitEmisor, '')) AS [Emisor/Nit],
                    RTRIM(ISNULL(F.cd_cliente_codigo, '')) AS [Adquirente/NumeroIdentificacion]
                FOR XML PATH(''), TYPE
            ) AS NVARCHAR(MAX)) +
            '</EnviarNotaCredito></soapenv:Body></soapenv:Envelope>' AS xml_payload
        FROM #NotasTarget F
        ORDER BY F.id ASC;
    END

    DROP TABLE #ImpuestosDetalle;
    DROP TABLE #NotasTarget;
END;
GO
