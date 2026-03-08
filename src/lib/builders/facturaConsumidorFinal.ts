export interface FacturaConsumidorFinalData {
    // Información de la cabecera / emisor
    CodActividadEmisor?: string;
    CorreoEmisor?: string;
    CorreoReceptor?: string;
    DepartamentoEmisor?: string;
    DescActividadEmisor?: string;
    DireccionEmisor?: string;
    EstablecimientoMHEmisor?: string;
    FechaGeneracion?: string;
    MunicipioEmisor?: string;
    NitEmisor?: string;
    NombreComercialEmisor?: string;
    NrcEmisor?: string;
    NumeroSecuencial?: string;
    PuntoVentaMHEmisor?: string;
    RazonSocialEmisor?: string;
    RazonSocialReceptor?: string;
    TelefonoEmisor?: string;
    tipoEstablecimientoEmisor?: string;

    // Detalles de los productos/servicios
    Detalles: Array<{
        cantidad?: number;
        codigo?: string;
        descripcion?: string;
        precioUni?: number;
        tipoItem?: number | string;
        uniMedida?: number | string;
        ventaGravada?: number;
        ivaItem?: number;
    }>;

    // Resumen
    montoTotalOperacion?: number;
    subTotal?: number;
    subTotalVentas?: number;
    totalGravada?: number;
    totalLetras?: string;
    condicionOperacion?: number | string;
    totalIva?: number;
    totalPagar?: number;
}

/**
 * Genera el XML SOAP para Factura Consumidor Final basado en la especificación
 * de Facturación Electrónica.
 * 
 * @param credencial Clave proveída para el nodo <tem:Credencial>
 * @param data Datos de la factura extraídos desde la Base de Datos (JSON)
 * @returns XML completo del SOAP Envelope
 */
