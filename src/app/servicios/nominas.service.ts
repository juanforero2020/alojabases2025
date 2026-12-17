import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { map } from "rxjs/operators";
import { environment } from "src/environments/environment";
import {
  fechaCalendarioParam,
  normalizarAjusteNomina,
  normalizarEventoDominical,
  normalizarEventoPagoProgramado,
  normalizarEventoCobroPrestamo,
  normalizarPrestamoAbonoResumen,
  normalizarNominaConfigGlobal,
  normalizarProyeccionPago,
  normalizarReglaPagoNomina,
  normalizarReporteEstadoEmpleado,
  normalizarTablaAmortizacion,
  normalizarTablaMaestraSalarial,
} from "../pages/nominas/nominas-fecha.util";
import {
  AjusteNominaPendiente,
  BeneficiarioNomina,
  EventoPagoDominical,
  DesgloseDescuentosEvento,
  EventoPagoProgramado,
  EventoCobroPrestamo,
  PrestamoAbonoResumen,
  FuenteDescuentoPrestamo,
  FilaAmortizacion,
  FacturaPendienteProveedor,
  NominaConfigGlobal,
  OpcionBeneficiarioBusqueda,
  ProyeccionPagoNomina,
  ReglaPagoNomina,
  ReporteEstadoEmpleado,
  SimulacionDominical,
  TablaMaestraSalarial,
} from "../pages/nominas/nominas";

@Injectable({
  providedIn: "root",
})
export class NominasService {
  private URL = `${environment.services.urlServices}/nominas`;

  constructor(public http: HttpClient) {}

  getTablasMaestrasSalariales() {
    return this.http
      .get<TablaMaestraSalarial[]>(`${this.URL}/tabla-maestra-salarial`)
      .pipe(map((lista) => (lista || []).map(normalizarTablaMaestraSalarial)));
  }

  getTablaMaestraSalarialPorCedula(cedula: string) {
    return this.http
      .get<TablaMaestraSalarial>(`${this.URL}/tabla-maestra-salarial/${cedula}`)
      .pipe(map((registro) => normalizarTablaMaestraSalarial(registro)));
  }

  crearTablaMaestraSalarial(registro: TablaMaestraSalarial) {
    return this.http.post(`${this.URL}/tabla-maestra-salarial`, registro);
  }

  actualizarTablaMaestraSalarial(
    id: string,
    registro: Partial<TablaMaestraSalarial>
  ) {
    return this.http.put(`${this.URL}/tabla-maestra-salarial/${id}`, registro);
  }

  eliminarTablaMaestraSalarial(id: string) {
    return this.http.delete(`${this.URL}/tabla-maestra-salarial/${id}`);
  }

  getConfigGlobal() {
    return this.http
      .get<NominaConfigGlobal>(`${this.URL}/config-global`)
      .pipe(map((config) => normalizarNominaConfigGlobal(config)));
  }

  guardarConfigGlobal(config: NominaConfigGlobal) {
    return this.http.put(`${this.URL}/config-global`, config);
  }

  restablecerConfigGlobal() {
    return this.http.post(`${this.URL}/config-global/restablecer`, {});
  }

  getBeneficiariosBusqueda(tipo: "Interno" | "Externo") {
    return this.http.get<OpcionBeneficiarioBusqueda[]>(
      `${this.URL}/beneficiarios-busqueda`,
      { params: { tipo } }
    );
  }

  getBeneficiarioInterno(cedula: string) {
    return this.http.get<BeneficiarioNomina>(
      `${this.URL}/beneficiario-interno/${cedula}`
    );
  }

  getBeneficiarioExterno(documento: string) {
    return this.http.get<BeneficiarioNomina>(
      `${this.URL}/beneficiario-externo/${documento}`
    );
  }

  getFacturasPendientesProveedor(proveedor: string) {
    return this.http.get<FacturaPendienteProveedor[]>(
      `${this.URL}/facturas-pendientes-proveedor`,
      {
        params: { proveedor: proveedor || "" },
      }
    );
  }

  getReglasPago() {
    return this.http
      .get<ReglaPagoNomina[]>(`${this.URL}/reglas-pago`)
      .pipe(map((lista) => (lista || []).map(normalizarReglaPagoNomina)));
  }

  getConceptosDescuento() {
    return this.http.get<string[]>(`${this.URL}/conceptos-descuento`);
  }

  getConceptosExternos() {
    return this.http.get<string[]>(`${this.URL}/conceptos-externos`);
  }

  getReglaPago(id: string) {
    return this.http
      .get<ReglaPagoNomina>(`${this.URL}/reglas-pago/${id}`)
      .pipe(map((regla) => normalizarReglaPagoNomina(regla)));
  }

