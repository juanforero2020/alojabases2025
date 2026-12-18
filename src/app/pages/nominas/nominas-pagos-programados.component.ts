import { Component, Input, OnInit } from "@angular/core";
import pdfMake from "pdfmake/build/pdfmake";
import { DatosConfiguracionService } from "src/app/servicios/datosConfiguracion.service";
import { NominasService } from "src/app/servicios/nominas.service";
import { ParametrizacionesService } from "src/app/servicios/parametrizaciones.service";
import Swal from "sweetalert2";
import { parametrizacionsuc } from "../parametrizacion/parametrizacion";
import {
  BeneficiarioFiltroPagos,
  DesgloseDescuentosEvento,
  EventoPagoProgramado,
  EventoPagoProgramadoFila,
  OpcionBeneficiarioBusqueda,
  TablaMaestraSalarial,
} from "./nominas";
import { mostrarErrorNominaApi } from "./nominas-alert.util";
import {
  fechaCalendarioParam,
  formatoFechaCalendarioNomina,
  hoyCalendarioNomina,
  inicioDiaCalendarioNomina,
  NOMINA_PRUEBA_PAGO_CUALQUIER_DIA,
  textoFechaPagoNomina,
} from "./nominas-fecha.util";

@Component({
  selector: "app-nominas-pagos-programados",
  templateUrl: "./nominas-pagos-programados.component.html",
  styleUrls: ["./nominas-pagos-programados.component.scss"],
})
export class NominasPagosProgramadosComponent implements OnInit {
  @Input() usuarioNombre = "";
  @Input() esAdministrador = false;
  @Input() esUsuario = false;

  eventosProgramados: EventoPagoProgramadoFila[] = [];
  nombreArchivoExport = "Pagos_Programados";
  filtroEventosEstado = "Pendiente";
  filtroTransaccion = "Todos";
  filtroTipoRegla = "Todos";
  filtroConDescuento = "Todos";
  filtroCedulaBeneficiario: string | null = null;
  filtroCedulaExterno: string | null = null;
  fechaDesde: Date | null = hoyCalendarioNomina();
  fechaHasta: Date | null = NominasPagosProgramadosComponent.fechaQuinceDiasAdelante();

  transaccionesFiltro: string[] = ["Todos"];
  estadosEventoFiltro = [
    "Pendiente",
    "Parcial",
    "Ejecutado",
    "Anulado",
    "Todos",
  ];
  tiposReglaFiltro = ["Todos", "A", "B", "D"];
  opcionesConDescuento = [
    { valor: "Todos", etiqueta: "Todos" },
    { valor: "si", etiqueta: "Con descuento" },
    { valor: "no", etiqueta: "Sin descuento" },
  ];
  beneficiariosFiltro: BeneficiarioFiltroPagos[] = [];
  beneficiariosExternosFiltro: BeneficiarioFiltroPagos[] = [];
  camposBusquedaBeneficiario = ["nombre", "cedula", "etiquetaDisplay"];
  cargandoBeneficiarios = false;
  cargandoBeneficiariosExternos = false;
  cargandoEventos = true;
  generandoComprobanteId: string | null = null;
  eliminandoPagoId: string | null = null;
  omitiendoPrestamoId: string | null = null;
  imagenLogotipo = "";
  parametrizaciones: parametrizacionsuc[] = [];
  parametrizacionSucu: parametrizacionsuc;

  constructor(
    private _nominasService: NominasService,
    private _parametrizacionService: ParametrizacionesService,
    private _configuracionService: DatosConfiguracionService
  ) {}

  ngOnInit() {
    this.cargarBeneficiariosTms();
    this.cargarBeneficiariosExternos();
    this.cargarEventosProgramados();
    this.cargarDatosPdf();
  }

  cargarDatosPdf() {
    this._parametrizacionService.getParametrizacion().subscribe((res) => {
      this.parametrizaciones = res as parametrizacionsuc[];
      if (this.parametrizaciones.length) {
        this.parametrizacionSucu = this.parametrizaciones[0];
      }
    });
    this._configuracionService.getDatosConfiguracion().subscribe((res) => {
      if (res?.[0]?.urlImage) {
        this.imagenLogotipo = res[0].urlImage;
      }
    });
  }

  cargarBeneficiariosTms() {
    this.cargandoBeneficiarios = true;
    this._nominasService.getTablasMaestrasSalariales().subscribe(
      (lista) => {
        this.beneficiariosFiltro = this.mapearBeneficiariosFiltro(lista);
        this.cargandoBeneficiarios = false;
        if (this.eventosProgramados.length) {
          this.eventosProgramados = this.eventosProgramados.map((ev) =>
            this.enriquecerEventoParaGrid(ev)
          );
        }
      },
      () => {
        this.beneficiariosFiltro = [];
        this.cargandoBeneficiarios = false;
      }
    );
  }

