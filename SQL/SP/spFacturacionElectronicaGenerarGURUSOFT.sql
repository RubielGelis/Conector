CREATE OR ALTER PROCEDURE spFacturacionElectronicaGenerarGURUSOFT
    @fuente VARCHAR(10),
    @numero VARCHAR(20),
    @tipo VARCHAR(10) -- 'REST' o 'SOAP'
AS
BEGIN
    SET NOCOUNT ON;

    -- VARIABLES DE PARÁMETROS (EMISOR)
    DECLARE @ParamTerceroCIA VARCHAR(20), @ParamCOMPANIA VARCHAR(200), @ParamCOMERCIAL VARCHAR(200), @EmailEmisor VARCHAR(200), @Telefono VARCHAR(50);
    DECLARE @FacturadorElect VARCHAR(50) = 'GURUSOFT';

    -- CARGAR PARÁMETROS DESDE TABLA parametr
    SELECT 
        @ParamTerceroCIA = MAX(CASE WHEN parametro = 'NITCIA' THEN valopar END),
        @ParamCOMPANIA   = MAX(CASE WHEN parametro = 'COMPANIA' THEN valopar END),
        @ParamCOMERCIAL  = MAX(CASE WHEN parametro = 'COMPANIACOMERCIAL' THEN valopar END),
        @EmailEmisor     = MAX(CASE WHEN parametro = 'EMAIL' THEN valopar END),
        @Telefono        = MAX(CASE WHEN parametro = 'TELCIA' THEN valopar END)
    FROM parametr WHERE parametro IN ('NITCIA', 'COMPANIA', 'COMPANIACOMERCIAL', 'EMAIL', 'TELCIA');

    -- VARIABLES DE FACTURA (RECEPTOR)
    DECLARE @id_factura INT, @nombre_receptor VARCHAR(250), @nit_receptor VARCHAR(20), @nrc_receptor VARCHAR(20);
    DECLARE @correo_receptor VARCHAR(250), @direccion_receptor VARCHAR(MAX), @ciudad_receptor VARCHAR(100), @depto_receptor VARCHAR(100);
    DECLARE @fecha_emision DATETIME, @total_letras VARCHAR(MAX), @total_pagar DECIMAL(18,2), @total_iva DECIMAL(18,2);

    -- 1. OBTENER DATOS DE LA FACTURA Y RECEPTOR
    SELECT 
        @id_factura = F.id,
        @nombre_receptor = F.ds_cliente_nombre,
        @nit_receptor = F.cd_cliente_codigo,
        @nrc_receptor = F.NCF, -- Ajustar según campo real para NRC
        @correo_receptor = F.ds_cliente_email,
        @direccion_receptor = F.ds_cliente_dir,
        @ciudad_receptor = F.ds_cliente_ciudad,
        @fecha_emision = F.dt_fecha,
        @total_pagar = 0 -- Se calculará o tomará de tabla resumen
    FROM fac_factura F
    WHERE F.cd_fuente = @fuente AND F.numero = @numero;

    -- LÓGICA REST (JSON)
    IF @tipo = 'REST'
    BEGIN
        SELECT (
            SELECT 
                -- Documento Relacionado
                (SELECT '01' as tipoDocumento, 1 as tipoGeneracion, @numero as numeroDocumento, CONVERT(VARCHAR(10), @fecha_emision, 126) as fechaEmision FOR JSON PATH) as documentoRelacionado,
                
                -- Emisor (Desde TERCEROS)
                (SELECT TOP 1 
                    '01' as tipoEstablecimiento, 
                    @ParamCOMERCIAL as nombreComercial, 
                    'M001' as codEstableMH, 
                    RTRIM(IDTERCERO) as nit, 
                    @ParamCOMPANIA as razon_social,
                    @EmailEmisor as correo,
                    @Telefono as telefono,
                    (SELECT RTRIM(DIRECCION) as complemento, @ciudad_receptor as municipio, '' as departamento FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) as direccion
                 FROM TERCEROS WHERE IDTERCERO = @ParamTerceroCIA FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) as emisor,
                
                -- Receptor
                (SELECT 
                    '36' as tipoDocumento, 
                    @nit_receptor as numDocumento, 
                    @nrc_receptor as nrc, 
                    @nombre_receptor as nombre, 
                    @correo_receptor as correo,
                    (SELECT @direccion_receptor as complemento, @ciudad_receptor as municipio FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) as direccion
                 FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) as receptor,

                -- Cuerpo Documento (Items Combinados)
                (
                    SELECT 
                        0 as psv, id_item as codigo, 1 as tipoItem, descripcion_item as descripcion, cantidad, precioUni,
                        (SELECT CAST(valor_imp as VARCHAR) FROM (SELECT valor_imp FROM #ImpuestosTemp WHERE item_id = Items.id_reg AND tabla = Items.tabla_ori) T FOR JSON PATH) as tributos
                    FROM (
                        -- Tiquetes
                        SELECT id as id_reg, 'TIQUETES' as tabla_ori, cd_tiquete as id_item, (ds_paxname + ' ' + ds_paxape) as descripcion_item, 1 as cantidad, am_tarifa as precioUni 
                        FROM Tiquetes WHERE id_fac_factura = @id_factura
                        UNION ALL
                        -- Servicios
                        SELECT id, 'SERVICIOS', cd_item, ds_servicio, in_cantpax, am_valorprov 
                        FROM Fac_Servicios WHERE id_fac_factura = @id_factura
                        UNION ALL
                        -- TAO
                        SELECT id, 'TAO', cd_coditem, ds_descrip, 1, Valor_Comision 
                        FROM fac_TAO WHERE id_fac_factura = @id_factura
                    ) AS Items
                    FOR JSON PATH
                ) as cuerpoDocumento,

                -- Resumen
                (SELECT 
                    @total_pagar as totalPagar, 
                    (SELECT codigo_forma_pago as codigo, monto_pago as montoPago FROM (
                        SELECT id_Tiquetes as id_reg, '01' as codigo_forma_pago, 0 as monto_pago FROM TiqueteFormaspago WHERE id_fac_factura = @id_factura
                    ) P FOR JSON PATH) as pagos
                 FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) as resumen
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
        ) AS Resultado;
    END

    -- LÓGICA SOAP (XML)
    ELSE IF @tipo = 'SOAP'
    BEGIN
        -- (Misma lógica estructurada en XML siguiendo el contrato de Gurusoft)
        WITH XMLNAMESPACES (
            'http://schemas.xmlsoap.org/soap/envelope/' as soapenv,
            'http://tempuri.org/' as tem,
            'http://schemas.datacontract.org/2004/07/GS.SV.EDOC.EMISION.SOAP.APPLICATION.DataContracts.Emision.Base' as gs,
            'http://schemas.datacontract.org/2004/07/GS.SV.EDOC.EMISION.SOAP.APPLICATION.DataContracts.Emision.FacturaConsumidorFinal' as gs2
        )
        SELECT 
            (
                SELECT 
                    'Credencial_Auto' as [tem:Credencial],
                    (
                        SELECT 
                            @ParamTerceroCIA as [gs:NitEmisor],
                            @ParamCOMPANIA as [gs:RazonSocialEmisor],
                            @nit_receptor as [gs:numeroIdentificacionReceptor],
                            @nombre_receptor as [gs:RazonSocialReceptor],
                            (
                                SELECT 
                                    1 as [gs:cantidad],
                                    id_item as [gs:codigo],
                                    descripcion_item as [gs:descripcion],
                                    precioUni as [gs:precioUni]
                                FROM (
                                    SELECT cd_tiquete as id_item, (ds_paxname + ' ' + ds_paxape) as descripcion_item, am_tarifa as precioUni FROM Tiquetes WHERE id_fac_factura = @id_factura
                                ) AS ItemsXML
                                FOR XML PATH('gs2:fcfCuerpoDocumentoWcfDto'), TYPE
                            ) as [gs2:Detalles]
                        FOR XML PATH('tem:Documento'), TYPE
                    )
                FOR XML PATH('tem:FacturaConsumidorFinal'), TYPE
            )
        FOR XML PATH('soapenv:Body'), ROOT('soapenv:Envelope');
    END
END
GO