  getProyeccionRegla(id: string, meses?: number) {
    const q = meses ? `?meses=${meses}` : "";
    return this.http
      .get<ProyeccionPagoNomina>(
        `${this.URL}/reglas-pago/${id}/proyeccion${q}`
      )
      .pipe(map((proyeccion) => normalizarProyeccionPago(proyeccion)));
  }

  vistaPreviaProyeccion(regla: ReglaPagoNomina) {
    return this.http
      .post<ProyeccionPagoNomina>(`${this.URL}/reglas-pago/vista-previa`, regla)
      .pipe(map((proyeccion) => normalizarProyeccionPago(proyeccion)));
  }

  crearReglaPago(regla: ReglaPagoNomina) {
    return this.http.post(`${this.URL}/reglas-pago`, regla);
  }

  actualizarReglaPago(id: string, regla: Partial<ReglaPagoNomina>) {
    return this.http.put(`${this.URL}/reglas-pago/${id}`, regla);
  }

  autorizarReglaPago(id: string, payload: { usuario?: string; sucursal?: string } = {}) {
    return this.http.put(`${this.URL}/reglas-pago/${id}/autorizar`, payload);
  }

  extenderEventosReglaPago(
    id: string,
    payload?: { cantidadCuotas?: number }
  ) {
    return this.http.put<{
      status: string;
      data: {
        eventosGenerados: number;
        totalCuotas: number;
        cuotaDesde: number;
        cuotaHasta: number;
      };
    }>(`${this.URL}/reglas-pago/${id}/extender-eventos`, payload || {});
  }

  finalizarReglaPago(id: string) {
    return this.http.put(`${this.URL}/reglas-pago/${id}/finalizar`, {});
  }

  eliminarReglaPago(id: string) {
    return this.http.delete(`${this.URL}/reglas-pago/${id}`);
  }

  simularDominical(payload: {
    fecha: Date | string;
    sucursal?: string;
    cedula?: string;
  }) {
    return this.http.post<SimulacionDominical>(
      `${this.URL}/dominical/simular`,
      {
        ...payload,
        fecha: fechaCalendarioParam(payload.fecha as Date) || payload.fecha,
      }
    );
  }

  liquidarDominical(payload: {
    fecha: Date | string;
    sucursal?: string;
    cedula?: string;
    usuario?: string;
    rol?: string;
    esAdministrador?: boolean;
    esUsuario?: boolean;
    aplicarAjustes?: boolean;
  }) {
    return this.http.post(`${this.URL}/dominical/liquidar`, {
      ...payload,
      fecha: fechaCalendarioParam(payload.fecha as Date) || payload.fecha,
    });
  }

  getEventosDominical(fecha?: string, cedula?: string) {
    let q = "";
    if (fecha) q += `fecha=${fecha}&`;
    if (cedula) q += `cedula=${cedula}&`;
    return this.http
      .get<EventoPagoDominical[]>(`${this.URL}/dominical/eventos?${q}`)
      .pipe(map((lista) => (lista || []).map(normalizarEventoDominical)));
  }

  getAjustesPendientesNomina(cedula?: string) {
    const q = cedula ? `?cedula=${cedula}` : "";
    return this.http
      .get<AjusteNominaPendiente[]>(
        `${this.URL}/dominical/ajustes-pendientes${q}`
      )
      .pipe(map((lista) => (lista || []).map(normalizarAjusteNomina)));
  }

  getEventosProgramados(filtros?: {
    estado?: string;
    reglaId?: string;
    cedula?: string;
    transaccionNomina?: string;
    tipoRegla?: string;
    conDescuento?: "si" | "no";
    desde?: string;
    hasta?: string;
  }) {
    const params = new URLSearchParams();
    if (filtros?.estado) params.set("estado", filtros.estado);
    if (filtros?.reglaId) params.set("reglaId", filtros.reglaId);
    if (filtros?.cedula) params.set("cedula", filtros.cedula);
    if (filtros?.transaccionNomina) {
      params.set("transaccion", filtros.transaccionNomina);
    }
    if (filtros?.tipoRegla) params.set("tipoRegla", filtros.tipoRegla);
    if (filtros?.conDescuento) {
      params.set("conDescuento", filtros.conDescuento);
    }
    if (filtros?.desde) params.set("desde", filtros.desde);
    if (filtros?.hasta) params.set("hasta", filtros.hasta);
    const q = params.toString();
    return this.http
      .get<EventoPagoProgramado[]>(
        `${this.URL}/eventos-programados${q ? `?${q}` : ""}`
      )
      .pipe(map((lista) => (lista || []).map(normalizarEventoPagoProgramado)));
  }

  getDesgloseDescuentosEvento(eventoId: string) {
    return this.http.get<DesgloseDescuentosEvento>(
      `${this.URL}/eventos-programados/${eventoId}/desglose-descuentos`
    );
  }

