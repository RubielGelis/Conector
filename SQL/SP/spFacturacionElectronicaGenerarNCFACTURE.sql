-- ============================================================================
-- Stored Procedure SQL Server (BD: Agencias) - NOTA CRÉDITO (91) - FACTURE (Estela)
-- Tablas origen: fac_factura, Tiquetes, Fac_Servicios, fac_TAO,
--                tiquetecargos, fac_taocargos, impuestos, parametr
--
-- Devuelve: (document_id, facturador = 'FACTURE', tipo_documento = '91', payload_final, xml_payload)
-- ============================================================================

CREATE OR ALTER PROCEDURE dbo.spFacturacionElectronicaGenerarNCFACTURE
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

    SET @FacturadorBD = ISNULL(NULLIF(@FacturadorBD, ''), 'FACTURE');

    IF @fuente IS NULL AND @numero IS NULL AND @FacturadorBD <> 'FACTURE'
    BEGIN
        SELECT TOP 0
            CAST(0 AS INT) AS document_id,
            CAST('FACTURE' AS VARCHAR(50)) AS facturador,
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
                    '91' AS documentType,
                    CASE WHEN @numero_ref IS NOT NULL THEN '20' ELSE '22' END AS operationType,
                    RTRIM(ISNULL(F.cd_fuente, 'NC')) AS prefix,
                    RTRIM(ISNULL(CAST(F.numero AS VARCHAR(30)), '')) AS number,
                    CONVERT(VARCHAR(10), F.dt_fecha, 126) AS issueDate,
                    CONVERT(VARCHAR(8), F.dt_fecha, 108) + '-05:00' AS issueTime,
                    'COP' AS currency,
                    CAST(1 AS DECIMAL(10,4)) AS exchangeRate,
                    (
                        SELECT
                            ISNULL(@numero_ref, '') AS number,
                            ISNULL(@cufe_ref, '') AS uuid,
                            '2' AS discrepancyResponseCode,
                            @motivo_nc AS discrepancyDescription
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS billingReference,
                    (
                        SELECT
                            RTRIM(ISNULL(@ParamNitEmisor, '')) AS identificationNumber,
                            RTRIM(ISNULL(@ParamDvEmisor, '')) AS dv,
                            RTRIM(ISNULL(@ParamCompania, '')) AS legalName,
                            RTRIM(ISNULL(@ParamEmail, '')) AS email,
                            RTRIM(ISNULL(@ParamTelefono, '')) AS phone
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS issuer,
                    (
                        SELECT
                            '31' AS identificationType,
                            RTRIM(ISNULL(F.cd_cliente_codigo, '')) AS identificationNumber,
                            RTRIM(ISNULL(F.ds_cliente_nombre, '')) AS legalName,
                            RTRIM(ISNULL(F.ds_cliente_email, '')) AS email,
                            RTRIM(ISNULL(F.ds_cliente_dir, '')) AS address
                        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
                    ) AS customer,
                    (
                        SELECT
                            ROW_NUMBER() OVER (ORDER BY Items.tabla_ori, Items.id_reg) AS lineNumber,
                            Items.code,
                            Items.description,
                            Items.quantity,
                            '94' AS unitMeasure,
                            Items.unitPrice,
                            CAST(Items.quantity * Items.unitPrice AS DECIMAL(18,2)) AS lineExtensionAmount,
                            (
                                SELECT IMP.codigo_dian AS taxCode, IMP.porcentaje AS taxPercentage,
                                       IMP.base_imp AS taxableAmount, IMP.valor_imp AS taxAmount
                                FROM #ImpuestosDetalle IMP
                                WHERE IMP.id_fac_factura = F.id AND IMP.tabla_ori = Items.tabla_ori AND IMP.item_id = Items.id_reg
                                FOR JSON PATH
                            ) AS taxes
                        FROM (
                            SELECT id AS id_reg, '1_TIQ' AS tabla_ori, RTRIM(ISNULL(cd_tiquete, 'TIQ')) AS code,
                                   RTRIM(ISNULL(ds_paxname, '') + ' ' + ISNULL(ds_paxape, '')) AS description,
                                   CAST(1 AS DECIMAL(18,2)) AS quantity, ABS(CAST(ISNULL(am_tarifa, 0) AS DECIMAL(18,2))) AS unitPrice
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
                    ) AS lines,
                    (
                        SELECT
                            Tot.bruto AS lineExtensionAmount,
                            Tot.impuestos AS taxAmount,
                            CAST(Tot.bruto + Tot.impuestos AS DECIMAL(18,2)) AS payableAmount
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
                    ) AS totals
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
            '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/><soapenv:Body><EmitirNotaCredito>' +
            CAST((
                SELECT
                    '91' AS [CreditNote/DocumentType],
                    RTRIM(ISNULL(F.cd_fuente, 'NC')) AS [CreditNote/Prefix],
                    RTRIM(ISNULL(CAST(F.numero AS VARCHAR(30)), '')) AS [CreditNote/Number],
                    CONVERT(VARCHAR(10), F.dt_fecha, 126) AS [CreditNote/IssueDate],
                    ISNULL(@cufe_ref, '') AS [CreditNote/ReferenceUUID],
                    RTRIM(ISNULL(@ParamNitEmisor, '')) AS [CreditNote/Issuer/IdentificationNumber],
                    RTRIM(ISNULL(F.cd_cliente_codigo, '')) AS [CreditNote/Customer/IdentificationNumber]
                FOR XML PATH(''), TYPE
            ) AS NVARCHAR(MAX)) +
            '</EmitirNotaCredito></soapenv:Body></soapenv:Envelope>' AS xml_payload
        FROM #NotasTarget F
        ORDER BY F.id ASC;
    END

    DROP TABLE #ImpuestosDetalle;
    DROP TABLE #NotasTarget;
END;
GO
