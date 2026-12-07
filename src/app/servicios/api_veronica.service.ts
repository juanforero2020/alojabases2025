import { Injectable } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Router } from "@angular/router";

@Injectable({
  providedIn: "root",
})
export class ApiVeronicaService {

  //*****************SANDBOX VERONICA***************** */
  // public APIKEY = "0JXSvTZbe0WWqf6PxX9L"  //SANDBOX
  // private URLSECUENCIAL = "https://api-sbox.veronica.ec/api/v1.0/empresas" //SANDBOX
  // private URLFACTURACION = "https://api-sbox.veronica.ec/api/v2.0/sri";   //INTEGRACION DIRECTA SANDBOX
  // private URLFACTURACIONMANUAL = "https://api-sbox.veronica.ec/api/v2.0/comprobantes";   //INTEGRACION MANUAL SANDBOX


  //******************PRODUCCION VERONICA************ */
  public APIKEY = "vk_ef7784c00f964f90_4WDekdT6ABnDteAB9K_aws2390XR5E9oRHNz-KbJ2YQ"  //PRODUCCION
  private URLSECUENCIAL = "https://api-prod.veronica.ec/api/v1.0/empresas" //PRODUCCION
  private URLFACTURACION = "https://api-prod.veronica.ec/api/v2.0/sri";   //INTEGRACION DIRECTA PRODUCCION
  private URLFACTURACIONMANUAL = "https://api-prod.veronica.ec/api/v2.0/comprobantes";   //INTEGRACION MANUAL PRODUCCION
  private URLCONSULTACOMPROBANTES = "https://api-prod.veronica.ec/api/v1.0/comprobantes"; //CONSULTA DE FACTURAS EMITIDAS PRODUCCION


  constructor(public http: HttpClient, public router: Router) {}

  newFactura(factura) {
    const headers = new HttpHeaders().set('x-api-key', this.APIKEY);
    return this.http.post<any>(this.URLFACTURACION + "/facturas?logo=true&notificar=true", factura, {'headers': headers});
    //return this.http.post<any>(this.URL + "/facturas", factura, {'headers': headers});
  }


  /** Facturas emitidas en Veronica entre dos fechas (formato dd/MM/yyyy), paginadas. */
  consultarFacturasEmitidas(numeroRUC: string, fechaInicial: string, fechaFinal: string, page = 0, size = 200) {
    const params =
      `fechaInicial=${encodeURIComponent(fechaInicial)}` +
      `&fechaFinal=${encodeURIComponent(fechaFinal)}` +
      `&numero-ruc=${encodeURIComponent(numeroRUC)}` +
      `&page=${page}&size=${size}`;
    return this.http.get<any>(`${this.URLCONSULTACOMPROBANTES}/facturas?${params}`, {
      headers: new HttpHeaders({ accept: "application/json" }).set("x-api-key", this.APIKEY),
    });
  }

  obtenerSecuencia(numeroRUC : string) {
    return this.http.get<any>(this.URLSECUENCIAL + `/${numeroRUC}/secuenciales?codDoc=01`,  
    { headers: new HttpHeaders({'Content-Type': 'application/json'}).set('x-api-key', this.APIKEY)} );
  }

}