export function buildFacturaConsumidorFinalXml(credencial: string, data: FacturaConsumidorFinalData): string {
    const generarDetalles = () => {
        if (!data.Detalles || data.Detalles.length === 0) return '';
        return data.Detalles.map(item => `
               <gs2:fcfCuerpoDocumentoWcfDto>
                  ${item.cantidad !== undefined ? `<gs:cantidad>${item.cantidad}</gs:cantidad>` : ''}
                  ${item.codigo ? `<gs:codigo>${item.codigo}</gs:codigo>` : ''}
                  ${item.descripcion ? `<gs:descripcion>${item.descripcion}</gs:descripcion>` : ''}
                  ${item.precioUni !== undefined ? `<gs:precioUni>${item.precioUni}</gs:precioUni>` : ''}
                  ${item.tipoItem !== undefined ? `<gs:tipoItem>${item.tipoItem}</gs:tipoItem>` : ''}
                  ${item.uniMedida !== undefined ? `<gs:uniMedida>${item.uniMedida}</gs:uniMedida>` : ''}
                  ${item.ventaGravada !== undefined ? `<gs:ventaGravada>${item.ventaGravada}</gs:ventaGravada>` : ''}
                  ${item.ivaItem !== undefined ? `<gs2:ivaItem>${item.ivaItem}</gs2:ivaItem>` : ''}
               </gs2:fcfCuerpoDocumentoWcfDto>`).join('');
    };

    return `
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" 
                  xmlns:tem="http://tempuri.org/" 
                  xmlns:gs="http://schemas.datacontract.org/2004/07/GS.SV.EDOC.EMISION.SOAP.APPLICATION.DataContracts.Emision.Base" 
                  xmlns:gs1="http://schemas.datacontract.org/2004/07/GS.SV.EDOC.EMISION.DOMAIN.SHARED.DTOs" 
                  xmlns:gs2="http://schemas.datacontract.org/2004/07/GS.SV.EDOC.EMISION.SOAP.APPLICATION.DataContracts.Emision.FacturaConsumidorFinal" 
                  xmlns:arr="http://schemas.microsoft.com/2003/10/Serialization/Arrays">
   <soapenv:Header/>
   <soapenv:Body>
      <tem:FacturaConsumidorFinal>
         <tem:Credencial>${credencial}</tem:Credencial>
         <tem:Documento>
            ${data.CodActividadEmisor ? `<gs:CodActividadEmisor>${data.CodActividadEmisor}</gs:CodActividadEmisor>` : ''}
            ${data.CorreoEmisor ? `<gs:CorreoEmisor>${data.CorreoEmisor}</gs:CorreoEmisor>` : ''}
            ${data.CorreoReceptor ? `<gs:CorreoReceptor>${data.CorreoReceptor}</gs:CorreoReceptor>` : ''}
            ${data.DepartamentoEmisor ? `<gs:DepartamentoEmisor>${data.DepartamentoEmisor}</gs:DepartamentoEmisor>` : ''}
            ${data.DescActividadEmisor ? `<gs:DescActividadEmisor>${data.DescActividadEmisor}</gs:DescActividadEmisor>` : ''}
            ${data.DireccionEmisor ? `<gs:DireccionEmisor>${data.DireccionEmisor}</gs:DireccionEmisor>` : ''}
            ${data.EstablecimientoMHEmisor ? `<gs:EstablecimientoMHEmisor>${data.EstablecimientoMHEmisor}</gs:EstablecimientoMHEmisor>` : ''}
            ${data.FechaGeneracion ? `<gs:FechaGeneracion>${data.FechaGeneracion}</gs:FechaGeneracion>` : ''}
            ${data.MunicipioEmisor ? `<gs:MunicipioEmisor>${data.MunicipioEmisor}</gs:MunicipioEmisor>` : ''}
            ${data.NitEmisor ? `<gs:NitEmisor>${data.NitEmisor}</gs:NitEmisor>` : ''}
            ${data.NombreComercialEmisor ? `<gs:NombreComercialEmisor>${data.NombreComercialEmisor}</gs:NombreComercialEmisor>` : ''}
            ${data.NrcEmisor ? `<gs:NrcEmisor>${data.NrcEmisor}</gs:NrcEmisor>` : ''}
            ${data.NumeroSecuencial ? `<gs:NumeroSecuencial>${data.NumeroSecuencial}</gs:NumeroSecuencial>` : ''}
            ${data.PuntoVentaMHEmisor ? `<gs:PuntoVentaMHEmisor>${data.PuntoVentaMHEmisor}</gs:PuntoVentaMHEmisor>` : ''}
            ${data.RazonSocialEmisor ? `<gs:RazonSocialEmisor>${data.RazonSocialEmisor}</gs:RazonSocialEmisor>` : ''}
            ${data.RazonSocialReceptor ? `<gs:RazonSocialReceptor>${data.RazonSocialReceptor}</gs:RazonSocialReceptor>` : ''}
            ${data.TelefonoEmisor ? `<gs:TelefonoEmisor>${data.TelefonoEmisor}</gs:TelefonoEmisor>` : ''}
            ${data.tipoEstablecimientoEmisor ? `<gs:tipoEstablecimientoEmisor>${data.tipoEstablecimientoEmisor}</gs:tipoEstablecimientoEmisor>` : ''}
            
            <gs2:Detalles>
               ${generarDetalles()}
            </gs2:Detalles>
            
            <gs2:Resumen>
               ${data.montoTotalOperacion !== undefined ? `<gs:montoTotalOperacion>${data.montoTotalOperacion}</gs:montoTotalOperacion>` : ''}
               ${data.subTotal !== undefined ? `<gs:subTotal>${data.subTotal}</gs:subTotal>` : ''}
               ${data.subTotalVentas !== undefined ? `<gs:subTotalVentas>${data.subTotalVentas}</gs:subTotalVentas>` : ''}
               ${data.totalGravada !== undefined ? `<gs:totalGravada>${data.totalGravada}</gs:totalGravada>` : ''}
               ${data.totalLetras ? `<gs:totalLetras>${data.totalLetras}</gs:totalLetras>` : ''}
               ${data.condicionOperacion !== undefined ? `<gs2:condicionOperacion>${data.condicionOperacion}</gs2:condicionOperacion>` : ''}
               ${data.totalIva !== undefined ? `<gs2:totalIva>${data.totalIva}</gs2:totalIva>` : ''}
               ${data.totalPagar !== undefined ? `<gs2:totalPagar>${data.totalPagar}</gs2:totalPagar>` : ''}
            </gs2:Resumen>
         </tem:Documento>
      </tem:FacturaConsumidorFinal>
   </soapenv:Body>
</soapenv:Envelope>`.trim();
}