  omitirDescuentoPrestamoEvento(
    id: string,
    payload: { omitir: boolean; usuario?: string }
  ) {
    return this.http.put(
      `${this.URL}/eventos-programados/${id}/omitir-prestamo`,
      payload
    );
  }

  ejecutarEventoProgramado(
    id: string,
    payload: {
      usuario?: string;
      sucursal?: string;
      notas?: string;
      monto?: number;
      /** Fecha contable elegida al pagar (yyyy-mm-dd). */
      fechaContable?: string;
      /** true si se cambió la fecha contable propuesta: las transacciones van a la caja de esa fecha. */
      fechaContableEnCaja?: boolean;
      rol?: string;
      esAdministrador?: boolean;
      esUsuario?: boolean;
    }
  ) {
    return this.http.put(`${this.URL}/eventos-programados/${id}/ejecutar`, payload);
  }

  autorizarEventoFueraPlazo(id: string, payload: { usuario?: string }) {
    return this.http.put(
      `${this.URL}/eventos-programados/${id}/autorizar-fuera-plazo`,
      payload
    );
  }

  autorizarPagoAdicional(id: string, payload: { usuario?: string }) {
    return this.http.put(
      `${this.URL}/eventos-programados/${id}/autorizar-pago-adicional`,
      payload
    );
  }

  /** Elimina un pago ejecutado: sus transacciones financieras y el evento. */
  eliminarPagoEjecutado(id: string, payload: { usuario: string; esAdministrador: boolean }) {
    return this.http.put<any>(`${this.URL}/eventos-programados/${id}/eliminar-pago`, payload);
  }

  /** Descuentos y cuotas de un pago de nómina con su estado de registro en caja (ANTICIPOS_NOMINAS_BALANCE). */
  descuentosEvento(id: string) {
    return this.http.get<any>(`${this.URL}/eventos-programados/${id}/descuentos`);
  }

  aplicarDescuentoEvento(
    id: string,
    payload: { clave: string; usuario: string; sucursal?: string; fechaContable?: string }
  ) {
    return this.http.post<any>(`${this.URL}/eventos-programados/${id}/descuentos/aplicar`, payload);
  }

  revertirDescuentoEvento(id: string, aplicadoId: string, payload: { usuario: string }) {
    return this.http.put<any>(
      `${this.URL}/eventos-programados/${id}/descuentos/${aplicadoId}/revertir`,
      payload
    );
  }

  anularEventoProgramado(id: string, notas?: string) {
    return this.http.put(`${this.URL}/eventos-programados/${id}/anular`, {
      notas,
    });
  }

  getPersonasCobrosPendientes() {
    return this.http.get<OpcionBeneficiarioBusqueda[]>(
      `${this.URL}/cobros-prestamo/personas`
    );
  }

  getCobrosPrestamo(filtros?: {
    q?: string;
    cedula?: string;
    nombre?: string;
    estado?: string;
  }) {
    const params = new URLSearchParams();
    if (filtros?.q) params.set("q", filtros.q);
    if (filtros?.cedula) params.set("cedula", filtros.cedula);
    if (filtros?.nombre) params.set("nombre", filtros.nombre);
    if (filtros?.estado) params.set("estado", filtros.estado);
    const q = params.toString();
    return this.http
      .get<EventoCobroPrestamo[]>(
        `${this.URL}/cobros-prestamo${q ? `?${q}` : ""}`
      )
      .pipe(map((lista) => (lista || []).map(normalizarEventoCobroPrestamo)));
  }

  ejecutarCobroPrestamo(
    id: string,
    payload: {
      usuario?: string;
      sucursal?: string;
      notas?: string;
      monto?: number;
    }
  ) {
    return this.http.put(`${this.URL}/cobros-prestamo/${id}/ejecutar`, payload);
  }

  getPersonasAbonosPrestamo(tipoBeneficiario?: "Interno" | "Externo") {
    const params: { [key: string]: string } = {};
    if (tipoBeneficiario) params.tipoBeneficiario = tipoBeneficiario;
    return this.http.get<OpcionBeneficiarioBusqueda[]>(
      `${this.URL}/abonos-prestamo/personas`,
      { params }
    );
  }

  getPrestamosParaAbono(filtros?: {
    tipoBeneficiario?: "Interno" | "Externo";
    q?: string;
    cedula?: string;
    nombre?: string;
    incluirDetalle?: boolean;
  }) {
    const params = new URLSearchParams();
    if (filtros?.tipoBeneficiario) {
      params.set("tipoBeneficiario", filtros.tipoBeneficiario);
    }
    if (filtros?.q) params.set("q", filtros.q);
    if (filtros?.cedula) params.set("cedula", filtros.cedula);
    if (filtros?.nombre) params.set("nombre", filtros.nombre);
    if (filtros?.incluirDetalle === false) {
      params.set("incluirDetalle", "false");
    }
    const q = params.toString();
    return this.http
      .get<PrestamoAbonoResumen[]>(
        `${this.URL}/abonos-prestamo${q ? `?${q}` : ""}`
      )
      .pipe(map((lista) => (lista || []).map(normalizarPrestamoAbonoResumen)));
  }