  mapearBeneficiariosFiltro(
    lista: TablaMaestraSalarial[]
  ): BeneficiarioFiltroPagos[] {
    return (lista || [])
      .filter((r) => r.activo !== false && r.cedula?.trim())
      .map((r) => ({
        cedula: r.cedula.trim(),
        nombre: (r.nombre || "").trim(),
        cargo: (r.cargo || "").trim(),
        etiquetaDisplay: `${(r.nombre || "").trim()} — ${r.cedula.trim()}`,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  cargarBeneficiariosExternos() {
    this.cargandoBeneficiariosExternos = true;
    this._nominasService.getBeneficiariosBusqueda("Externo").subscribe(
      (lista) => {
        this.beneficiariosExternosFiltro = this.mapearBeneficiariosExternosFiltro(
          lista
        );
        this.cargandoBeneficiariosExternos = false;
      },
      () => {
        this.beneficiariosExternosFiltro = [];
        this.cargandoBeneficiariosExternos = false;
      }
    );
  }

  mapearBeneficiariosExternosFiltro(
    lista: OpcionBeneficiarioBusqueda[]
  ): BeneficiarioFiltroPagos[] {
    return (lista || [])
      .filter((r) => (r.cedula || "").trim() && (r.nombre || "").trim())
      .map((r) => ({
        cedula: r.cedula.trim(),
        nombre: (r.nombre || "").trim(),
        etiquetaDisplay:
          (r.etiquetaDisplay || "").trim() ||
          `${(r.nombre || "").trim()} — ${r.cedula.trim()}`,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  onFiltroSelectChanged(event?: { event?: Event }) {
    if (event && event.event === undefined) return;
    this.cargarEventosProgramados();
  }

  onTransaccionChanged(event: { value?: string; event?: Event }) {
    if (event?.event === undefined) return;
    if (!event.value) {
      this.filtroTransaccion = "Todos";
    }
    this.cargarEventosProgramados();
  }

  onBeneficiarioChanged(event: { value?: string | null; event?: Event }) {
    if (event?.event === undefined) return;
    this.filtroCedulaBeneficiario = event.value || null;
    if (this.filtroCedulaBeneficiario) {
      this.filtroCedulaExterno = null;
    }
    this.cargarEventosProgramados();
  }

  onBeneficiarioExternoChanged(event: {
    value?: string | null;
    event?: Event;
  }) {
    if (event?.event === undefined) return;
    this.filtroCedulaExterno = event.value || null;
    if (this.filtroCedulaExterno) {
      this.filtroCedulaBeneficiario = null;
    }
    this.cargarEventosProgramados();
  }

  limpiarFiltros() {
    this.filtroEventosEstado = "Pendiente";
    this.filtroTransaccion = "Todos";
    this.filtroTipoRegla = "Todos";
    this.filtroConDescuento = "Todos";
    this.filtroCedulaBeneficiario = null;
    this.filtroCedulaExterno = null;
    this.aplicarRangoFechasDefault();
    this.cargarEventosProgramados();
  }

  private static fechaQuinceDiasAdelante(): Date {
    const hasta = hoyCalendarioNomina();
    hasta.setDate(hasta.getDate() + 15);
    return hasta;
  }

  private aplicarRangoFechasDefault() {
    this.fechaDesde = hoyCalendarioNomina();
    this.fechaHasta = NominasPagosProgramadosComponent.fechaQuinceDiasAdelante();
  }

  private formatoFechaApi(fecha: Date | null): string | undefined {
    return fechaCalendarioParam(fecha);
  }

  cargarEventosProgramados() {
    const estado =
      this.filtroEventosEstado === "Todos"
        ? undefined
        : this.filtroEventosEstado;
    const transaccionNomina =
      this.filtroTransaccion && this.filtroTransaccion !== "Todos"
        ? this.filtroTransaccion
        : undefined;
    const tipoRegla =
      this.filtroTipoRegla && this.filtroTipoRegla !== "Todos"
        ? this.filtroTipoRegla
        : undefined;
    const conDescuento =
      this.filtroConDescuento === "Todos"
        ? undefined
        : (this.filtroConDescuento as "si" | "no");
    const cedula =
      this.filtroCedulaBeneficiario || this.filtroCedulaExterno || undefined;
    const desde = this.formatoFechaApi(this.fechaDesde);
    const hasta = this.formatoFechaApi(this.fechaHasta);

    this.cargandoEventos = true;
    this._nominasService
      .getEventosProgramados({
        estado,
        transaccionNomina,
        tipoRegla,
        conDescuento,
        cedula,
        desde,
        hasta,
      })
      .subscribe(
        (res) => {
          this.eventosProgramados = (res || []).map((ev) =>
            this.enriquecerEventoParaGrid(ev)
          );
          this.actualizarOpcionesTransaccion(res);
          this.cargandoEventos = false;
        },
        () => {
          this.eventosProgramados = [];
          this.cargandoEventos = false;
        }
      );
  }

  private enriquecerEventoParaGrid(
    ev: EventoPagoProgramado
  ): EventoPagoProgramadoFila {
    const variable = this.esMontoVariable(ev);
    const saldoOculto =
      variable && (ev.estado === "Pendiente" || ev.estado === "Parcial");

    return {
      ...ev,
      rangoFechas: this.textoRangoFechas(ev),
      cuotaDisplay: `${ev.numeroCuota}/${ev.totalCuotas}`,
      programadoExport: variable ? null : Number(ev.monto) || 0,
      descuentoExport: Number(ev.montoDescuento) || 0,
      saldoExport: saldoOculto ? null : this.saldoPendienteEvento(ev),
      mensajePago: this.mensajeEstadoPago(ev),
    };
  }

  textoRangoFechas(ev: EventoPagoProgramado): string {
    return textoFechaPagoNomina(ev, {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
    });
  }

  onExportingPagos(e: {
    component: {
      beginUpdate: () => void;
      columnOption: (field: string, option: string, value?: boolean) => void;
    };
  }) {
    e.component.beginUpdate();
    e.component.columnOption("mensajePago", "visible", true);
  }

  onExportedPagos(e: {
    component: {
      columnOption: (field: string, option: string, value?: boolean) => void;
      endUpdate: () => void;
    };
  }) {
    e.component.columnOption("mensajePago", "visible", false);
    e.component.endUpdate();
  }

  actualizarOpcionesTransaccion(eventos: EventoPagoProgramado[]) {
    const set = new Set(
      this.transaccionesFiltro.filter((t) => t !== "Todos")
    );
    eventos.forEach((ev) => {
      if (ev.transaccionNomina?.trim()) {
        set.add(ev.transaccionNomina.trim());
      }
    });
    this.transaccionesFiltro = [
      "Todos",
      ...Array.from(set).sort((a, b) => a.localeCompare(b, "es")),
    ];
  }

  tieneDescuento(ev: EventoPagoProgramado): boolean {
    return (Number(ev.montoDescuento) || 0) > 0;
  }

  prestamoOmitido(ev: EventoPagoProgramado): boolean {
    return !!ev.omitirDescuentoPrestamo;
  }

  montoPrestamoEvento(ev: EventoPagoProgramado): number {
    return (
      Math.round(
        (Number(ev.montoDescuentoPrestamo) ||
          Number(ev.montoPrestamoOmitido) ||
          0) * 100
      ) / 100
    );
  }

  puedeGestionarPrestamo(ev: EventoPagoProgramado): boolean {
    if (!this.esAdministrador) return false;
    if (ev.estado !== "Pendiente" && ev.estado !== "Parcial") return false;
    return this.prestamoOmitido(ev) || this.montoPrestamoEvento(ev) > 0;
  }

  puedeQuitarPrestamo(ev: EventoPagoProgramado): boolean {
    return this.puedeGestionarPrestamo(ev) && !this.prestamoOmitido(ev);
  }

  puedeReactivarPrestamo(ev: EventoPagoProgramado): boolean {
    return this.puedeGestionarPrestamo(ev) && this.prestamoOmitido(ev);
  }

  verDesgloseDescuentos(ev: EventoPagoProgramado) {
    if (!ev._id || (!this.tieneDescuento(ev) && !this.prestamoOmitido(ev))) {
      return;
    }
    this._nominasService.getDesgloseDescuentosEvento(ev._id).subscribe(
      (desglose) => {
        const filas = (desglose.lineas || [])
          .map(
            (l) =>
              `<tr>
                <td class="text-left">${l.etiqueta}${
                  l.notas
                    ? `<br/><span class="text-muted small">${l.notas}</span>`
                    : ""
                }</td>
                <td class="text-right text-danger">−$${Number(l.monto).toFixed(2)}</td>
              </tr>`
          )
          .join("");
        const bruto =
          desglose.montoBruto != null
            ? Number(desglose.montoBruto)
            : Number(ev.montoBruto) || Number(ev.monto) + Number(desglose.total);
        const omitido =
          !!desglose.omitirDescuentoPrestamo || this.prestamoOmitido(ev);
        const montoPrestamo =
          Number(desglose.montoDescuentoPrestamo) ||
          Number(desglose.montoPrestamoOmitido) ||
          this.montoPrestamoEvento(ev);
        const notaOmitir = omitido
          ? `<p class="text-left small mb-2 alert alert-info py-2 px-2">
               Préstamo omitido esta semana ($${(
                 Number(desglose.montoPrestamoOmitido) || montoPrestamo
               ).toFixed(2)}).
               Se cobrará en un pago posterior.
             </p>`
          : "";
        const puedeAdmin =
          this.esAdministrador && !!desglose.puedeOmitirPrestamo;
        const botonAdmin = puedeAdmin
          ? `<p class="text-left mt-3 mb-0">
               <button type="button" id="btnOmitirPrestamoSwal"
                 class="btn btn-sm ${
                   omitido ? "btn-outline-info" : "btn-outline-warning"
                 }">
                 ${
                   omitido
                     ? "Reactivar préstamo"
                     : "Quitar préstamo de esta semana"
                 }
               </button>
             </p>`
          : "";
        Swal.fire({
          title: "Desglose de descuentos",
          html: `
            <p class="text-left mb-2 small text-muted">
              <strong>${ev.nombreBeneficiario}</strong><br/>
              ${formatoFechaCalendarioNomina(ev.fechaProgramada)}
            </p>
            ${notaOmitir}
            <table class="table table-sm table-bordered mb-2">
              <thead><tr><th>Concepto</th><th>Monto</th></tr></thead>
              <tbody>${filas || '<tr><td colspan="2">Sin detalle</td></tr>'}</tbody>
              <tfoot>
                <tr>
                  <th class="text-left">Total descuentos</th>
                  <th class="text-right text-danger">−$${Number(desglose.total).toFixed(2)}</th>
                </tr>
              </tfoot>
            </table>
            <p class="text-left mb-0 small">
              Pago bruto: <strong>$${bruto.toFixed(2)}</strong><br/>
              Descuentos: <strong class="text-danger">−$${Number(desglose.montoDescuento || desglose.total).toFixed(2)}</strong><br/>
              Neto a pagar: <strong>$${Number(desglose.montoNeto).toFixed(2)}</strong>
            </p>
            ${botonAdmin}
          `,
          width: 480,
          confirmButtonText: "Cerrar",
          onOpen: () => {
            const btn = document.getElementById("btnOmitirPrestamoSwal");
            if (!btn) return;
            btn.addEventListener("click", () => {
              Swal.close();
              this.confirmarOmitirPrestamo(ev, !omitido, montoPrestamo);
            });
          },
        });
      },
      (err) =>
        mostrarErrorNominaApi("Error", err, "No se pudo cargar el desglose")
    );
  }

  confirmarOmitirPrestamo(
    ev: EventoPagoProgramado,
    omitir: boolean,
    monto: number
  ) {
    const cuota = monto > 0 ? `$${monto.toFixed(2)}` : "la cuota de préstamo";
    const html = omitir
      ? `El pago de <strong>${ev.nombreBeneficiario}</strong> no descontará el préstamo esta semana.<br/><br/>
         ${cuota} se moverá al siguiente pago disponible: el saldo no baja y se alarga el plazo una cuota.<br/>
         Los demás descuentos (anticipos, IESS u otros) se mantienen.`
      : `Se volverá a descontar el préstamo en este pago de <strong>${ev.nombreBeneficiario}</strong>.`;

    Swal.fire({
      title: omitir
        ? "Quitar préstamo de esta semana"
        : "Reactivar préstamo",
      html,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: omitir ? "Quitar de esta semana" : "Reactivar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (!result.value || !ev._id) return;
      this.omitirPrestamo(ev._id, omitir);
    });
  }

  omitirPrestamo(id: string, omitir: boolean) {
    this.omitiendoPrestamoId = id;
    this._nominasService
      .omitirDescuentoPrestamoEvento(id, {
        omitir,
        usuario: this.usuarioNombre,
      })
      .subscribe(
        (res: any) => {
          this.omitiendoPrestamoId = null;
          const movidos: Array<{ fechaDestino?: string }> =
            (res && res.data && res.data.prestamosMovidosOmision) || [];
          const fechas = movidos
            .map((m) => formatoFechaCalendarioNomina(m.fechaDestino))
            .filter(Boolean);
          Swal.fire(
            omitir ? "Préstamo omitido" : "Préstamo reactivado",
            omitir
              ? fechas.length
                ? `Este pago se ejecutará sin descontar el préstamo. La cuota se movió al pago del ${fechas.join(", ")}.`
                : "Este pago se ejecutará sin descontar el préstamo. La cuota se cobrará en los pagos siguientes."
              : "El descuento de préstamo volvió a este pago.",
            "success"
          );
          this.cargarEventosProgramados();
        },
        (err) => {
          this.omitiendoPrestamoId = null;
          mostrarErrorNominaApi(
            "Error",
            err,
            "No se pudo actualizar el préstamo"
          );
        }
      );
  }

  esPagoDominical(ev: EventoPagoProgramado): boolean {
    const t = (ev.transaccionNomina || "").trim().toLowerCase();
    if (t === "dominical" || t.includes("pago dominical")) return true;
    const regla = ev.reglaPagoId;
    if (regla && typeof regla === "object" && regla.frecuencia === "Dominical") {
      return true;
    }
    return false;
  }

  esMontoVariable(ev: EventoPagoProgramado): boolean {
    if (ev.modalidadMonto === "Variable") return true;
    const regla = ev.reglaPagoId;
    if (regla && typeof regla === "object") {
      if (regla.frecuencia === "Dominical" || regla.montoVariable) return true;
    }
    return (
      ev.tipoRegla === "A" &&
      (Number(ev.monto) || 0) <= 0 &&
      (ev.transaccionNomina || "").toLowerCase().includes("dominical")
    );
  }

  etiquetaTipo(ev: EventoPagoProgramado): string {
    return ev.tipoRegla || "B";
  }

  saldoPendienteEvento(ev: EventoPagoProgramado): number {
    return Math.max(
      0,
      Math.round(
        ((Number(ev.monto) || 0) - (Number(ev.montoPagado) || 0)) * 100
      ) / 100
    );
  }

  ejecutarEventoProgramado(ev: EventoPagoProgramado) {
    const variable = this.esMontoVariable(ev);
    const saldo = this.saldoPendienteEvento(ev);
    const ventana = textoFechaPagoNomina(ev);
    const bruto = Number(ev.montoBruto || ev.monto) || 0;
    const desc = Number(ev.montoDescuento || 0) || 0;
    const pagado = Number(ev.montoPagado || 0) || 0;
    const conDescuento = this.tieneDescuento(ev);
    const egresoFinanzas = conDescuento
      ? Math.round((bruto - pagado) * 100) / 100
      : saldo;
    const lineaDesc = conDescuento
      ? `Bruto: $${bruto.toFixed(2)} − Desc.: $${desc.toFixed(2)}<br/>
          Neto al empleado: $${Number(ev.monto).toFixed(2)}<br/>`
      : "";

    if (variable) {
      Swal.fire({
        title: "Registrar pago",
        html: `<strong>${ev.nombreBeneficiario}</strong><br/>
          Tipo ${this.etiquetaTipo(ev)} · ${ev.transaccionNomina}<br/>
          Cuota ${ev.numeroCuota}/${ev.totalCuotas}<br/>
          Fecha de pago: ${ventana}<br/>
          <span class="text-muted">El monto se calculará al confirmar (p. ej. pago dominical).</span>
          ${this.htmlCampoFechaContable(ev)}`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Registrar pago",
        cancelButtonText: "Cancelar",
        preConfirm: () => this.leerFechaContableDialogo(),
      }).then((result) => {
        if (!result.value || !ev._id) return;
        this.registrarPago(ev._id, undefined, result.value as string);
      });
      return;
    }

    const netoCero = this.pagoCubiertoPorDescuento(ev);
    Swal.fire({
      title: "Registrar pago",
      html: `<strong>${ev.nombreBeneficiario}</strong><br/>
        Tipo ${this.etiquetaTipo(ev)} · ${ev.transaccionNomina}<br/>
        Cuota ${ev.numeroCuota}/${ev.totalCuotas}<br/>
        Fecha de pago: ${ventana}<br/>
        ${lineaDesc}
        Programado (neto): $${Number(ev.monto).toFixed(2)} · Pagado: $${pagado.toFixed(2)}<br/>
        <strong>Egreso en finanzas: $${egresoFinanzas.toFixed(2)}</strong>${
          conDescuento
            ? `<br/><span class="text-muted">Los descuentos se registran aparte como ingresos.</span>`
            : ""
        }${
          netoCero
            ? `<br/><span class="text-info">El neto es $0: igual se registra el proceso (descuentos y cierre del pago).</span>`
            : ""
        }
        ${this.esAdministrador ? this.htmlCampoFechaContable(ev) : ""}`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Registrar pago",
      cancelButtonText: "Cancelar",
      // Solo el administrador elige la fecha contable; los demás usan la de por defecto.
      preConfirm: () => (this.esAdministrador ? this.leerFechaContableDialogo() : true),
    }).then((result) => {
      if (!result.value || !ev._id) return;
      // Sin fecha contable (no administrador): el servidor usa la de la regla o la fecha del pago.
      const fechaContable = this.esAdministrador ? (result.value as string) : undefined;
      // Si cambió la fecha propuesta, el pago va a la caja menor de esa fecha.
      const fechaCambiada = !!fechaContable && fechaContable !== this.fechaContablePropuesta(ev);
      this.registrarPago(ev._id, saldo, fechaContable, fechaCambiada);
    });
  }

  autorizarPagoFueraPlazo(ev: EventoPagoProgramado) {
    const ventana = textoFechaPagoNomina(ev);

    Swal.fire({
      title: "Autorizar pago fuera de plazo",
      html: `¿Habilitar el pago para <strong>${ev.nombreBeneficiario}</strong>?<br/>
        Ventana vencida: ${ventana}<br/>
        <span class="text-muted">Los usuarios podrán registrar el pago; no se ejecutará automáticamente.</span>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Autorizar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (!result.value || !ev._id) return;
      this._nominasService
        .autorizarEventoFueraPlazo(ev._id, { usuario: this.usuarioNombre })
        .subscribe(
          () => {
            Swal.fire(
              "Autorizado",
              "El pago quedó habilitado para que los usuarios lo registren.",
              "success"
            );
            this.cargarEventosProgramados();
          },
          (err) =>
            mostrarErrorNominaApi("Error", err, "No se pudo autorizar")
        );
    });
  }

  autorizarPagoAdicional(ev: EventoPagoProgramado) {
    Swal.fire({
      title: "Autorizar pago adicional",
      html: `¿Habilitar el pago de <strong>${ev.nombreBeneficiario}</strong> para el rol Usuario?<br/>
        <span class="text-muted">El usuario ya puede pagar a un trabajador de este cargo. Esta autorización permite pagar al adicional.</span>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Autorizar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (!result.value || !ev._id) return;
      this._nominasService
        .autorizarPagoAdicional(ev._id, { usuario: this.usuarioNombre })
        .subscribe(
          () => {
            Swal.fire(
              "Autorizado",
              "El usuario podrá registrar el pago de este trabajador el domingo correspondiente.",
              "success"
            );
            this.cargarEventosProgramados();
          },
          (err) =>
            mostrarErrorNominaApi("Error", err, "No se pudo autorizar")
        );
    });
  }

  /**
   * Fecha contable propuesta para el pago (yyyy-mm-dd): la de la regla si se cambió
   * a mano; si no, la de siempre (desembolso: su fecha; dominical: el domingo; resto: hoy).
   */
  fechaContablePropuesta(ev: EventoPagoProgramado): string {
    const regla = ev.reglaPagoId && typeof ev.reglaPagoId === "object" ? ev.reglaPagoId : null;
    let fecha: Date | string | undefined;
    if (regla?.fechaContableManual && regla.fechaContable) {
      fecha = regla.fechaContable;
    } else if (ev.tipoRegla === "D") {
      fecha = regla?.fechaDesembolso || ev.fechaProgramada;
    } else if (this.esPagoDominical(ev)) {
      fecha = ev.fechaProgramada;
    }
    const d = fecha ? new Date(fecha) : new Date();
    const base = isNaN(d.getTime()) ? new Date() : d;
    const p = (n: number) => String(n).padStart(2, "0");
    return `${base.getFullYear()}-${p(base.getMonth() + 1)}-${p(base.getDate())}`;
  }

  private htmlCampoFechaContable(ev: EventoPagoProgramado): string {
    const regla = ev.reglaPagoId && typeof ev.reglaPagoId === "object" ? ev.reglaPagoId : null;
    const origen = regla?.fechaContableManual
      ? "definida en la regla"
      : "por defecto, la fecha del pago";
    return `<div class="mt-3 text-left">
        <label for="swal-fecha-contable" class="mb-1"><strong>Fecha contable</strong>
          <small class="text-muted">(${origen})</small></label>
        <input type="date" id="swal-fecha-contable" class="form-control"
          value="${this.fechaContablePropuesta(ev)}">
        <small class="text-muted">Se registra en las transacciones financieras y en el comprobante de pago.${
          ev.tipoRegla === "A" && !this.esPagoDominical(ev)
            ? " Si la cambia, las transacciones de este pago se registran en la caja menor de esa fecha."
            : ""
        }</small>
      </div>`;
  }

  private leerFechaContableDialogo(): string | false {
    const input = document.getElementById("swal-fecha-contable") as HTMLInputElement | null;
    const valor = (input?.value || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
      Swal.showValidationMessage("Indique la fecha contable");
      return false;
    }
    return valor;
  }

  private registrarPago(eventoId: string, monto?: number, fechaContable?: string, fechaContableEnCaja = false) {
    this.mostrarCargando(
      "Registrando pago...",
      "Registrando el pago en finanzas y generando el comprobante. Por favor espere."
    );
    this._nominasService
      .ejecutarEventoProgramado(eventoId, {
        usuario: this.usuarioNombre,
        monto,
        fechaContable,
        fechaContableEnCaja,
        rol: this.esUsuario ? "Usuario" : this.esAdministrador ? "Administrador" : "",
        esAdministrador: this.esAdministrador,
        esUsuario: this.esUsuario,
      })
      .subscribe(
        (res: any) => {
          const parcial = res?.data?.saldoPendiente > 0;
          const puedeExtender = !!res?.data?.puedeExtender;
          const reglaPagoId = res?.data?.reglaPagoId;
          const cuotasExtension = Number(res?.data?.cuotasExtension) || 14;
          const descuentos = res?.data?.transaccionesDescuento || [];
          const nDesc = descuentos.length;
          const totalDesc = descuentos.reduce(
            (s, t) => s + (Number(t.valor) || 0),
            0
          );
          const subcuentasDesc = [
            ...new Set(
              descuentos.map((t) => t.subCuenta).filter(Boolean)
            ),
          ];
          const valorEgreso = Number(res?.data?.transaccion?.valor) || 0;
          const detalleEgreso = valorEgreso
            ? ` Egreso${nDesc ? " (bruto)" : ""}: $${valorEgreso.toFixed(2)}.`
            : "";
          const detalleDesc = nDesc
            ? ` Se registraron ${nDesc} transacción(es) de descuento por $${totalDesc.toFixed(
                2
              )} (${subcuentasDesc.join(", ") || "Ingresos"}).`
            : "";
          const comprobante = res?.data?.comprobantePago;
          const detalleComprobante = comprobante?.numero
            ? ` Comprobante de pago ${comprobante.numero} generado.`
            : comprobante?.error
            ? ` Atención: no se pudo generar el comprobante de pago (${comprobante.error}).`
            : "";

          Swal.fire(
            parcial ? "Pago parcial registrado" : "Pago completo registrado",
            (parcial
              ? `Saldo pendiente: $${res.data.saldoPendiente}.`
              : `Pago registrado en finanzas.${detalleEgreso}${detalleDesc}`) +
              detalleComprobante,
            comprobante?.error ? "warning" : "success"
          ).then(() => {
            if (!parcial && puedeExtender && reglaPagoId) {
              this.confirmarExtensionPagos(reglaPagoId, cuotasExtension);
            } else {
              this.cargarEventosProgramados();
            }
          });
        },
        (err) => {
          Swal.close();
          mostrarErrorNominaApi("Error", err, "No se pudo ejecutar");
        }
      );
  }

  private confirmarExtensionPagos(
    reglaPagoId: string,
    cantidadCuotas: number
  ) {
    Swal.fire({
      title: "Extender pagos programados",
      html: `Ha completado la última cuota de <strong>Asignación nómina</strong>.<br/><br/>
        ¿Desea generar <strong>${cantidadCuotas} pagos programados</strong> adicionales
        con la misma frecuencia y monto?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: `Sí, generar ${cantidadCuotas} más`,
      cancelButtonText: "No, por ahora",
    }).then((result) => {
      if (!result.value) {
        this.cargarEventosProgramados();
        return;
      }
      this._nominasService
        .extenderEventosReglaPago(reglaPagoId, { cantidadCuotas })
        .subscribe(
          (res) => {
            const n = res?.data?.eventosGenerados || cantidadCuotas;
            const desde = res?.data?.cuotaDesde;
            const hasta = res?.data?.cuotaHasta;
            Swal.fire(
              "Pagos extendidos",
              `Se generaron ${n} pagos programados (cuotas ${desde}–${hasta}).`,
              "success"
            );
            this.cargarEventosProgramados();
          },
          (err) => {
            mostrarErrorNominaApi(
              "Error",
              err,
              "No se pudieron generar los pagos adicionales"
            );
            this.cargarEventosProgramados();
          }
        );
    });
  }

  pagoCubiertoPorDescuento(ev: EventoPagoProgramado): boolean {
    return (
      !this.esMontoVariable(ev) &&
      this.saldoPendienteEvento(ev) <= 0 &&
      this.tieneDescuento(ev)
    );
  }

  puedeEjecutarEvento(ev: EventoPagoProgramado): boolean {
    if (this.esPagoDominical(ev)) return false;
    if (ev.estado !== "Pendiente" && ev.estado !== "Parcial") return false;
    if (
      !this.esMontoVariable(ev) &&
      this.saldoPendienteEvento(ev) <= 0 &&
      !this.pagoCubiertoPorDescuento(ev)
    ) {
      return false;
    }
    if (this.estaAntesDeVentana(ev)) return false;
    if (this.estaDespuesDeVentana(ev) && !this.estaAutorizadoFueraPlazo(ev)) {
      return false;
    }
    if (this.esUsuario && !this.esAdministrador) {
      if (!this.esDomingoHoy()) return false;
      if (!this.puedePagarTrabajadorUsuario(ev)) return false;
    }
    return true;
  }

  puedeAutorizarFueraPlazo(ev: EventoPagoProgramado): boolean {
    if (!this.esAdministrador) return false;
    if (ev.estado !== "Pendiente" && ev.estado !== "Parcial") return false;
    if (!this.estaDespuesDeVentana(ev)) return false;
    return !this.estaAutorizadoFueraPlazo(ev);
  }

  puedeAutorizarAdicional(ev: EventoPagoProgramado): boolean {
    if (!this.esAdministrador) return false;
    if (this.esPagoDominical(ev)) return false;
    if (ev.estado !== "Pendiente" && ev.estado !== "Parcial") return false;
    if (ev.pagoAdicionalAutorizado) return false;
    return this.esTrabajadorAdicionalUsuario(ev);
  }

  puedeAnularEvento(ev: EventoPagoProgramado): boolean {
    if (!this.esAdministrador) return false;
    return ev.estado === "Pendiente" || ev.estado === "Parcial";
  }

  anularEventoProgramado(ev: EventoPagoProgramado) {
    const ventana = textoFechaPagoNomina(ev);

    Swal.fire({
      title: "Anular pago programado",
      html: `¿Anular el pago de <strong>${ev.nombreBeneficiario}</strong>?<br/>
        Tipo ${this.etiquetaTipo(ev)} · ${ev.transaccionNomina}<br/>
        Cuota ${ev.numeroCuota}/${ev.totalCuotas} · Fecha de pago: ${ventana}<br/>
        <span class="text-muted">El evento quedará anulado y no podrá ejecutarse.</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Anular",
      cancelButtonText: "Cerrar",
      confirmButtonColor: "#dc3545",
    }).then((result) => {
      if (!result.value || !ev._id) return;
      this._nominasService.anularEventoProgramado(ev._id).subscribe(
        () => {
          Swal.fire(
            "Anulado",
            "El pago programado quedó anulado.",
            "success"
          );
          this.cargarEventosProgramados();
        },
        (err) =>
          mostrarErrorNominaApi("Error", err, "No se pudo anular el pago")
      );
    });
  }

  /**
   * Descuentos en tiempo real (ANTICIPOS_NOMINAS_BALANCE): en pagos de nómina (tipo A)
   * pendientes, cada descuento o cuota de préstamo se registra en caja como
   * Ingreso + Egreso espejo antes del pago. Los dominicales se registran al liquidar.
   */
  puedeGestionarDescuentos(ev: EventoPagoProgramado): boolean {
    if (ev.tipoRegla !== "A" || this.esPagoDominical(ev)) return false;
    if (ev.estado !== "Pendiente" && ev.estado !== "Parcial") return false;
    const aplicados = (ev.descuentosAplicados || []).length;
    if (!this.tieneDescuento(ev) && !aplicados) return false;
    return this.esAdministrador || this.puedeEjecutarEvento(ev);
  }

  private escaparHtml(texto: any): string {
    return String(texto == null ? "" : texto)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  gestionarDescuentosEvento(ev: EventoPagoProgramado) {
    if (!ev._id) return;
    this._nominasService.descuentosEvento(ev._id).subscribe(
      (res: any) => this.mostrarDialogoDescuentos(ev, res || {}),
      (err) => mostrarErrorNominaApi("Error", err, "No se pudieron cargar los descuentos")
    );
  }

  private mostrarDialogoDescuentos(ev: EventoPagoProgramado, info: any) {
    const m = (n: any) => `$${(Number(n) || 0).toFixed(2)}`;
    const lineas: any[] = info.lineas || [];
    const filas = lineas
      .map((l, i) => {
        const registrados = (l.aplicados || [])
          .map(
            (a: any) => `<div class="small text-success">
                ✔ ${this.escaparHtml(a.documento)} · ${m(a.monto)}${a.alPagar ? " (al pagar)" : ""}
                ${
                  !a.alPagar
                    ? `<button type="button" class="btn btn-link btn-sm text-danger p-0 ml-1"
                        data-accion="revertir" data-aplicado="${this.escaparHtml(a._id)}"
                        data-documento="${this.escaparHtml(a.documento)}">Revertir</button>`
                    : ""
                }
              </div>`
          )
          .join("");
        let estado = "";
        if (l.tipo === "Anticipo") {
          estado = `<span class="small text-muted">Anticipo: ya salió de caja al entregarse; se descuenta al pagar.</span>`;
        } else if (l.soloAlPagar && l.pendiente > 0.009) {
          estado = `<span class="small text-muted">Se registra en caja al pagar la nómina.</span>`;
        } else if (l.pendiente > 0.009) {
          estado = `<span class="small text-warning">Pendiente de registrar: ${m(l.pendiente)}</span>`;
        }
        const boton = l.puedeAplicar
          ? `<button type="button" class="btn btn-sm btn-primary" data-accion="aplicar" data-indice="${i}">
               ${l.tipo === "Prestamo" ? "Cobrar" : "Aplicar"}
             </button>`
          : "";
        return `<tr>
            <td class="text-left">${this.escaparHtml(l.etiqueta)}<br/>
              <span class="badge badge-light">${this.escaparHtml(l.tipo)}</span></td>
            <td class="text-right">${m(l.monto)}</td>
            <td class="text-left">${registrados}${estado}</td>
            <td>${boton}</td>
          </tr>`;
      })
      .join("");

    Swal.fire({
      title: "Descuentos del pago",
      width: 760,
      html: `<div class="text-left mb-2">
          <strong>${this.escaparHtml(ev.nombreBeneficiario)}</strong> ·
          Cuota ${ev.numeroCuota}/${ev.totalCuotas}<br/>
          Bruto: ${m(info.montoBruto)} · Neto a pagar: <strong>${m(info.netoAPagar)}</strong>
        </div>
        ${
          lineas.length
            ? `<table class="table table-sm table-bordered mb-2">
                <thead><tr><th>Concepto</th><th>Monto</th><th>Registro en caja</th><th></th></tr></thead>
                <tbody>${filas}</tbody>
              </table>`
            : `<p class="text-muted">Este pago no tiene descuentos.</p>`
        }
        <small class="text-muted d-block text-left">
          Aquí se registra solo el Ingreso del descuento o la cuota. Al pagar la nómina se crea su Egreso espejo en
          ANTICIPOS_NOMINAS_BALANCE con la fecha contable del pago, y sale solo el neto; lo no registrado aquí se registra al pagar.
        </small>`,
      showConfirmButton: false,
      showCloseButton: true,
      onOpen: (popup: HTMLElement) => {
        popup.querySelectorAll("[data-accion]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const el = btn as HTMLElement;
            Swal.close();
            if (el.dataset.accion === "aplicar") {
              this.confirmarAplicarDescuento(ev, lineas[Number(el.dataset.indice)]);
            } else {
              this.confirmarRevertirDescuento(ev, el.dataset.aplicado || "", el.dataset.documento || "");
            }
          });
        });
      },
    });
  }

  private confirmarAplicarDescuento(ev: EventoPagoProgramado, linea: any) {
    if (!linea || !ev._id) return;
    const esCuota = linea.tipo === "Prestamo";
    Swal.fire({
      title: esCuota ? "Cobrar cuota de préstamo" : "Aplicar descuento",
      html: `${this.escaparHtml(linea.etiqueta)} · <strong>$${(Number(linea.pendiente) || 0).toFixed(2)}</strong><br/>
        <small class="text-muted">Se registrará el Ingreso (ANT-XXXX) con esta fecha${
          esCuota ? " y se abonará al préstamo" : ""
        }. Su Egreso espejo en ANTICIPOS_NOMINAS_BALANCE se crea al pagar la nómina, con la fecha contable del pago.</small>
        ${this.htmlCampoFechaContable(ev)}`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: esCuota ? "Cobrar" : "Aplicar",
      cancelButtonText: "Volver",
      preConfirm: () => this.leerFechaContableDialogo(),
    }).then((result) => {
      if (!result.value) {
        this.gestionarDescuentosEvento(ev);
        return;
      }
      this.mostrarCargando(
        esCuota ? "Cobrando cuota..." : "Aplicando descuento...",
        "Registrando el Ingreso en caja. Por favor espere."
      );
      this._nominasService
        .aplicarDescuentoEvento(ev._id as string, {
          clave: linea.clave,
          usuario: this.usuarioNombre,
          fechaContable: result.value as string,
        })
        .subscribe(
          (res: any) => {
            const d = res?.data || {};
            Swal.fire(
              "Registrado en caja",
              `${this.escaparHtml(d.documento)} por $${(Number(d.monto) || 0).toFixed(2)}.`,
              "success"
            ).then(() => this.gestionarDescuentosEvento(ev));
            this.cargarEventosProgramados();
          },
          (err) => {
            Swal.close();
            mostrarErrorNominaApi("Error", err, "No se pudo registrar el descuento");
          }
        );
    });
  }

  /** Ventana de espera (no se puede cerrar) mientras el servidor procesa la acción. */
  private mostrarCargando(titulo: string, texto: string) {
    Swal.fire({
      title: titulo,
      html: texto,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      onBeforeOpen: () => Swal.showLoading(),
    });
  }

  private confirmarRevertirDescuento(ev: EventoPagoProgramado, aplicadoId: string, documento: string) {
    if (!aplicadoId || !ev._id) return;
    Swal.fire({
      title: "Revertir registro",
      html: `¿Revertir <strong>${this.escaparHtml(documento)}</strong>?<br/>
        <small class="text-muted">Se elimina su Ingreso; si es una cuota, el saldo vuelve al préstamo.</small>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Revertir",
      cancelButtonText: "Volver",
      confirmButtonColor: "#dc3545",
    }).then((result) => {
      if (!result.value) {
        this.gestionarDescuentosEvento(ev);
        return;
      }
      this.mostrarCargando("Revirtiendo...", "Eliminando el registro. Por favor espere.");
      this._nominasService
        .revertirDescuentoEvento(ev._id as string, aplicadoId, { usuario: this.usuarioNombre })
        .subscribe(
          () => {
            this.cargarEventosProgramados();
            this.gestionarDescuentosEvento(ev);
          },
          (err) => {
            Swal.close();
            mostrarErrorNominaApi("Error", err, "No se pudo revertir");
          }
        );
    });
  }

  /** Eliminar un pago ya ejecutado (solo administrador; no dominicales). */
  puedeEliminarPagoEjecutado(ev: EventoPagoProgramado): boolean {
    if (!this.esAdministrador || ev.estado !== "Ejecutado") return false;
    return !this.esPagoDominical(ev);
  }

  eliminarPagoEjecutado(ev: EventoPagoProgramado) {
    const comprobantes = (ev.pagosParciales || [])
      .map((p) => p.comprobantePagoNumero)
      .filter(Boolean);
    const pagado = Number(ev.montoPagado || ev.monto) || 0;
    const esDesembolso = ev.tipoRegla === "D";
    const textoComprobante = comprobantes.length
      ? `El comprobante <b>${comprobantes.join(", ")}</b> quedará anulado.`
      : "";
    const detalle = esDesembolso
      ? `Se eliminará la <b>transacción financiera del desembolso</b>. ${textoComprobante}
        El desembolso volverá a <b>Pendiente</b> para poder pagarse de nuevo;
        el préstamo/anticipo <b>${ev.codigoPrestamo || ""}</b> no cambia (monto, saldo y cuotas).
        Solo se permite si los valores cuadran y el préstamo no tiene abonos ni descuentos.`
      : `Se eliminarán sus <b>transacciones financieras</b> y el <b>evento de pago</b> por completo.
        ${textoComprobante}
        Si tuvo descuentos de préstamos, el saldo se devolverá al préstamo.`;
    Swal.fire({
      title: esDesembolso ? "Eliminar pago del desembolso" : "Eliminar pago ejecutado",
      html: `¿Eliminar el pago de <strong>${ev.nombreBeneficiario}</strong>?<br/>
        Tipo ${this.etiquetaTipo(ev)} · ${ev.transaccionNomina}<br/>
        Cuota ${ev.numeroCuota}/${ev.totalCuotas} · Pagado: $${pagado.toFixed(2)}<br/><br/>
        <span class="text-danger">${detalle} Esta acción no se puede deshacer.</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc3545",
      focusCancel: true,
    }).then((result) => {
      if (!result.value || !ev._id) return;
      this.eliminandoPagoId = ev._id;
      this._nominasService
        .eliminarPagoEjecutado(ev._id, {
          usuario: this.usuarioNombre,
          esAdministrador: this.esAdministrador,
        })
        .subscribe(
          (res) => {
            this.eliminandoPagoId = null;
            const d = res?.data || {};
            const nTx = (d.transaccionesEliminadas || []).length;
            const anulados = (d.comprobantesAnulados || []).join(", ");
            const prestamos = (d.prestamosRevertidos || [])
              .map((p) => `${p.codigo}: +$${Number(p.monto).toFixed(2)} (saldo $${Number(p.saldo).toFixed(2)})`)
              .join("<br/>");
            Swal.fire({
              title: "Pago eliminado",
              html: `Se eliminaron ${nTx} transacción(es) financiera(s)${
                d.eventoReabierto ? "; el desembolso quedó Pendiente para pagarse de nuevo" : " y el evento de pago"
              }.
                ${anulados ? `<br/>Comprobante anulado: ${anulados}.` : ""}
                ${prestamos ? `<br/><br/>Saldo devuelto a préstamos:<br/>${prestamos}` : ""}`,
              icon: "success",
            });
            this.cargarEventosProgramados();
          },
          (err) => {
            this.eliminandoPagoId = null;
            mostrarErrorNominaApi("Error", err, "No se pudo eliminar el pago");
          }
        );
    });
  }

  mensajeEstadoPago(ev: EventoPagoProgramado): string | null {
    if (ev.estado !== "Pendiente" && ev.estado !== "Parcial") return null;
    if (this.esPagoDominical(ev)) {
      return "Liquidar en Liquidación Dominical";
    }
    if (this.puedeEjecutarEvento(ev) || this.puedeAutorizarFueraPlazo(ev) || this.puedeAutorizarAdicional(ev)) {
      return null;
    }
    if (this.estaAntesDeVentana(ev)) return "Fuera de fecha";
    if (this.estaDespuesDeVentana(ev) && !this.estaAutorizadoFueraPlazo(ev)) {
      return "En espera de autorización";
    }
    if (
      this.esUsuario &&
      !this.esAdministrador &&
      !this.esDomingoHoy()
    ) {
      return "Solo se habilita el domingo de hoy";
    }
    if (
      this.esUsuario &&
      !this.esAdministrador &&
      this.esTrabajadorAdicionalUsuario(ev) &&
      !ev.pagoAdicionalAutorizado
    ) {
      return "En espera de autorización";
    }
    return null;
  }

  estaAutorizadoFueraPlazo(ev: EventoPagoProgramado): boolean {
    return !!ev.pagoFueraPlazoAutorizado;
  }

  esDomingoHoy(): boolean {
    if (NOMINA_PRUEBA_PAGO_CUALQUIER_DIA) return true;
    return this.hoyInicio().getDay() === 0;
  }

  grupoCargoUsuario(cargo: string): "VENDEDOR" | "BODEGUERO" | "OTRO" {
    const c = (cargo || "")
      .toString()
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (c.includes("bodeguero")) return "BODEGUERO";
    if (
      c.includes("vendedor") ||
      c.includes("distribuidor") ||
      c.includes("usuario")
    ) {
      return "VENDEDOR";
    }
    return "OTRO";
  }

  cargoBeneficiario(cedula: string): string {
    const clave = (cedula || "").trim();
    const found = this.beneficiariosFiltro.find(
      (b) => (b.cedula || "").trim() === clave
    );
    return found?.cargo || "";
  }

  cedulaCupoUsuario(grupo: "VENDEDOR" | "BODEGUERO"): string | null {
    const items = this.beneficiariosFiltro
      .filter((b) => this.grupoCargoUsuario(b.cargo || "") === grupo)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return items[0]?.cedula || null;
  }

  puedePagarTrabajadorUsuario(ev: EventoPagoProgramado): boolean {
    if (ev.pagoAdicionalAutorizado) return true;
    const grupo = this.grupoCargoUsuario(
      this.cargoBeneficiario(ev.cedulaBeneficiario || "")
    );
    if (grupo !== "VENDEDOR" && grupo !== "BODEGUERO") return true;
    return this.cedulaCupoUsuario(grupo) === (ev.cedulaBeneficiario || "").trim();
  }

  esTrabajadorAdicionalUsuario(ev: EventoPagoProgramado): boolean {
    const grupo = this.grupoCargoUsuario(
      this.cargoBeneficiario(ev.cedulaBeneficiario || "")
    );
    if (grupo !== "VENDEDOR" && grupo !== "BODEGUERO") return false;
    return this.cedulaCupoUsuario(grupo) !== (ev.cedulaBeneficiario || "").trim();
  }

  private inicioDia(fecha: Date | string): Date {
    return inicioDiaCalendarioNomina(fecha);
  }

  private hoyInicio(): Date {
    return hoyCalendarioNomina();
  }

  estaAntesDeVentana(ev: EventoPagoProgramado): boolean {
    const hoy = this.hoyInicio();
    if (ev.fechaMin) {
      return hoy < this.inicioDia(ev.fechaMin);
    }
    if (ev.fechaProgramada) {
      return hoy < this.inicioDia(ev.fechaProgramada);
    }
    return false;
  }

  puedeDescargarComprobantePago(ev: EventoPagoProgramado): boolean {
    if (!ev?._id) return false;
    if (ev.estado === "Ejecutado") return true;
    return this.puedeEjecutarEvento(ev);
  }

  tituloComprobantePago(ev: EventoPagoProgramado): string {
    if (this.puedeDescargarComprobantePago(ev)) {
      return "Descargar comprobante de pago (PDF)";
    }
    const estadoPago = this.mensajeEstadoPago(ev);
    if (estadoPago === "Fuera de fecha") {
      return "Comprobante no disponible: el pago está fuera de fecha";
    }
    if (estadoPago === "En espera de autorización") {
      return "Comprobante no disponible: en espera de autorización";
    }
    return "Comprobante no disponible";
  }

  estaDespuesDeVentana(ev: EventoPagoProgramado): boolean {
    const hoy = this.hoyInicio();
    if (ev.fechaMax) {
      return hoy > this.inicioDia(ev.fechaMax);
    }
    if (!ev.fechaMin && ev.fechaProgramada) {
      return hoy > this.inicioDia(ev.fechaProgramada);
    }
    return false;
  }

  descargarComprobantePago(ev: EventoPagoProgramado) {
    if (!this.puedeDescargarComprobantePago(ev)) return;
    this.generandoComprobanteId = ev._id;
    this._nominasService.getDesgloseDescuentosEvento(ev._id).subscribe(
      (desglose) => {
        try {
          this.generarPdfComprobante(ev, desglose);
        } catch {
          mostrarErrorNominaApi(
            "Error",
            null,
            "No se pudo generar el comprobante PDF"
          );
        } finally {
          this.generandoComprobanteId = null;
        }
      },
      (err) => {
        this.generandoComprobanteId = null;
        mostrarErrorNominaApi(
          "Error",
          err,
          "No se pudo cargar el detalle del pago"
        );
      }
    );
  }

  private generarPdfComprobante(
    ev: EventoPagoProgramado,
    desglose: DesgloseDescuentosEvento
  ) {
    if (!this.parametrizacionSucu && this.parametrizaciones.length) {
      this.parametrizacionSucu = this.parametrizaciones[0];
    }
    const documentDefinition = this.getDocumentDefinitionComprobante(ev, desglose);
    const cedula = (ev.cedulaBeneficiario || "sin-cedula").replace(/\s/g, "");
    const fecha = inicioDiaCalendarioNomina(ev.fechaProgramada);
    const fechaStr = `${fecha.getFullYear()}${String(fecha.getMonth() + 1).padStart(2, "0")}${String(fecha.getDate()).padStart(2, "0")}`;
    const nombreArchivo = `Comprobante_Pago_Nomina_${cedula}_${fechaStr}`;

    pdfMake.createPdf(documentDefinition).download(nombreArchivo, () => {
      Swal.fire({
        title: "Comprobante generado",
        text: "El PDF se descargó correctamente",
        icon: "success",
        confirmButtonText: "Ok",
      });
    });
  }

  private formatoMonedaPdf(valor: number): string {
    return `$${Number(valor || 0).toFixed(2)}`;
  }

  private formatoFechaPdf(fecha: Date | string | undefined): string {
    return formatoFechaCalendarioNomina(fecha);
  }

  private ventanaPagoTexto(ev: EventoPagoProgramado): string {
    return textoFechaPagoNomina(ev);
  }

  private filasDescuentosPdf(desglose: DesgloseDescuentosEvento) {
    const lineas = desglose.lineas || [];
    if (lineas.length) {
      return lineas.map((l) => [
        {
          text: l.notas
            ? `Descuento: ${l.etiqueta}\n${l.notas}`
            : `Descuento: ${l.etiqueta}`,
          style: "detalleConcepto",
        },
        {
          text: `−${this.formatoMonedaPdf(l.monto)}`,
          style: "detalleMontoDescuento",
          alignment: "right",
        },
      ]);
    }
    const totalDesc = Number(desglose.montoDescuento || desglose.total) || 0;
    if (totalDesc > 0) {
      return [
        [
          { text: "Descuentos aplicados", style: "detalleConcepto" },
          {
            text: `−${this.formatoMonedaPdf(totalDesc)}`,
            style: "detalleMontoDescuento",
            alignment: "right",
          },
        ],
      ];
    }
    return [];
  }

  private getDocumentDefinitionComprobante(
    ev: EventoPagoProgramado,
    desglose: DesgloseDescuentosEvento
  ) {
    const sucu = this.parametrizacionSucu;
    const variable = this.esMontoVariable(ev);
    const bruto =
      desglose.montoBruto != null
        ? Number(desglose.montoBruto)
        : Number(ev.montoBruto) ||
          Number(ev.monto) + (Number(desglose.total) || Number(ev.montoDescuento) || 0);
    const totalDescuentos =
      Number(desglose.montoDescuento || desglose.total || ev.montoDescuento) || 0;
    const neto = variable
      ? Number(ev.monto) || 0
      : Number(desglose.montoNeto ?? ev.monto) || 0;
    const pagado = Number(ev.montoPagado) || 0;
    const saldo = this.saldoPendienteEvento(ev);
    const filasDescuentos = this.filasDescuentosPdf(desglose);
    const filasLiquidacion: unknown[][] = [
      [
        { text: "Pago bruto", style: "detalleConcepto", bold: true },
        {
          text: variable ? "Variable" : this.formatoMonedaPdf(bruto),
          style: "detalleMonto",
          alignment: "right",
        },
      ],
      ...filasDescuentos,
    ];

    if (totalDescuentos > 0) {
      filasLiquidacion.push([
        { text: "Total descuentos", style: "detalleConcepto", bold: true },
        {
          text: `−${this.formatoMonedaPdf(totalDescuentos)}`,
          style: "detalleMontoDescuento",
          alignment: "right",
        },
      ]);
    }

    filasLiquidacion.push([
      { text: "NETO A PAGAR", style: "detalleNeto", bold: true },
      {
        text: variable && neto <= 0 ? "Por calcular" : this.formatoMonedaPdf(neto),
        style: "detalleNetoMonto",
        alignment: "right",
        bold: true,
      },
    ]);

    if (pagado > 0 || ev.estado === "Parcial" || ev.estado === "Ejecutado") {
      filasLiquidacion.push(
        [
          { text: "Pagado", style: "detalleConcepto" },
          {
            text: this.formatoMonedaPdf(pagado),
            style: "detalleMonto",
            alignment: "right",
          },
        ],
        [
          { text: "Saldo pendiente", style: "detalleConcepto", bold: true },
          {
            text: variable && saldo <= 0 ? "—" : this.formatoMonedaPdf(saldo),
            style: "detalleMonto",
            alignment: "right",
            bold: true,
          },
        ]
      );
    }

    // Si el pago generó comprobante(s) de pago, se muestra su número (CP...).
    const numerosComprobante = (ev.pagosParciales || [])
      .map((p) => p.comprobantePagoNumero)
      .filter(Boolean);
    const refDoc = numerosComprobante.length
      ? numerosComprobante.join(", ")
      : (ev._id || "").slice(-8).toUpperCase();
    const fechaEmision = new Date().toLocaleString("es-EC");
    const encabezadoLogo = this.imagenLogotipo
      ? [
          {
            columns: [
              {
                image: this.imagenLogotipo,
                width: 90,
                margin: [0, 0, 0, 0],
              },
              { width: "*", text: " " },
            ],
          },
        ]
      : [];

    return {
      pageSize: "A4",
      pageOrientation: "portrait",
      content: [
        ...encabezadoLogo,
        {
          columns: [
            {
              width: "*",
              text: "COMPROBANTE DE PAGO",
              bold: true,
              fontSize: 16,
            },
            {
              width: 160,
              text: `REF. ${refDoc}`,
              color: "#c62828",
              bold: true,
              fontSize: 12,
              alignment: "right",
            },
          ],
          margin: [0, 0, 0, 10],
        },
        {
          style: "tableExample",
          table: {
            widths: [110, "*", 110, "*"],
            body: [
              [
                { text: "Beneficiario", style: "labelCampo" },
                { text: ev.nombreBeneficiario || "—", style: "valorCampo" },
                { text: "Cédula", style: "labelCampo" },
                { text: ev.cedulaBeneficiario || "—", style: "valorCampo" },
              ],
              [
                { text: "Transacción", style: "labelCampo" },
                { text: ev.transaccionNomina || "—", style: "valorCampo" },
                { text: "Centro de costo", style: "labelCampo" },
                { text: ev.centroCosto || "—", style: "valorCampo" },
              ],
              [
                { text: "Tipo regla", style: "labelCampo" },
                { text: this.etiquetaTipo(ev), style: "valorCampo" },
                { text: "Cuota", style: "labelCampo" },
                {
                  text: `${ev.numeroCuota}/${ev.totalCuotas}`,
                  style: "valorCampo",
                },
              ],
              [
                { text: "Período / fecha", style: "labelCampo" },
                { text: this.ventanaPagoTexto(ev), style: "valorCampo" },
                { text: "Estado", style: "labelCampo" },
                { text: ev.estado || "—", style: "valorCampo" },
              ],
              [
                { text: "Fecha emisión", style: "labelCampo" },
                { text: fechaEmision, style: "valorCampo" },
                { text: "Usuario", style: "labelCampo" },
                { text: this.usuarioNombre || "—", style: "valorCampo" },
              ],
              ...(ev.notas
                ? [
                    [
                      { text: "Notas", style: "labelCampo" },
                      {
                        text: ev.notas,
                        style: "valorCampo",
                        colSpan: 3,
                      },
                      {},
                      {},
                    ],
                  ]
                : []),
            ],
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => "#cccccc",
            vLineColor: () => "#cccccc",
          },
        },
        {
          text: "Detalle de liquidación",
          style: "subtituloSeccion",
          margin: [0, 8, 0, 6],
        },
        {
          table: {
            headerRows: 1,
            widths: ["*", 120],
            body: [
              [
                { text: "Concepto", style: "tableHeader", fillColor: "#f5f5f5" },
                {
                  text: "Monto (US$)",
                  style: "tableHeader",
                  alignment: "right",
                  fillColor: "#f5f5f5",
                },
              ],
              ...filasLiquidacion,
            ],
          },
          layout: {
            hLineWidth: (i: number, node: { table: { body: unknown[] } }) =>
              i === 0 || i === node.table.body.length ? 1 : 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => "#cccccc",
            vLineColor: () => "#cccccc",
          },
        },
        ...(variable
          ? [
              {
                text: "Nota: el monto es variable y se calcula al registrar el pago (p. ej. pago dominical).",
                fontSize: 8,
                italics: true,
                color: "#666666",
                margin: [0, 10, 0, 0],
              },
            ]
          : []),
        {
          text: "Documento informativo de liquidación de pago programado. No sustituye comprobantes tributarios.",
          fontSize: 7,
          color: "#888888",
          alignment: "center",
          margin: [0, 24, 0, 0],
        },
      ],
      styles: {
        tableExample: {
          margin: [0, 0, 0, 8],
        },
        labelCampo: {
          fontSize: 8,
          bold: true,
          fillColor: "#fafafa",
        },
        valorCampo: {
          fontSize: 8,
        },
        subtituloSeccion: {
          fontSize: 11,
          bold: true,
        },
        tableHeader: {
          fontSize: 9,
          bold: true,
        },
        detalleConcepto: {
          fontSize: 9,
          margin: [4, 3, 0, 3],
        },
        detalleMonto: {
          fontSize: 9,
          margin: [0, 3, 4, 3],
        },
        detalleMontoDescuento: {
          fontSize: 9,
          color: "#c62828",
          margin: [0, 3, 4, 3],
        },
        detalleNeto: {
          fontSize: 10,
          fillColor: "#fff8e1",
          margin: [4, 4, 0, 4],
        },
        detalleNetoMonto: {
          fontSize: 10,
          fillColor: "#fff8e1",
          margin: [0, 4, 4, 4],
        },
      },
    };
  }
}