  ejecutarAbonoPrestamo(
    id: string,
    payload: {
      usuario?: string;
      sucursal?: string;
      notas?: string;
      monto?: number;
    }
  ) {
    return this.http
      .put<any>(`${this.URL}/abonos-prestamo/${id}/ejecutar`, payload)
      .pipe(
        map((res) => ({
          ...res,
          data:
            res && res.data
              ? normalizarPrestamoAbonoResumen(res.data)
              : undefined,
        }))
      );
  }

  getReglasPagoAsociables(cedula: string) {
    return this.http
      .get<ReglaPagoNomina[]>(`${this.URL}/reglas-pago-asociables/${cedula}`)
      .pipe(map((lista) => (lista || []).map(normalizarReglaPagoNomina)));
  }

  getReglasPagoAsociablesPrestamo(cedula: string) {
    return this.http
      .get<ReglaPagoNomina[]>(
        `${this.URL}/reglas-pago-asociables-prestamo/${cedula}`
      )
      .pipe(map((lista) => (lista || []).map(normalizarReglaPagoNomina)));
  }

  getEventosAnticipo(
    cedula: string,
    fechaCobro?: string,
    todos?: boolean,
    excluirReglaId?: string
  ) {
    const params: string[] = [];
    if (fechaCobro) params.push(`fechaCobro=${encodeURIComponent(fechaCobro)}`);
    if (todos) params.push("todos=1");
    // El anticipo que se edita no debe restar de su propio disponible.
    if (excluirReglaId) {
      params.push(`excluirReglaId=${encodeURIComponent(excluirReglaId)}`);
    }
    const q = params.length ? `?${params.join("&")}` : "";
    return this.http.get<FuenteDescuentoPrestamo[]>(
      `${this.URL}/eventos-anticipo/${cedula}${q}`
    );
  }

  descuentoPrevia(regla: ReglaPagoNomina) {
    return this.http
      .post<{
        tabla: FilaAmortizacion[];
        total: number;
        cuotaEvento: number;
        cuotasValores: number[];
        montoBrutoPago: number;
        cuotaNetaEjemplo: number;
        validacionDescuento?: { ok: boolean; mensaje?: string };
      }>(`${this.URL}/reglas-pago/descuento-previa`, regla)
      .pipe(
        map((res) => ({
          ...res,
          tabla: normalizarTablaAmortizacion(res.tabla),
        }))
      );
  }

  prestamoPrevia(regla: ReglaPagoNomina) {
    return this.http
      .post<{
        tabla: FilaAmortizacion[];
        total: number;
        cuotaEvento: number;
        montoPrestado: number;
        montoInteres: number;
        porcentajeInteres: number;
        saldoPendiente: number;
        validacionDescuento?: { ok: boolean; mensaje?: string };
        eventosNominaPorCrear?: number;
        mensajeEventosNomina?: string;
      }>(`${this.URL}/reglas-pago/prestamo-previa`, regla)
      .pipe(
        map((res) => ({
          ...res,
          tabla: normalizarTablaAmortizacion(res.tabla),
        }))
      );
  }

  amortizacionPrevia(regla: ReglaPagoNomina, forzarRegenerar = false) {
    return this.http
      .post<{
        tabla: FilaAmortizacion[];
        total: number;
        validacion: {
          ok: boolean;
          mensaje?: string;
          suma?: number;
          pendiente?: number;
        };
        cuotaEvento: number;
      }>(`${this.URL}/reglas-pago/amortizacion-previa`, {
        ...regla,
        forzarRegenerar,
      })
      .pipe(
        map((res) => ({
          ...res,
          tabla: normalizarTablaAmortizacion(res.tabla),
        }))
      );
  }

  getReporteEstadoEmpleado(filtros: {
    cedula?: string;
    centroCosto?: string;
    desde?: string;
    hasta?: string;
  }) {
    const params = new URLSearchParams();
    if (filtros.cedula) params.set("cedula", filtros.cedula);
    if (filtros.centroCosto) params.set("centroCosto", filtros.centroCosto);
    if (filtros.desde) params.set("desde", filtros.desde);
    if (filtros.hasta) params.set("hasta", filtros.hasta);
    const q = params.toString();
    return this.http
      .get<ReporteEstadoEmpleado>(
        `${this.URL}/reporte-estado-empleado${q ? `?${q}` : ""}`
      )
      .pipe(map((reporte) => normalizarReporteEstadoEmpleado(reporte)));
  }
}
