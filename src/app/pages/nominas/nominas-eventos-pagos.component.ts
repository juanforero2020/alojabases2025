import { Component, Input, OnInit } from "@angular/core";
import { NominasService } from "src/app/servicios/nominas.service";
import { CentroCostoService } from "src/app/servicios/centro-costo.service";
import { CuentasService } from "src/app/servicios/cuentas.service";
import { SubCuentasService } from "src/app/servicios/subCuentas.service";
import {
  CentroCosto,
  Cuenta,
  SubCuenta,
} from "../administracion-cuentas/administracion-cuenta";
import Swal from "sweetalert2";
import {
  AporteIess,
  BeneficiarioNomina,
  FilaAmortizacion,
  NominaConfigGlobal,
  ProyeccionPagoNomina,
  ReglaPagoAsociable,
  ReglaPagoNomina,
  FacturaPendienteProveedor,
  FuenteDescuentoPrestamo,
  OpcionBeneficiarioBusqueda,
} from "./nominas";
import { mostrarErrorNominaApi } from "./nominas-alert.util";
import {
  fechaCalendarioLocal,
  fechaCalendarioParam,
  formatoFechaCalendarioNomina,
  normalizarReglaPagoNomina,
  normalizarTablaAmortizacion,
} from "./nominas-fecha.util";

@Component({
  selector: "app-nominas-eventos-pagos",
  templateUrl: "./nominas-eventos-pagos.component.html",
  styleUrls: ["./nominas-eventos-pagos.component.scss"],
})
export class NominasEventosPagosComponent implements OnInit {
  @Input() usuarioNombre = "";
  /** Evita doble clic mientras se autoriza una regla (muestra loading). */
  autorizandoRegla = false;
  nombreArchivoExport = "Reglas_Pago_Registradas";

  tiposRegla = ["A", "B", "C", "D"];
  transaccionesNominaC = ["Pago Seguridad Social", "Descuentos"];
  transaccionPrestamo = "Prestamos";
  transaccionAnticipo = "Anticipos";
  transaccionesNominaD = ["Prestamos", "Anticipos"];
  modalidadesDescuento = ["Por cuota", "Valor unico"];
  private readonly conceptosDescuentoIniciales = [
    "Por roturas",
    "Inasistencias a laborar",
    "Pérdidas o daños",
    "Multas",
  ];
  conceptosDescuento = [...this.conceptosDescuentoIniciales, "Otros"];
  readonly prefijoConceptoOtros = "Otros - ";
  conceptoDescuentoOtro = "";
  opcionesSemanaAplicacion = ["Esta semana", "Semana especifica"];
  readonly cuotasSegSocial = 4;
  tiposBeneficiario = ["Interno", "Externo"];
  modosBusquedaBeneficiario = [
    { valor: "cedula", etiqueta: "Cédula / RUC" },
    { valor: "nombre", etiqueta: "Nombre" },
  ];
  modoBusquedaBeneficiario: "cedula" | "nombre" = "cedula";
  opcionesBeneficiarioNombre: OpcionBeneficiarioBusqueda[] = [];
  cedulaSeleccionadaNombre: string | null = null;
  camposBusquedaNombre = ["nombre", "cedula", "etiquetaDisplay"];
  cargandoBeneficiariosNombre = false;
  transaccionesNominaA = ["Asignacion nomina", "Dominical"];
  readonly transaccionesNominaBInterno = [
    "Comisiones por ventas",
    "Bono",
    "Décimo tercer sueldo",
    "Décimo cuarto sueldo",
    "Pagos puntuales",
    "Vacaciones",
  ];
  readonly transaccionExternaFija = "Arriendos";
  readonly opcionTransaccionExternaOtro = "Otro";
  conceptosExternosCatalogo: string[] = [];
  conceptoExternoOtro = "";
  transaccionesNominaBExterno: string[] = ["Arriendos", "Otro"];
  transaccionesNominaBDisponibles: string[] = [];
  readonly transaccionesBeneficiosAnuales = [
    "Décimo tercer sueldo",
    "Décimo cuarto sueldo",
    "Vacaciones",
  ];
  fuentesMontoA = ["TMS"];
  frecuenciasAsignacionNomina = ["Diario", "Semanal", "Quincenal", "Mensual"];
  frecuenciasDominical = ["Dominical"];
  frecuenciasB = ["Unica", "Diario", "Semanal", "Quincenal", "Mensual", "Anual"];
  frecuenciasCobro = ["Semanal", "Quincenal", "Mensual"];
  modalidadesCobroExterno = ["Cuota fija", "Descuento de eventos"];
  vigenciasReglaA = ["Finalizacion Contrato"];
  vigenciasReglaB = ["Indefinido", "Numero de cuotas", "Unica vez"];
  modalidadesMontoB = ["Periodico", "Finito"];
  parametrosAnualB = ["Limite Fecha"];
  centrosCosto: CentroCosto[] = [];
  cuentasContables: Cuenta[] = [];
  subCuentasContables: SubCuenta[] = [];
  nombresCentrosCosto: string[] = [];

  parametrosSemanal = [
    "Los lunes",
    "Los martes",
    "Los miercoles",
    "Los jueves",
    "Los viernes",
    "Los sabados",
    "Los domingos",
  ];
  parametrosDominical = ["Los domingos"];
  parametrosQuincenal = ["Dia 1 y 15", "Dia 15 y ultimo dia"];
  parametrosMensual = ["Dia 1 del mes", "Dia 15 del mes", "Ultimo dia del mes"];
  parametrosMensualB = ["El dia x del mes"];

  parametrosActuales: string[] = this.parametrosSemanal;

  reglas: ReglaPagoNomina[] = [];
  reglasPagoAsociables: ReglaPagoAsociable[] = [];
  reglaSeleccionada: ReglaPagoNomina | null = null;
  proyeccionVista: ProyeccionPagoNomina | null = null;
  beneficiario: BeneficiarioNomina | null = null;
  modoEdicion = false;

  formulario: ReglaPagoNomina = this.nuevaRegla();

  tablaAmortizacion: FilaAmortizacion[] = [];
  amortizacionEditadaManual = false;
  validacionAmortizacion: { ok: boolean; mensaje?: string; suma?: number; pendiente?: number } | null = null;
  validacionDescuentoTipoC: {
    ok: boolean;
    mensaje?: string;
    cuotaMaxima?: number;
    montoBruto?: number;
  } | null = null;
  fuentesPrestamo: FuenteDescuentoPrestamo[] = [];
  ajustarSeleccionAnticipoPorFecha = false;
  mensajeAjusteFechaCobroAnticipo = "";
  validacionPrestamoTipoD: { ok: boolean; mensaje?: string } | null = null;
  mensajeEventosNominaPrestamo = "";
  eventosNominaPorCrear = 0;
  configGlobal: NominaConfigGlobal | null = null;
  facturasPendientes: FacturaPendienteProveedor[] = [];
  facturaPendienteSeleccionada: FacturaPendienteProveedor | null = null;
  cargandoFacturasPendientes = false;

  constructor(
    private _nominasService: NominasService,
    private _centroCostoService: CentroCostoService,
    private _cuentasService: CuentasService,
    private _subCuentasService: SubCuentasService
  ) {}

  /** Tipo B y anticipos tipo D: requieren cuenta y subcuenta contable para la transacción. */
  get requiereCuentaContable(): boolean {
    return this.esTipoB || this.esAnticipo;
  }

  /** Mismas cuentas de salida que ofrece el comprobante de pago. */
  cargarCuentasContables() {
    const excluidas = [
      "6195af58f75a418e9c2eba00",
      "6195b02af75a418e9c2eba05",
      "6195af71f75a418e9c2eba03",
    ];
    this._cuentasService.getCuentas().subscribe(
      (res) => {
        this.cuentasContables = ((res as Cuenta[]) || [])
          .filter(
            (c) =>
              (c.tipoCuenta === "Salidas" ||
                c.tipoCuenta === "Reales y Transitorias") &&
              !excluidas.includes(c._id)
          )
          .sort((a, b) =>
            (a.nombre || "").localeCompare(b.nombre || "", "es", {
              numeric: true,
            })
          );
      },
      () => {
        this.cuentasContables = [];
      }
    );
  }

  /** Subcuentas de la cuenta elegida, con los mismos filtros del comprobante de pago. */
  cargarSubCuentasContables(idCuenta?: string) {
    this.subCuentasContables = [];
    if (!idCuenta) return;
    this._subCuentasService.getSubCuentasPorId(idCuenta).subscribe(
      (res) => {
        let lista = (res as SubCuenta[]) || [];
        if (idCuenta === "6195b036f75a418e9c2eba06") {
          lista = lista.filter((s) => s.tipoCuenta === "SALIDA");
        } else if (idCuenta === "6195b03cf75a418e9c2eba07") {
          lista = lista.filter((s) => s._id !== "62072de14b08c5ff14ef9fe0");
        }
        this.subCuentasContables = lista.sort((a, b) =>
          (a.nombre || "").localeCompare(b.nombre || "", "es", { numeric: true })
        );
      },
      () => {
        this.subCuentasContables = [];
      }
    );
  }

  onCuentaContableChanged(event?: { value?: string; event?: Event }) {
    if (event && !event.event) return;
    const cuenta = this.cuentasContables.find(
      (c) => c._id === this.formulario.cuentaContableId
    );
    this.formulario.cuentaContable = cuenta ? cuenta.nombre : "";
    this.formulario.subCuentaContableId = undefined;
    this.formulario.subCuentaContable = "";
    this.cargarSubCuentasContables(this.formulario.cuentaContableId);
  }

  onSubCuentaContableChanged(event?: { value?: string; event?: Event }) {
    if (event && !event.event) return;
    const sub = this.subCuentasContables.find(
      (s) => s._id === this.formulario.subCuentaContableId
    );
    this.formulario.subCuentaContable = sub ? sub.nombre : "";
  }

  get esTipoB(): boolean {
    return this.formulario.tipoRegla === "B";
  }

  get esExternoTipoB(): boolean {
    return this.esTipoB && this.formulario.tipoBeneficiario === "Externo";
  }

  get etiquetaDocumentoBeneficiario(): string {
    return this.formulario.tipoBeneficiario === "Externo"
      ? "RUC / cédula beneficiario"
      : "Cédula beneficiario";
  }

  get esConceptoExternoOtro(): boolean {
    return (
      this.esExternoTipoB &&
      (this.formulario.transaccionNomina || "").trim() ===
        this.opcionTransaccionExternaOtro
    );
  }

  get esTipoC(): boolean {
    return this.formulario.tipoRegla === "C";
  }

  get esTipoD(): boolean {
    return this.formulario.tipoRegla === "D";
  }

  /** Préstamo a beneficiario externo (sin importar cómo se cobra). */
  get esBeneficiarioExternoPrestamo(): boolean {
    return (
      this.esTipoD &&
      !this.esAnticipo &&
      this.formulario.tipoBeneficiario === "Externo"
    );
  }

  /** Externo cobrado con cuotas fijas por fecha (recibos en menú Cobros). */
  get esPrestamoExterno(): boolean {
    return (
      this.esBeneficiarioExternoPrestamo &&
      this.formulario.modalidadCobroExterno !== "Descuento de eventos"
    );
  }

  /** Préstamo que se descuenta de pagos programados (interno o externo por eventos). */
  get esPrestamoInterno(): boolean {
    return this.esTipoD && !this.esAnticipo && !this.esPrestamoExterno;
  }

  get esAnticipo(): boolean {
    return (
      this.esTipoD &&
      (this.formulario.transaccionNomina || "")
        .toLowerCase()
        .includes("anticipo")
    );
  }

  formatoFechaCorta(valor?: Date | string | null): string {
    return formatoFechaCalendarioNomina(valor);
  }

  get esTipoA(): boolean {
    return this.formulario.tipoRegla === "A" || !this.formulario.tipoRegla;
  }

  get esSeguridadSocial(): boolean {
    return (
      this.esTipoC &&
      (this.formulario.transaccionNomina || "")
        .toLowerCase()
        .includes("seguridad social")
    );
  }

  get esDescuentosGenerales(): boolean {
    return (
      this.esTipoC &&
      (this.formulario.transaccionNomina || "")
        .toLowerCase()
        .includes("descuentos")
    );
  }

  /** Anticipo a externo: puede restarse de una factura pendiente o de un pago. */
  get esAnticipoExterno(): boolean {
    return this.esAnticipo && this.formulario.tipoBeneficiario === "Externo";
  }

  get esAnticipoAFactura(): boolean {
    return this.esAnticipoExterno && !!this.formulario.facturaProveedorId;
  }

  get esExternoDescuentosC(): boolean {
    return (
      this.esDescuentosGenerales &&
      this.formulario.tipoBeneficiario === "Externo"
    );
  }

  get esDescuentoPorCuota(): boolean {
    return (
      this.esDescuentosGenerales &&
      this.formulario.modalidadDescuento === "Por cuota"
    );
  }

  get esSemanaEspecifica(): boolean {
    return this.formulario.semanaAplicacion === "Semana especifica";
  }

  get esConceptoOtros(): boolean {
    return this.formulario.conceptoDescuento === "Otros";
  }

  get conceptoDescuentoTexto(): string {
    const base = this.formulario.conceptoDescuento || "";
    if (base === "Otros") {
      const detalle = this.conceptoDescuentoOtro.trim();
      return detalle || "Otros";
    }
    return base;
  }

  get cuotaDescuentoCalculada(): number {
    const total = Number(this.formulario.montoTotalDeuda) || 0;
    if (!total) return 0;
    if (this.esSeguridadSocial) {
      return this.cuotaDescuentoSegSocial;
    }
    const n =
      this.formulario.modalidadDescuento === "Por cuota"
        ? Math.max(1, Number(this.formulario.cuotas) || 1)
        : 1;
    return Math.round((total / n) * 100) / 100;
  }

  get tituloTablaDescuento(): string {
    return this.esDescuentosGenerales
      ? "Cuotas del descuento"
      : "Cuotas de descuento (seguridad social)";
  }

  get reglaPagoAsociadaSeleccionada(): ReglaPagoAsociable | null {
    if (!this.formulario.reglaPagoAsociadaId) return null;
    const id = String(this.formulario.reglaPagoAsociadaId);
    return (
      this.reglasPagoAsociables.find((r) => String(r._id) === id) || null
    );
  }

  get montoBrutoReglaAsociada(): number {
    return this.reglaPagoAsociadaSeleccionada?.monto || 0;
  }

  get descuentoTipoCInvalido(): boolean {
    return !!(
      this.esTipoC &&
      this.validacionDescuentoTipoC &&
      !this.validacionDescuentoTipoC.ok
    );
  }

  get prestamoTipoDInvalido(): boolean {
    return !!(
      this.esTipoD &&
      this.validacionPrestamoTipoD &&
      !this.validacionPrestamoTipoD.ok
    );
  }

  get montoPrestadoForm(): number {
    return Number(this.formulario.montoPrestado) || 0;
  }

  get porcentajeInteresForm(): number {
    return Math.max(0, Number(this.formulario.porcentajeInteres) || 0);
  }

  get montoInteresCalculado(): number {
    return (
      Math.round(this.montoPrestadoForm * this.porcentajeInteresForm) / 100
    );
  }

  get totalPrestamoCalculado(): number {
    return (
      Math.round(
        (this.montoPrestadoForm + this.montoInteresCalculado) * 100
      ) / 100
    );
  }

  get fuentesPrestamoSeleccionadas(): FuenteDescuentoPrestamo[] {
    return this.fuentesPrestamo.filter(
      (f) => f.seleccionado && (Number(f.monto) || 0) > 0
    );
  }

  get etiquetaSubcuentaAnticipo(): string {
    const prefijo = "1.7.8 Anticipos";
    if (this.formulario.tipoBeneficiario === "Externo") {
      return `${prefijo} a externos`;
    }
    const transaccion = (
      (this.fuentesPrestamoSeleccionadas[0] &&
        this.fuentesPrestamoSeleccionadas[0].transaccionNomina) ||
      ""
    )
      .toString()
      .trim();
    const t = transaccion
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (
      !t ||
      t.indexOf("anticipo") >= 0 ||
      t.indexOf("prestamo") >= 0 ||
      t.indexOf("préstamo") >= 0 ||
      t.indexOf("asignacion") >= 0 ||
      t.indexOf("salario") >= 0 ||
      (t.indexOf("nomina") >= 0 &&
        t.indexOf("dominical") < 0 &&
        t.indexOf("descuento") < 0)
    ) {
      return `${prefijo} Salario`;
    }
    const concepto = t.replace(/\s+/g, " ").trim();
    const capitalizado =
      concepto.charAt(0).toUpperCase() + concepto.slice(1);
    return `${prefijo} ${capitalizado}`;
  }

  get sumaCuotasPrestamo(): number {
    if (this.esPrestamoExterno) {
      return this.tablaAmortizacion.reduce(
        (s, f) => s + (Number(f.monto) || 0),
        0
      );
    }
    return this.fuentesPrestamoSeleccionadas.reduce(
      (s, f) => s + (Number(f.monto) || 0),
      0
    );
  }

  get sumaCuotasTablaPrestamo(): number {
    return this.tablaAmortizacion.reduce(
      (s, f) => s + (Number(this.descuentoNuevoFila(f)) || 0),
      0
    );
  }

  get hayDescuentosExistentesEnTabla(): boolean {
    return this.tablaAmortizacion.some(
      (f) => (Number(f.descuentoExistente) || 0) > 0
    );
  }

  get cuotaDescuentoSegSocial(): number {
    const total = Number(this.formulario.montoTotalDeuda) || 0;
    return total > 0 ? Math.round((total / this.cuotasSegSocial) * 100) / 100 : 0;
  }

  get ejemploNetoSemanal(): number {
    return Math.max(
      0,
      Math.round(
        (this.montoBrutoReglaAsociada - this.cuotaDescuentoSegSocial) * 100
      ) / 100
    );
  }

  get montoBaseCalculoIess(): number {
    return (
      this.formulario.montoBaseTms ??
      this.beneficiario?.salarioCalculoVariablesPrestacionales ??
      0
    );
  }

  get porcentajeAportePersonal(): number {
    return (
      this.formulario.porcentajeAportePersonal ??
      this.beneficiario?.porcentajeAportePersonal ??
      this.obtenerAportePersonalConfig()?.porcentaje ??
      0
    );
  }

  get conceptoAportePersonal(): string {
    return (
      this.beneficiario?.conceptoAportePersonal ||
      this.obtenerAportePersonalConfig()?.concepto ||
      "Aporte Personal (Trabajador)"
    );
  }

  get esDominical(): boolean {
    return this.esTipoA && this.esTransaccionDominical(this.formulario.transaccionNomina);
  }

  get frecuenciasDisponiblesTipoA(): string[] {
    return this.esDominical
      ? this.frecuenciasDominical
      : this.frecuenciasAsignacionNomina;
  }

  private esTransaccionDominical(transaccion?: string): boolean {
    const t = (transaccion || "").trim().toLowerCase();
    return t === "dominical" || t.includes("pago dominical");
  }

  private normalizarTransaccionNominaA(transaccion?: string): string {
    if (this.esTransaccionDominical(transaccion)) {
      return "Dominical";
    }
    return transaccion || "Asignacion nomina";
  }

  get etiquetaFechaInicioTipoA(): string {
    return this.esDominical ? "Domingo de inicio" : "Fecha de inicio del cálculo";
  }

  private aplicarConfigDominical(): void {
    this.formulario.frecuencia = "Dominical";
    this.formulario.tipoBeneficiario = "Interno";
    this.formulario.fuente = "FACTURACION_DOMINICAL";
    this.formulario.parametro = "Los domingos";
    this.formulario.montoVariable = true;
    this.formulario.monto = 0;
    this.parametrosActuales = this.parametrosDominical;
    if (!this.fechaInicioDominicalEsDomingo) {
      this.formulario.fechaInicioPagos = this.siguienteDomingo(new Date());
    }
  }

  private siguienteDomingo(fecha: Date): Date {
    const domingo = new Date(fecha);
    domingo.setHours(0, 0, 0, 0);
    const diasHastaDomingo = (7 - domingo.getDay()) % 7;
    domingo.setDate(domingo.getDate() + diasHastaDomingo);
    return domingo;
  }

  get fechaInicioDominicalEsDomingo(): boolean {
    if (!this.formulario.fechaInicioPagos) return false;
    const fecha = new Date(this.formulario.fechaInicioPagos);
    return !Number.isNaN(fecha.getTime()) && fecha.getDay() === 0;
  }

  private aplicarConfigAsignacionNomina(): void {
    if (this.formulario.frecuencia === "Dominical") {
      this.formulario.frecuencia = "Semanal";
    }
    if (this.formulario.fuente === "FACTURACION_DOMINICAL") {
      this.formulario.fuente = "TMS";
    }
    this.formulario.montoVariable = false;
    this.asegurarFechaInicioCalculo();
    if (
      !this.formulario.parametro ||
      this.formulario.parametro === "Los domingos"
    ) {
      this.formulario.parametro = "Los sabados";
    }
    this.actualizarParametrosPorFrecuencia();
    this.aplicarMontoDesdeTms();
  }

  private asegurarFechaInicioCalculo(): void {
    if (!this.formulario.fechaInicioPagos) {
      this.formulario.fechaInicioPagos = new Date();
    }
  }

  private asegurarFechaReferenciaTipoB(): void {
    if (!this.formulario.fechaReferenciaAnual) {
      this.formulario.fechaReferenciaAnual =
        this.formulario.fechaInicioPagos || new Date();
    }
    this.formulario.fechaInicioPagos =
      this.formulario.fechaInicioPagos || this.formulario.fechaReferenciaAnual;
  }

  onTransaccionNominaAChanged(event?: { event?: Event }): void {
    if (event && !event.event) return;
    if (this.esDominical) {
      this.aplicarConfigDominical();
    } else {
      this.aplicarConfigAsignacionNomina();
    }
  }

  get esAnual(): boolean {
    return this.esTipoB && this.formulario.frecuencia === "Anual";
  }

  get esTransaccionBeneficiosAnuales(): boolean {
    return (
      this.esTipoB &&
      this.transaccionesBeneficiosAnuales.includes(
        this.formulario.transaccionNomina || ""
      )
    );
  }

  get etiquetaFechaReferenciaAnual(): string {
    if ((Number(this.formulario.cuotas) || 1) === 1) {
      return "Fecha de pago";
    }
    return "Fecha de inicio (1ª cuota)";
  }

  get usaAmortizacion(): boolean {
    return (
      this.esTipoB &&
      (this.formulario.frecuencia === "Anual" ||
        this.formulario.vigenciaRegla === "Unica vez" ||
        this.formulario.modalidadMonto === "Finito" ||
        !!(this.formulario.tablaAmortizacion &&
          this.formulario.tablaAmortizacion.length))
    );
  }

  get sumaAmortizacion(): number {
    return this.tablaAmortizacion.reduce(
      (s, f) => s + (Number(f.monto) || 0),
      0
    );
  }

  ngOnInit() {
    this.cargarReglas();
    this.cargarConceptosDescuento();
    this.cargarConceptosExternos();
    this.cargarCentrosCosto();
    this.cargarCuentasContables();
    this.cargarConfigGlobal();
    this.actualizarParametrosPorFrecuencia();
    this.actualizarOpcionesTransaccionB();
    this.cargarOpcionesBeneficiarioNombre();
  }

  private actualizarOpcionesTransaccionB(): void {
    const catalogo = this.conceptosExternosCatalogo.filter((concepto) => {
      const nombre = (concepto || "").trim();
      return (
        nombre &&
        nombre !== this.transaccionExternaFija &&
        nombre !== this.opcionTransaccionExternaOtro
      );
    });
    this.transaccionesNominaBExterno = [
      this.transaccionExternaFija,
      ...catalogo,
      this.opcionTransaccionExternaOtro,
    ];
    const conceptos =
      this.formulario.tipoBeneficiario === "Externo"
        ? this.transaccionesNominaBExterno
        : [...this.transaccionesNominaBInterno];
    const actual = (this.formulario.transaccionNomina || "").trim();
    this.transaccionesNominaBDisponibles =
      actual && !conceptos.includes(actual)
        ? [...conceptos, actual]
        : conceptos;
  }

  cargarConceptosDescuento() {
    this._nominasService.getConceptosDescuento().subscribe(
      (lista) => {
        const conceptos = Array.from(
          new Set(
            (lista || [])
              .map((concepto) => (concepto || "").trim())
              .filter((concepto) => concepto && concepto !== "Otros")
          )
        );
        this.conceptosDescuento = [
          ...(conceptos.length
            ? conceptos
            : this.conceptosDescuentoIniciales),
          "Otros",
        ];
      },
      () => {
        this.conceptosDescuento = [
          ...this.conceptosDescuentoIniciales,
          "Otros",
        ];
      }
    );
  }

  cargarConceptosExternos() {
    this._nominasService.getConceptosExternos().subscribe(
      (lista) => {
        this.conceptosExternosCatalogo = Array.from(
          new Set(
            (lista || [])
              .map((concepto) => (concepto || "").trim())
              .filter(
                (concepto) =>
                  concepto &&
                  concepto !== this.transaccionExternaFija &&
                  concepto !== this.opcionTransaccionExternaOtro
              )
          )
        );
        this.actualizarOpcionesTransaccionB();
      },
      () => {
        this.conceptosExternosCatalogo = [];
        this.actualizarOpcionesTransaccionB();
      }
    );
  }

  cargarConfigGlobal() {
    this._nominasService.getConfigGlobal().subscribe(
      (res) => (this.configGlobal = res),
      () => {}
    );
  }

  obtenerAportePersonalConfig(): AporteIess | null {
    const lista = (this.configGlobal?.aportesIess || []).filter(
      (a) => a.activo !== false
    );
    let aporte = lista.find((a) => a.tipo === "personal");
    if (!aporte) {
      aporte = lista.find((a) => {
        const t = (a.concepto || "").toLowerCase();
        return t.includes("personal") && t.includes("trabajador");
      });
    }
    if (!aporte) {
      aporte = lista.find((a) =>
        (a.concepto || "").toLowerCase().includes("personal")
      );
    }
    return aporte || null;
  }

  calcularMontoSegSocialDesdeBase(base: number): number {
    const aporte = this.obtenerAportePersonalConfig();
    if (!aporte?.porcentaje) return 0;
    return Math.round(((base * aporte.porcentaje) / 100) * 100) / 100;
  }

  cargarCentrosCosto() {
    this._centroCostoService.getCentrosCostos().subscribe(
      (res) => {
        this.centrosCosto = res as CentroCosto[];
        this.nombresCentrosCosto = this.centrosCosto.map((c) => c.nombre);
      },
      () => {}
    );
  }

  nuevaRegla(): ReglaPagoNomina {
    return {
      fechaContable: new Date(),
      fechaContableManual: false,
      tipoRegla: "A",
      tipoBeneficiario: "Interno",
      cedulaBeneficiario: "",
      nombreBeneficiario: "",
      transaccionNomina: "Asignacion nomina",
      fuente: "TMS",
      frecuencia: "Semanal",
      parametro: "Los sabados",
      vigenciaRegla: "Finalizacion Contrato",
      fechaInicioPagos: new Date(),
      monto: 0,
      campoMontoTms: "asignacionSalarial",
      empleadoActivo: true,
      mesesProyeccion: 3,
      centroCosto: "",
    };
  }

  nuevaReglaTipoC(): ReglaPagoNomina {
    return {
      fechaContable: new Date(),
      fechaContableManual: false,
      tipoRegla: "C",
      tipoBeneficiario: "Interno",
      cedulaBeneficiario: "",
      nombreBeneficiario: "",
      transaccionNomina: "Pago Seguridad Social",
      fuente: "TMS",
      frecuencia: "Semanal",
      parametro: "Los sabados",
      fechaInicioPagos: new Date(),
      vigenciaRegla: "Finalizacion Contrato",
      cuotas: this.cuotasSegSocial,
      cuotaEvento: 0,
      montoTotalDeuda: 0,
      monto: 0,
      campoMontoTms: "salarioCalculoVariablesPrestacionales",
      esDescuento: true,
      empleadoActivo: true,
      mesesProyeccion: 3,
      modalidadDescuento: "Valor unico",
      conceptoDescuento: this.conceptosDescuento[0],
      semanaAplicacion: "Esta semana",
      centroCosto: "",
      notas: "",
      fuentesDescuentoPrestamo: [],
    };
  }

  nuevaReglaTipoB(): ReglaPagoNomina {
    const hoy = new Date();
    return {
      fechaContable: new Date(),
      fechaContableManual: false,
      tipoRegla: "B",
      tipoBeneficiario: "Externo",
      cedulaBeneficiario: "",
      nombreBeneficiario: "",
      transaccionNomina: "Arriendos",
      centroCosto: "",
      fuente: "Manual",
      frecuencia: "Mensual",
      parametro: "El dia x del mes",
      diaDelMes: 1,
      fechaReferenciaAnual: hoy,
      fechaInicioPagos: hoy,
      vigenciaRegla: "Indefinido",
      cuotas: 1,
      cuotaEvento: 0,
      modalidadMonto: "Periodico",
      montoTotalDeuda: 0,
      tablaAmortizacion: [],
      monto: 0,
      empleadoActivo: true,
      mesesProyeccion: 12,
      notas: "",
      asociarFacturaPendiente: false,
      facturaProveedorId: undefined,
      nFacturaProveedor: "",
      nSolicitudFactura: undefined,
      valorAdeudadoFactura: undefined,
    };
  }

  nuevaReglaTipoD(): ReglaPagoNomina {
    return {
      fechaContable: new Date(),
      fechaContableManual: false,
      tipoRegla: "D",
      tipoBeneficiario: "Interno",
      cedulaBeneficiario: "",
      nombreBeneficiario: "",
      transaccionNomina: this.transaccionPrestamo,
      fuente: "Manual",
      frecuencia: "Unica",
      parametro: "Prestamo",
      vigenciaRegla: "Numero de cuotas",
      modalidadMonto: "Finito",
      fechaInicioPagos: new Date(),
      fechaDesembolso: new Date(),
      fechaInicioCobros: new Date(),
      frecuenciaCobro: "Mensual",
      montoPrestado: 0,
      porcentajeInteres: 0,
      montoInteres: 0,
      montoTotalDeuda: 0,
      saldoPendientePrestamo: 0,
      monto: 0,
      cuotaEvento: 0,
      cuotas: 1,
      esDescuento: true,
      empleadoActivo: true,
      mesesProyeccion: 6,
      centroCosto: "",
      notas: "",
      fuentesDescuentoPrestamo: [],
      abonosPrestamo: [],
      modalidadCobroExterno: "Cuota fija",
    };
  }

  onModalidadCobroExternoChanged(event?: { value?: string; event?: Event }) {
    if (event && !event.event) return;
    this.fuentesPrestamo = [];
    this.formulario.fuentesDescuentoPrestamo = [];
    this.tablaAmortizacion = [];
    this.amortizacionEditadaManual = false;
    this.validacionPrestamoTipoD = null;
    if (!this.formulario.cedulaBeneficiario) return;
    if (this.esPrestamoExterno) {
      this.generarTablaPrestamo(true);
    } else {
      this.cargarFuentesPrestamo();
    }
  }

  onTipoReglaChanged() {
    const fechaContable = this.formulario.fechaContable;
    const fechaContableManual = this.formulario.fechaContableManual;
    const cedula = this.formulario.cedulaBeneficiario;
    const nombre = this.formulario.nombreBeneficiario;
    this.conceptoDescuentoOtro = "";
    this.conceptoExternoOtro = "";
    if (this.formulario.tipoRegla === "B") {
      this.formulario = this.nuevaReglaTipoB();
    } else if (this.formulario.tipoRegla === "C") {
      this.formulario = this.nuevaReglaTipoC();
    } else if (this.formulario.tipoRegla === "D") {
      this.formulario = this.nuevaReglaTipoD();
    } else {
      this.formulario = this.nuevaRegla();
    }
    this.formulario.cedulaBeneficiario = cedula;
    this.formulario.nombreBeneficiario = nombre;
    this.formulario.fechaContable = fechaContable || new Date();
    this.formulario.fechaContableManual = !!fechaContableManual;
    this.beneficiario = null;
    this.reglasPagoAsociables = [];
    this.fuentesPrestamo = [];
    this.tablaAmortizacion = [];
    this.amortizacionEditadaManual = false;
    this.actualizarParametrosPorFrecuencia();
    this.actualizarOpcionesTransaccionB();
    if (this.formulario.cedulaBeneficiario) {
      this.buscarBeneficiario();
    }
  }

  onTransaccionTipoDChanged(event?: { value?: string; event?: Event }) {
    if (event && !event.event) return;
    if (event && event.value != null) {
      this.formulario.transaccionNomina = event.value;
    }
    this.fuentesPrestamo = [];
    this.formulario.fuentesDescuentoPrestamo = [];
    this.tablaAmortizacion = [];
    if (this.esAnticipo) {
      this.formulario.porcentajeInteres = 0;
      this.formulario.montoInteres = 0;
      this.formulario.parametro = "Anticipo";
      this.formulario.fechaInicioCobros =
        this.formulario.fechaInicioCobros ||
        this.formulario.fechaDesembolso ||
        new Date();
      this.ajustarSeleccionAnticipoPorFecha = true;
    } else {
      this.formulario.parametro = "Prestamo";
      this.formulario.fechaInicioCobros =
        this.formulario.fechaInicioCobros ||
        this.formulario.fechaDesembolso ||
        new Date();
    }
    if (this.formulario.cedulaBeneficiario) {
      this.cargarFuentesPrestamo();
    }
  }

  onTransaccionNominaBChanged(event?: {
    value?: string;
    event?: Event;
  }): void {
    if (event && !event.event) return;
    if (event?.value != null) {
      this.formulario.transaccionNomina = event.value;
    }
    if (!this.esConceptoExternoOtro) {
      this.conceptoExternoOtro = "";
    }
    if (!this.esTransaccionBeneficiosAnuales) return;
    this.formulario.frecuencia = "Anual";
    this.formulario.vigenciaRegla = "Unica vez";
    this.formulario.modalidadMonto = "Finito";
    this.formulario.cuotas = 1;
    this.formulario.parametro = this.parametrosAnualB[0];
    this.asegurarFechaReferenciaTipoB();
    this.actualizarParametrosPorFrecuencia();
    this.amortizacionEditadaManual = false;
    this.generarAmortizacion(true);
  }

  onFechaReferenciaAnualChanged(): void {
    if (this.formulario.fechaReferenciaAnual) {
      this.formulario.fechaInicioPagos = this.formulario.fechaReferenciaAnual;
    }
    this.onDatosAmortizacionChanged();
  }

  onModalidadMontoChanged() {
    if (this.formulario.modalidadMonto === "Periodico") {
      if (this.formulario.frecuencia !== "Anual") {
        this.formulario.vigenciaRegla = "Indefinido";
      }
      this.formulario.montoTotalDeuda = 0;
      this.tablaAmortizacion = [];
      this.asegurarFechaInicioCalculo();
    } else {
      this.asegurarFechaReferenciaTipoB();
      this.amortizacionEditadaManual = false;
      this.generarAmortizacion(true);
    }
  }

  onVigenciaTipoBChanged() {
    if (this.formulario.vigenciaRegla === "Indefinido") {
      if (this.formulario.frecuencia !== "Anual") {
        this.formulario.modalidadMonto = "Periodico";
      }
      this.asegurarFechaInicioCalculo();
    } else if (this.formulario.vigenciaRegla === "Numero de cuotas") {
      this.formulario.modalidadMonto = "Finito";
      this.asegurarFechaReferenciaTipoB();
      this.amortizacionEditadaManual = false;
      this.generarAmortizacion(true);
    } else if (this.formulario.vigenciaRegla === "Unica vez") {
      this.formulario.modalidadMonto = "Finito";
      if (this.esTransaccionBeneficiosAnuales) {
        this.formulario.cuotas = 1;
      }
      this.asegurarFechaReferenciaTipoB();
      this.amortizacionEditadaManual = false;
      this.generarAmortizacion(true);
    }
  }

  onDatosAmortizacionChanged() {
    if (this.usaAmortizacion && !this.amortizacionEditadaManual) {
      this.generarAmortizacion(true);
    }
  }

  onFechaPagoAmortizacionChanged(indice: number): void {
    const fila = this.tablaAmortizacion[indice];
    if (!fila?.fechaMin) return;
    fila.fechaMax = fila.fechaMin;
    this.onAmortizacionChanged();
  }

  onAmortizacionChanged() {
    this.amortizacionEditadaManual = true;
    this.validarAmortizacionLocal();
  }

  normalizarFechasAmortizacion(
    tabla: FilaAmortizacion[] = []
  ): FilaAmortizacion[] {
    return normalizarTablaAmortizacion(tabla);
  }

  private redondear2(n: number): number {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  distribuirEnCuotasDescuento(total: number, n: number): number[] {
    const t = this.redondear2(total);
    const cuotas: number[] = [];
    let acum = 0;
    for (let i = 0; i < n; i++) {
      const c = i === n - 1 ? this.redondear2(t - acum) : this.redondear2(t / n);
      cuotas.push(c);
      acum = this.redondear2(acum + c);
    }
    return cuotas;
  }

  obtenerMontosCuotaDescuento(): number[] {
    if (!this.esTipoC) return [];
    const total = Number(this.formulario.montoTotalDeuda) || 0;
    if (!total) return [];

    if (this.tablaAmortizacion.length) {
      return this.tablaAmortizacion.map((f) => Number(f.monto) || 0);
    }

    if (this.esSeguridadSocial) {
      return [this.cuotaDescuentoSegSocial];
    }

    const n =
      this.formulario.modalidadDescuento === "Por cuota"
        ? Math.max(1, Number(this.formulario.cuotas) || 1)
        : 1;
    return this.distribuirEnCuotasDescuento(total, n);
  }

  validarDescuentoVsPagoBruto(): boolean {
    if (!this.esTipoC) {
      this.validacionDescuentoTipoC = null;
      return true;
    }

    if (this.esExternoDescuentosC) {
      return this.validarDescuentoVsFacturaExterna();
    }

    const filasInvalidas = this.tablaAmortizacion.filter(
      (f) => f.descuentoValido === false
    );
    if (filasInvalidas.length) {
      const f = filasInvalidas[0];
      const fecha = formatoFechaCalendarioNomina(f.fechaMin);
      const bruto = Number(f.montoBrutoPago) || this.montoBrutoReglaAsociada;
      const existente = Number(f.descuentoExistente) || 0;
      const nuevo = Number(f.descuentoNuevo ?? f.monto) || 0;
      this.validacionDescuentoTipoC = {
        ok: false,
        mensaje:
          filasInvalidas.length === 1
            ? `En ${fecha}: pago $${bruto.toFixed(2)}, ya descontado $${existente.toFixed(2)} + nuevo $${nuevo.toFixed(2)} supera lo disponible. Reduzca el monto, use más cuotas o revise descuentos autorizados.`
            : `En ${filasInvalidas.length} fechas el descuento supera lo disponible (ej. ${fecha}: ya descontado $${existente.toFixed(2)} + nuevo $${nuevo.toFixed(2)} sobre pago $${bruto.toFixed(2)}).`,
        montoBruto: bruto,
      };
      return false;
    }

    const bruto = this.montoBrutoReglaAsociada;
    if (!bruto || bruto <= 0) {
      this.validacionDescuentoTipoC = null;
      return true;
    }

    const montos = this.obtenerMontosCuotaDescuento();
    if (!montos.length) {
      this.validacionDescuentoTipoC = null;
      return true;
    }

    const cuotaMax = Math.max(...montos.map((m) => this.redondear2(m)));
    if (cuotaMax > bruto + 0.009) {
      const total = Number(this.formulario.montoTotalDeuda) || 0;
      const cuotasMinimas = Math.max(2, Math.ceil(total / bruto));
      let sugerencia =
        "Reduzca el monto del descuento o distribúyalo en más cuotas.";
      if (this.esDescuentosGenerales) {
        if (this.formulario.modalidadDescuento !== "Por cuota") {
          sugerencia = `Use modalidad "Por cuota" con al menos ${cuotasMinimas} cuotas, o reduzca el monto total.`;
        } else {
          sugerencia = `Cada cuota debe ser como máximo $${bruto.toFixed(2)}. Aumente las cuotas (mínimo sugerido: ${cuotasMinimas}) o reduzca el monto total.`;
        }
      }

      this.validacionDescuentoTipoC = {
        ok: false,
        mensaje: `El descuento por pago ($${cuotaMax.toFixed(
          2
        )}) no puede superar lo que se recibe ($${bruto.toFixed(
          2
        )}). ${sugerencia}`,
        cuotaMaxima: cuotaMax,
        montoBruto: bruto,
      };
      return false;
    }

    this.validacionDescuentoTipoC = {
      ok: true,
      cuotaMaxima: cuotaMax,
      montoBruto: bruto,
    };
    return true;
  }

  validarDescuentoVsFacturaExterna(): boolean {
    const total = this.redondear2(Number(this.formulario.montoTotalDeuda) || 0);
    const hayFactura = !!this.formulario.facturaProveedorId;
    const fuentes = this.fuentesPrestamoSeleccionadas;
    if (hayFactura && fuentes.length) {
      this.validacionDescuentoTipoC = {
        ok: false,
        mensaje:
          "Elija una factura pendiente o un pago programado, no ambos",
      };
      return false;
    }
    if (!hayFactura && !fuentes.length) {
      this.validacionDescuentoTipoC = {
        ok: false,
        mensaje:
          "Seleccione una factura pendiente o un pago programado al que aplicar el descuento",
      };
      return false;
    }
    if (hayFactura) {
      const saldo =
        this.facturaPendienteSeleccionada?.valorAdeudado != null
          ? this.redondear2(this.facturaPendienteSeleccionada.valorAdeudado)
          : this.redondear2(Number(this.formulario.valorAdeudadoFactura) || 0);
      if (!(total > 0.009)) {
        this.validacionDescuentoTipoC = null;
        return true;
      }
      if (saldo > 0 && total > saldo + 0.009) {
        this.validacionDescuentoTipoC = {
          ok: false,
          mensaje: `El descuento ($${total.toFixed(
            2
          )}) no puede superar el saldo de la factura ($${saldo.toFixed(2)}).`,
          cuotaMaxima: total,
          montoBruto: saldo,
        };
        return false;
      }
      this.validacionDescuentoTipoC = {
        ok: true,
        cuotaMaxima: total,
        montoBruto: saldo,
      };
      return true;
    }
    const fuente = fuentes[0];
    const disponible = this.redondear2(Number(fuente.montoDisponible) || 0);
    if (!(total > 0.009)) {
      this.validacionDescuentoTipoC = null;
      return true;
    }
    if (!fuente.montoVariable && disponible > 0 && total > disponible + 0.009) {
      this.validacionDescuentoTipoC = {
        ok: false,
        mensaje: `El descuento ($${total.toFixed(
          2
        )}) no puede superar lo disponible ($${disponible.toFixed(
          2
        )}) en ${fuente.transaccionNomina || "el pago"}.`,
        cuotaMaxima: total,
        montoBruto: disponible,
      };
      return false;
    }
    this.validacionDescuentoTipoC = {
      ok: true,
      cuotaMaxima: total,
      montoBruto: disponible,
    };
    return true;
  }

  netoLiquidarFila(fila: FilaAmortizacion): number {
    if (fila.netoProyectado != null) {
      return this.redondear2(fila.netoProyectado);
    }
    return this.redondear2(
      this.montoBrutoReglaAsociada - (Number(fila.monto) || 0)
    );
  }

  filaDescuentoExcedeBruto(fila: FilaAmortizacion): boolean {
    if (fila.descuentoValido === false) return true;
    if (fila.descuentoValido === true) return false;
    const bruto = Number(fila.montoBrutoPago) || this.montoBrutoReglaAsociada;
    if (!bruto) return false;
    return (Number(fila.monto) || 0) > bruto + 0.009;
  }

  descuentoNuevoFila(fila: FilaAmortizacion): number {
    return fila.descuentoNuevo != null ? fila.descuentoNuevo : fila.monto;
  }

  brutoFilaDescuento(fila: FilaAmortizacion): number {
    return fila.montoBrutoPago != null
      ? fila.montoBrutoPago
      : this.montoBrutoReglaAsociada;
  }

  validarAmortizacionLocal() {
    const total = Number(this.formulario.montoTotalDeuda) || 0;
    const suma = Math.round(this.sumaAmortizacion * 100) / 100;

    for (const fila of this.tablaAmortizacion) {
      if (!fila.fechaMin && !fila.fechaMax) {
        this.validacionAmortizacion = {
          ok: false,
          mensaje: `Cuota ${fila.numeroCuota}: indique la fecha de pago`,
          suma,
          pendiente: Math.max(0, total - suma),
        };
        this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
        return;
      }
      if (fila.fechaMin) {
        fila.fechaMax = fila.fechaMin;
      } else if (fila.fechaMax) {
        fila.fechaMin = fila.fechaMax;
      }
    }

    if (suma > total + 0.01) {
      this.validacionAmortizacion = {
        ok: false,
        mensaje: `La suma ($${suma}) supera el monto total ($${total})`,
        suma,
        pendiente: Math.max(0, total - suma),
      };
    } else {
      this.validacionAmortizacion = {
        ok: true,
        suma,
        pendiente: Math.max(0, total - suma),
      };
    }
    this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
    if (this.tablaAmortizacion.length) {
      this.formulario.cuotaEvento = this.tablaAmortizacion[0].monto;
    }
  }

  generarAmortizacion(forzar = false) {
    if (!this.usaAmortizacion) {
      this.tablaAmortizacion = [];
      return;
    }
    const payload = {
      ...this.formulario,
      tablaAmortizacion: forzar ? [] : this.tablaAmortizacion,
    };
    this._nominasService
      .amortizacionPrevia(payload, forzar || !this.amortizacionEditadaManual)
      .subscribe(
        (res) => {
          if (!this.amortizacionEditadaManual || forzar) {
            this.tablaAmortizacion = this.normalizarFechasAmortizacion(res.tabla);
            this.amortizacionEditadaManual = false;
          }
          this.validacionAmortizacion = res.validacion;
          this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
          this.formulario.cuotaEvento = res.cuotaEvento;
        },
        () => {}
      );
  }

  sincronizarParametroDiaMes() {
    if (this.esTipoB && this.formulario.parametro === "El dia x del mes") {
      const dia = this.formulario.diaDelMes || 1;
      this.formulario.parametro = `El dia ${dia} del mes`;
    }
  }

  cargarReglas() {
    this._nominasService.getReglasPago().subscribe(
      (res) => {
        this.reglas = res;
      },
      () => {}
    );
  }

  onTipoBeneficiarioChanged(_event?: { event?: Event }) {
    if (_event && !_event.event) return;
    const cedulaPrevia = (this.formulario.cedulaBeneficiario || "").trim();
    this.formulario.cedulaBeneficiario = "";
    this.formulario.nombreBeneficiario = "";
    this.beneficiario = null;
    this.formulario.monto = 0;
    this.reglasPagoAsociables = [];
    this.formulario.reglaPagoAsociadaId = undefined;
    this.fuentesPrestamo = [];
    this.formulario.fuentesDescuentoPrestamo = [];
    this.tablaAmortizacion = [];
    this.amortizacionEditadaManual = false;
    this.limpiarFacturaAsociada();
    this.aplicarConceptosTipoBPorBeneficiario();
    this.cedulaSeleccionadaNombre = null;
    this.cargarOpcionesBeneficiarioNombre();
    if (this.esTipoC) {
      if (this.formulario.tipoBeneficiario === "Externo") {
        this.formulario.transaccionNomina = "Descuentos";
        this.formulario.fuente = "Manual";
        this.formulario.modalidadDescuento = "Valor unico";
        this.formulario.cuotas = 1;
        this.formulario.asociarFacturaPendiente = true;
        this.formulario.reglaPagoAsociadaId = undefined;
        this.reglasPagoAsociables = [];
        this.tablaAmortizacion = [];
      } else {
        this.limpiarFacturaAsociada();
      }
      if (cedulaPrevia) {
        this.formulario.cedulaBeneficiario = cedulaPrevia;
        this.buscarBeneficiario();
      }
    }
    if (this.esTipoD) {
      this.formulario.fechaInicioCobros =
        this.formulario.fechaInicioCobros || this.formulario.fechaDesembolso || new Date();
      this.formulario.frecuenciaCobro = this.formulario.frecuenciaCobro || "Mensual";
      this.validarPrestamoTipoD();
    }
  }

  private aplicarConceptosTipoBPorBeneficiario(): void {
    if (!this.esTipoB) {
      this.actualizarOpcionesTransaccionB();
      return;
    }
    this.actualizarOpcionesTransaccionB();
    const disponibles =
      this.formulario.tipoBeneficiario === "Externo"
        ? this.transaccionesNominaBExterno
        : this.transaccionesNominaBInterno;
    const actual = (this.formulario.transaccionNomina || "").trim();
    if (disponibles.includes(actual)) return;

    this.formulario.transaccionNomina = disponibles[0] || "";
    this.actualizarOpcionesTransaccionB();
    if (this.esTransaccionBeneficiosAnuales) {
      this.formulario.frecuencia = "Anual";
      this.formulario.vigenciaRegla = "Unica vez";
      this.formulario.modalidadMonto = "Finito";
      this.formulario.cuotas = 1;
      this.formulario.parametro = this.parametrosAnualB[0];
      this.asegurarFechaReferenciaTipoB();
    } else {
      this.formulario.frecuencia = "Mensual";
      this.formulario.parametro = "El dia x del mes";
      this.formulario.diaDelMes = this.formulario.diaDelMes || 1;
      this.formulario.vigenciaRegla = "Indefinido";
      this.formulario.modalidadMonto = "Periodico";
    }
    this.actualizarParametrosPorFrecuencia();
    this.amortizacionEditadaManual = false;
    this.generarAmortizacion(true);
  }

  etiquetaReglaAsociable(regla: ReglaPagoNomina): string {
    return `${regla.transaccionNomina} — ${regla.frecuencia} $${Number(
      regla.monto || 0
    ).toFixed(2)} (${regla.parametro || ""})`;
  }

  mapearReglasAsociables(reglas: ReglaPagoNomina[]): ReglaPagoAsociable[] {
    return reglas.map((r) => ({
      ...r,
      etiquetaDisplay: this.etiquetaReglaAsociable(r),
    }));
  }

  cargarReglasPagoAsociables() {
    const doc = (this.formulario.cedulaBeneficiario || "").trim();
    if (!doc || !this.esTipoC) {
      this.reglasPagoAsociables = [];
      return;
    }
    this._nominasService.getReglasPagoAsociables(doc).subscribe(
      (res) => {
        this.reglasPagoAsociables = this.mapearReglasAsociables(res);
        const idSel = this.formulario.reglaPagoAsociadaId
          ? String(this.formulario.reglaPagoAsociadaId)
          : "";
        if (
          idSel &&
          !res.find((r) => String(r._id) === idSel)
        ) {
          this.formulario.reglaPagoAsociadaId = undefined;
        }
      },
      () => {
        this.reglasPagoAsociables = [];
      }
    );
  }

  etiquetaFuentePrestamo(regla: ReglaPagoNomina): string {
    const monto = regla.montoVariable
      ? "variable"
      : `$${(Number(regla.monto) || 0).toFixed(2)}`;
    return `${regla.transaccionNomina} — ${regla.frecuencia} ${monto}`;
  }

  private mapearFuenteDesdeRegla(
    regla: ReglaPagoNomina,
    guardada?: FuenteDescuentoPrestamo
  ): FuenteDescuentoPrestamo {
    return {
      reglaPagoId: String(regla._id || ""),
      transaccionNomina: regla.transaccionNomina,
      frecuencia: regla.frecuencia,
      parametro: regla.parametro,
      tipoRegla: regla.tipoRegla,
      montoVariable: !!regla.montoVariable,
      montoPago: Number(regla.monto) || 0,
      monto: guardada ? Number(guardada.monto) || 0 : 0,
      seleccionado: guardada
        ? guardada.seleccionado === true || (Number(guardada.monto) || 0) > 0
        : false,
      etiquetaDisplay: this.etiquetaFuentePrestamo(regla),
    };
  }

  sincronizarFuentesPrestamoEnFormulario() {
    this.formulario.fuentesDescuentoPrestamo = this.fuentesPrestamo.map((f) => ({
      reglaPagoId: f.reglaPagoId,
      transaccionNomina: f.transaccionNomina,
      frecuencia: f.frecuencia,
      parametro: f.parametro,
      tipoRegla: f.tipoRegla,
      montoVariable: f.montoVariable,
      montoPago: f.montoPago,
      monto: Number(f.monto) || 0,
      seleccionado: !!f.seleccionado && (Number(f.monto) || 0) > 0,
      eventoPagoId: f.eventoPagoId,
      fechaEvento: f.fechaEvento,
      montoDisponible: f.montoDisponible,
      montoDescuentoExistente: f.montoDescuentoExistente,
    }));
    this.formulario.cuotaEvento = this.sumaCuotasPrestamo;
    this.formulario.montoInteres = this.montoInteresCalculado;
    this.formulario.montoTotalDeuda = this.totalPrestamoCalculado;
    this.formulario.monto = this.totalPrestamoCalculado;
    this.formulario.saldoPendientePrestamo =
      this.formulario.saldoPendientePrestamo != null &&
      this.formulario.estadoRegla === "Autorizada"
        ? this.formulario.saldoPendientePrestamo
        : this.totalPrestamoCalculado;
    this.validarPrestamoTipoD();
  }

  cargarFuentesPrestamo() {
    const doc = (this.formulario.cedulaBeneficiario || "").trim();
    if (!doc || !this.esTipoD || this.esPrestamoExterno) {
      this.fuentesPrestamo = [];
      return;
    }
    if (this.esAnticipo) {
      this.cargarEventosAnticipo();
      return;
    }
    this._nominasService.getReglasPagoAsociablesPrestamo(doc).subscribe(
      (res) => {
        const guardadas = this.formulario.fuentesDescuentoPrestamo || [];
        this.fuentesPrestamo = (res || []).map((regla) => {
          const previa = guardadas.find(
            (f) => String(f.reglaPagoId) === String(regla._id)
          );
          return this.mapearFuenteDesdeRegla(regla, previa);
        });
        for (const guardada of guardadas) {
          if (
            this.fuentesPrestamo.some(
              (f) => String(f.reglaPagoId) === String(guardada.reglaPagoId)
            )
          ) {
            continue;
          }
          this.fuentesPrestamo.push({
            ...guardada,
            etiquetaDisplay: `${guardada.transaccionNomina || "Pago"} — ${
              guardada.frecuencia || ""
            }`,
          });
        }
        this.sincronizarFuentesPrestamoEnFormulario();
        this.ajustarFechaInicioCuotasPrestamo();
      },
      () => {
        this.fuentesPrestamo = [...(this.formulario.fuentesDescuentoPrestamo || [])];
        this.sincronizarFuentesPrestamoEnFormulario();
      }
    );
  }

  cargarEventosAnticipo() {
    const doc = (this.formulario.cedulaBeneficiario || "").trim();
    if (!doc) {
      this.fuentesPrestamo = [];
      this.mensajeAjusteFechaCobroAnticipo = "";
      return;
    }
    const fechaCobro =
      fechaCalendarioParam(this.formulario.fechaInicioCobros) ||
      fechaCalendarioParam(new Date());
    this._nominasService
      .getEventosAnticipo(doc, fechaCobro, false, this.formulario._id)
      .subscribe(
      (res) => {
        const guardadas = this.formulario.fuentesDescuentoPrestamo || [];
        this.fuentesPrestamo = (res || []).map((ev) => {
          const previa = guardadas.find(
            (f) =>
              String(f.eventoPagoId || "") === String(ev.eventoPagoId || "")
          );
          const disponible = Number(ev.montoDisponible);
          const montoPrev = previa ? Number(previa.monto) || 0 : 0;
          return {
            reglaPagoId: String(ev.reglaPagoId || ""),
            eventoPagoId: ev.eventoPagoId ? String(ev.eventoPagoId) : undefined,
            transaccionNomina: ev.transaccionNomina,
            frecuencia: ev.frecuencia,
            parametro: ev.parametro,
            tipoRegla: ev.tipoRegla,
            montoVariable: !!ev.montoVariable,
            montoPago: Number(ev.montoPago) || 0,
            montoDescuentoExistente: Number(ev.montoDescuentoExistente) || 0,
            montoDisponible: isNaN(disponible) ? undefined : disponible,
            fechaEvento: ev.fechaEvento
              ? (fechaCalendarioLocal(ev.fechaEvento) as Date)
              : ev.fechaEvento,
            monto: previa && previa.seleccionado ? montoPrev : 0,
            seleccionado: !!(previa && previa.seleccionado && montoPrev > 0),
            etiquetaDisplay: ev.etiquetaDisplay,
            numeroCuota: ev.numeroCuota,
            totalCuotas: ev.totalCuotas,
          };
        });
        const habiaSeleccion = this.fuentesPrestamo.some((f) => f.seleccionado);
        if (this.ajustarSeleccionAnticipoPorFecha || !habiaSeleccion) {
          this.seleccionarFuenteAnticipoMasCercana();
        } else {
          this.mensajeAjusteFechaCobroAnticipo = "";
          this.sincronizarFuentesPrestamoEnFormulario();
        }
        this.ajustarSeleccionAnticipoPorFecha = false;
      },
      () => {
        this.fuentesPrestamo = [...(this.formulario.fuentesDescuentoPrestamo || [])];
        this.sincronizarFuentesPrestamoEnFormulario();
        this.ajustarSeleccionAnticipoPorFecha = false;
      }
    );
  }

  onFechaCobroAnticipoChanged(event?: { event?: Event; value?: Date }) {
    if (event && event.event === undefined) return;
    this.ajustarSeleccionAnticipoPorFecha = true;
    this.cargarEventosAnticipo();
  }

  onFechaInicioCuotasPrestamoChanged(event?: { event?: Event; value?: Date }) {
    if (event && event.event === undefined) return;
    this.ajustarFechaInicioCuotasPrestamo();
  }

  private ajustarFechaInicioCuotasPrestamo() {
    const doc = (this.formulario.cedulaBeneficiario || "").trim();
    if (!doc) {
      this.mensajeAjusteFechaCobroAnticipo = "";
      this.generarTablaPrestamo(true);
      return;
    }
    const fechaElegida = fechaCalendarioLocal(
      this.formulario.fechaInicioCobros
    ) as Date | null;
    const fechaCobro =
      fechaCalendarioParam(fechaElegida) || fechaCalendarioParam(new Date());
    this._nominasService
      .getEventosAnticipo(doc, fechaCobro, false, this.formulario._id)
      .subscribe(
      (res) => {
        const snapped = this.elegirPagoMasCercanoDesde(res || [], fechaElegida);
        if (
          snapped?.fecha &&
          fechaElegida &&
          snapped.fecha.getTime() !== fechaElegida.getTime()
        ) {
          this.formulario.fechaInicioCobros = snapped.fecha;
          this.mensajeAjusteFechaCobroAnticipo = `El ${formatoFechaCalendarioNomina(
            fechaElegida
          )} no hay pago de nómina. El cobro de cuotas inicia el ${formatoFechaCalendarioNomina(
            snapped.fecha
          )} (${snapped.transaccionNomina}).`;
        } else {
          this.mensajeAjusteFechaCobroAnticipo = "";
        }
        this.generarTablaPrestamo(true);
      },
      () => {
        this.generarTablaPrestamo(true);
      }
    );
  }

  private elegirPagoMasCercanoDesde(
    eventos: FuenteDescuentoPrestamo[],
    fechaElegida: Date | null
  ): { fecha: Date; transaccionNomina: string } | null {
    const objetivo =
      this.msFechaEvento(fechaElegida) ?? this.msFechaEvento(new Date());
    if (objetivo == null || !eventos.length) return null;
    const conFecha = eventos.filter(
      (f) => this.msFechaEvento(f.fechaEvento) != null
    );
    const desdeFecha = conFecha.filter((f) => {
      const t = this.msFechaEvento(f.fechaEvento);
      return t != null && t >= objetivo;
    });
    const candidatas = (desdeFecha.length ? desdeFecha : conFecha).slice();
    const nominas = candidatas.filter((f) => this.esFuenteAsignacionNomina(f));
    const pool = nominas.length ? nominas : candidatas;
    pool.sort((a, b) => {
      const ta = this.msFechaEvento(a.fechaEvento) || 0;
      const tb = this.msFechaEvento(b.fechaEvento) || 0;
      return ta - tb;
    });
    const mejor = pool[0];
    const fecha = fechaCalendarioLocal(mejor?.fechaEvento) as Date | null;
    if (!fecha) return null;
    return {
      fecha,
      transaccionNomina: mejor.transaccionNomina || "nómina",
    };
  }

  private msFechaEvento(valor?: Date | string | null): number | null {
    const d = fechaCalendarioLocal(valor);
    if (!d || isNaN(d.getTime())) return null;
    return d.getTime();
  }

  private esFuenteAsignacionNomina(fuente: FuenteDescuentoPrestamo): boolean {
    const t = (fuente.transaccionNomina || "").toLowerCase();
    return t.includes("asignacion");
  }

  private seleccionarFuenteAnticipoMasCercana() {
    const objetivo =
      this.msFechaEvento(this.formulario.fechaInicioCobros) ??
      this.msFechaEvento(new Date());
    if (objetivo == null || !this.fuentesPrestamo.length) {
      this.mensajeAjusteFechaCobroAnticipo = "";
      this.sincronizarFuentesPrestamoEnFormulario();
      return;
    }
    const fechaElegida = fechaCalendarioLocal(
      this.formulario.fechaInicioCobros
    ) as Date | null;
    const conFecha = this.fuentesPrestamo.filter(
      (f) => this.msFechaEvento(f.fechaEvento) != null
    );
    const desdeFecha = conFecha.filter((f) => {
      const t = this.msFechaEvento(f.fechaEvento);
      return t != null && t >= objetivo;
    });
    const candidatas = (desdeFecha.length ? desdeFecha : conFecha).slice();
    const nominas = candidatas.filter((f) => this.esFuenteAsignacionNomina(f));
    const pool = nominas.length ? nominas : candidatas;
    pool.sort((a, b) => {
      const ta = this.msFechaEvento(a.fechaEvento) || 0;
      const tb = this.msFechaEvento(b.fechaEvento) || 0;
      return ta - tb;
    });
    const mejor = pool[0];
    if (!mejor) {
      this.mensajeAjusteFechaCobroAnticipo = "";
      this.sincronizarFuentesPrestamoEnFormulario();
      return;
    }
    mejor.seleccionado = true;
    this.seleccionarFuenteAnticipo(mejor);
    const fechaEvento = fechaCalendarioLocal(mejor.fechaEvento) as Date | null;
    if (
      fechaEvento &&
      fechaElegida &&
      fechaEvento.getTime() !== fechaElegida.getTime()
    ) {
      this.formulario.fechaInicioCobros = fechaEvento;
      this.mensajeAjusteFechaCobroAnticipo = `El ${formatoFechaCalendarioNomina(
        fechaElegida
      )} no hay pago de nómina. El cobro quedó en el más cercano: ${formatoFechaCalendarioNomina(
        fechaEvento
      )} (${mejor.transaccionNomina}).`;
    } else {
      this.mensajeAjusteFechaCobroAnticipo = "";
    }
  }

  seleccionarFuenteAnticipo(
    fuente: FuenteDescuentoPrestamo,
    event?: { event?: Event }
  ) {
    if (event && !event.event) return;
    for (const f of this.fuentesPrestamo) {
      if (f === fuente) continue;
      f.seleccionado = false;
      f.monto = 0;
    }
    if (fuente.seleccionado && this.esAnticipoAFactura) {
      // Factura o pago, no ambos.
      this.formulario.facturaProveedorId = undefined;
      this.formulario.nFacturaProveedor = "";
      this.formulario.nSolicitudFactura = undefined;
      this.formulario.valorAdeudadoFactura = undefined;
      this.formulario.asociarFacturaPendiente = false;
      this.facturaPendienteSeleccionada = null;
    }
    if (fuente.seleccionado) {
      const max = fuente.montoVariable
        ? Number(fuente.montoDisponible) || 0
        : Number(fuente.montoDisponible) || 0;
      let monto = Number(fuente.monto) || this.montoPrestadoForm || 0;
      if (!(monto > 0) && max > 0) {
        monto = max;
      }
      if (!fuente.montoVariable && max > 0 && monto > max + 0.01) {
        monto = max;
      }
      fuente.monto = monto;
      this.formulario.montoPrestado = monto;
      if (fuente.fechaEvento) {
        this.formulario.fechaInicioCobros = fechaCalendarioLocal(
          fuente.fechaEvento
        ) as Date;
      }
    } else {
      this.formulario.montoPrestado = 0;
    }
    this.sincronizarFuentesPrestamoEnFormulario();
  }

  onMontoAnticipoChanged(
    fuente: FuenteDescuentoPrestamo,
    event?: { event?: Event }
  ) {
    if (event && !event.event) return;
    if (!fuente.seleccionado) return;
    const max = Number(fuente.montoDisponible);
    if (!fuente.montoVariable && max > 0 && Number(fuente.monto) > max + 0.01) {
      fuente.monto = max;
    }
    this.formulario.montoPrestado = Number(fuente.monto) || 0;
    this.sincronizarFuentesPrestamoEnFormulario();
  }

  sincronizarFuentesDescuentoC() {
    this.formulario.fuentesDescuentoPrestamo = this.fuentesPrestamo.map((f) => ({
      reglaPagoId: f.reglaPagoId,
      transaccionNomina: f.transaccionNomina,
      frecuencia: f.frecuencia,
      parametro: f.parametro,
      tipoRegla: f.tipoRegla,
      montoVariable: f.montoVariable,
      montoPago: f.montoPago,
      monto: Number(f.monto) || 0,
      seleccionado: !!f.seleccionado && (Number(f.monto) || 0) > 0,
      eventoPagoId: f.eventoPagoId,
      fechaEvento: f.fechaEvento,
      montoDisponible: f.montoDisponible,
      montoDescuentoExistente: f.montoDescuentoExistente,
    }));
    this.validarDescuentoVsFacturaExterna();
  }

  cargarEventosDescuentoExterno() {
    const doc = (this.formulario.cedulaBeneficiario || "").trim();
    if (!this.esExternoDescuentosC) {
      return;
    }
    if (!doc) {
      this.fuentesPrestamo = [];
      return;
    }
    const fechaCobro =
      fechaCalendarioParam(this.formulario.fechaInicioCobros) ||
      fechaCalendarioParam(new Date());
    this._nominasService
      .getEventosAnticipo(doc, fechaCobro, false, this.formulario._id)
      .subscribe(
      (res) => {
        const guardadas = this.formulario.fuentesDescuentoPrestamo || [];
        this.fuentesPrestamo = (res || []).map((ev) => {
          const previa = guardadas.find(
            (f) =>
              String(f.eventoPagoId || "") === String(ev.eventoPagoId || "")
          );
          const disponible = Number(ev.montoDisponible);
          const montoPrev = previa ? Number(previa.monto) || 0 : 0;
          return {
            reglaPagoId: String(ev.reglaPagoId || ""),
            eventoPagoId: ev.eventoPagoId ? String(ev.eventoPagoId) : undefined,
            transaccionNomina: ev.transaccionNomina,
            frecuencia: ev.frecuencia,
            parametro: ev.parametro,
            tipoRegla: ev.tipoRegla,
            montoVariable: !!ev.montoVariable,
            montoPago: Number(ev.montoPago) || 0,
            montoDescuentoExistente: Number(ev.montoDescuentoExistente) || 0,
            montoDisponible: isNaN(disponible) ? undefined : disponible,
            fechaEvento: ev.fechaEvento
              ? (fechaCalendarioLocal(ev.fechaEvento) as Date)
              : ev.fechaEvento,
            monto: previa && previa.seleccionado ? montoPrev : 0,
            seleccionado: !!(previa && previa.seleccionado && montoPrev > 0),
            etiquetaDisplay: ev.etiquetaDisplay,
            numeroCuota: ev.numeroCuota,
            totalCuotas: ev.totalCuotas,
          };
        });
        if (this.formulario.facturaProveedorId) {
          for (const f of this.fuentesPrestamo) {
            f.seleccionado = false;
            f.monto = 0;
          }
        }
        this.sincronizarFuentesDescuentoC();
      },
      (err) => {
        this.fuentesPrestamo = [
          ...(this.formulario.fuentesDescuentoPrestamo || []),
        ];
        this.sincronizarFuentesDescuentoC();
        mostrarErrorNominaApi(
          "Error",
          err,
          "No se pudieron cargar los pagos programados del beneficiario"
        );
      }
    );
  }

  seleccionarFuenteDescuentoC(
    fuente: FuenteDescuentoPrestamo,
    event?: { event?: Event }
  ) {
    if (event && !event.event) return;
    for (const f of this.fuentesPrestamo) {
      if (f === fuente) continue;
      f.seleccionado = false;
      f.monto = 0;
    }
    if (fuente.seleccionado) {
      this.formulario.facturaProveedorId = undefined;
      this.formulario.nFacturaProveedor = "";
      this.formulario.nSolicitudFactura = undefined;
      this.formulario.valorAdeudadoFactura = undefined;
      this.facturaPendienteSeleccionada = null;
      this.formulario.asociarFacturaPendiente = false;
      const max = Number(fuente.montoDisponible) || 0;
      let monto = Number(fuente.monto) || Number(this.formulario.montoTotalDeuda) || 0;
      if (!(monto > 0) && max > 0) {
        monto = max;
        this.formulario.montoTotalDeuda = monto;
        this.formulario.monto = monto;
        this.formulario.cuotaEvento = monto;
      }
      if (!fuente.montoVariable && max > 0 && monto > max + 0.01) {
        monto = max;
        this.formulario.montoTotalDeuda = monto;
        this.formulario.monto = monto;
        this.formulario.cuotaEvento = monto;
      }
      fuente.monto = monto;
    }
    this.sincronizarFuentesDescuentoC();
  }

  onMontoDescuentoEventoCChanged(
    fuente: FuenteDescuentoPrestamo,
    event?: { event?: Event }
  ) {
    if (event && !event.event) return;
    if (!fuente.seleccionado) return;
    const max = Number(fuente.montoDisponible);
    if (!fuente.montoVariable && max > 0 && Number(fuente.monto) > max + 0.01) {
      fuente.monto = max;
    }
    const monto = Number(fuente.monto) || 0;
    this.formulario.montoTotalDeuda = monto;
    this.formulario.monto = monto;
    this.formulario.cuotaEvento = monto;
    this.sincronizarFuentesDescuentoC();
  }

  onDatosPrestamoChanged() {
    if (this.esAnticipo) {
      const fuente = this.fuentesPrestamo.find((f) => f.seleccionado);
      if (fuente) {
        const max = Number(fuente.montoDisponible);
        if (
          !fuente.montoVariable &&
          max > 0 &&
          this.montoPrestadoForm > max + 0.01
        ) {
          this.formulario.montoPrestado = max;
        }
        fuente.monto = this.montoPrestadoForm;
      }
    }
    this.formulario.montoInteres = this.montoInteresCalculado;
    this.formulario.montoTotalDeuda = this.totalPrestamoCalculado;
    this.formulario.monto = this.totalPrestamoCalculado;
    if (this.formulario.fechaDesembolso) {
      this.formulario.fechaInicioPagos = this.formulario.fechaDesembolso;
    }
    if (this.esPrestamoExterno && this.amortizacionEditadaManual) {
      this.recalcularSaldosCobrosExternos();
      this.validarPrestamoTipoD();
      return;
    }
    this.sincronizarFuentesPrestamoEnFormulario();
    if (this.esAnticipo) {
      return;
    }
    this.generarTablaPrestamo(true);
  }

  onPlanCobroChanged() {
    this.amortizacionEditadaManual = false;
    this.generarTablaPrestamo(true);
  }

  onFilaCobroChanged(event?: { event?: Event }) {
    if (event && !event.event) return;
    this.amortizacionEditadaManual = true;
    this.recalcularSaldosCobrosExternos();
    this.validarPrestamoTipoD(true);
  }

  onFilaCuotaPrestamoInternoChanged(event?: { event?: Event }) {
    if (event && !event.event) return;
    this.amortizacionEditadaManual = true;
    this.recalcularSaldosPrestamoInterno();
    this.validarPrestamoTipoD(true);
  }

  recalcularSaldosCobrosExternos() {
    let acumulado = 0;
    const total = this.totalPrestamoCalculado;
    this.tablaAmortizacion.forEach((fila, i) => {
      fila.numeroCuota = i + 1;
      fila.monto = Math.round((Number(fila.monto) || 0) * 100) / 100;
      fila.fechaMax = fila.fechaMin || fila.fechaMax;
      acumulado = Math.round((acumulado + fila.monto) * 100) / 100;
      fila.saldoDespues = Math.round(Math.max(0, total - acumulado) * 100) / 100;
    });
    this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
    this.formulario.cuotas =
      this.tablaAmortizacion.length || this.formulario.cuotas;
    this.formulario.cuotaEvento = this.sumaCuotasPrestamo;
  }

  recalcularSaldosPrestamoInterno() {
    let acumulado = 0;
    const total = this.totalPrestamoCalculado;
    this.tablaAmortizacion.forEach((fila, i) => {
      fila.numeroCuota = i + 1;
      let monto = Math.round((Number(fila.monto) || 0) * 100) / 100;
      const bruto = Number(fila.montoBrutoPago);
      const descC = Number(fila.descuentoExistente) || 0;
      if (bruto > 0) {
        const max = Math.round(Math.max(0, bruto - descC) * 100) / 100;
        if (monto > max + 0.01) {
          monto = max;
        }
        fila.netoProyectado =
          Math.round(Math.max(0, bruto - descC - monto) * 100) / 100;
        fila.descuentoValido = bruto - descC - monto >= -0.009;
      }
      fila.monto = monto;
      fila.descuentoNuevo = monto;
      fila.fechaMax = fila.fechaMin || fila.fechaMax;
      acumulado = Math.round((acumulado + monto) * 100) / 100;
      fila.saldoDespues = Math.round(Math.max(0, total - acumulado) * 100) / 100;
    });
    this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
    this.formulario.cuotas =
      this.tablaAmortizacion.length || this.formulario.cuotas;
  }

  onFuentePrestamoChanged(event?: { event?: Event }) {
    if (event && !event.event) return;
    this.sincronizarFuentesPrestamoEnFormulario();
    this.generarTablaPrestamo(true);
  }

  seleccionarTodasFuentesPrestamo(seleccionar: boolean) {
    for (const fuente of this.fuentesPrestamo) {
      fuente.seleccionado = seleccionar;
    }
    this.onFuentePrestamoChanged();
  }

  validarPrestamoTipoD(paraGuardar = false): boolean {
    if (!this.esTipoD) {
      this.validacionPrestamoTipoD = null;
      return true;
    }
    if (!(this.montoPrestadoForm > 0)) {
      this.validacionPrestamoTipoD = {
        ok: false,
        mensaje: this.esAnticipo
          ? "Indique el valor del anticipo"
          : "Indique el valor prestado",
      };
      return false;
    }
    if (!this.formulario.fechaDesembolso) {
      this.validacionPrestamoTipoD = {
        ok: false,
        mensaje: this.esAnticipo
          ? "Indique la fecha de desembolso del anticipo"
          : "Indique la fecha de desembolso del préstamo",
      };
      return false;
    }
    if (this.esAnticipoAFactura) {
      const adeudado = Number(this.formulario.valorAdeudadoFactura) || 0;
      if (adeudado > 0 && this.montoPrestadoForm > adeudado + 0.01) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: `El anticipo ($${this.montoPrestadoForm.toFixed(
            2
          )}) no puede superar el saldo de la factura ($${adeudado.toFixed(2)})`,
        };
        return false;
      }
      this.validacionPrestamoTipoD = { ok: true };
      return true;
    }
    if (this.esAnticipo) {
      if (!this.formulario.fechaInicioCobros) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: "Indique la fecha de cobro del anticipo",
        };
        return false;
      }
      const fuentes = this.fuentesPrestamoSeleccionadas;
      if (fuentes.length !== 1) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: "Seleccione un solo evento de pago para descontar el anticipo",
        };
        return false;
      }
      const fuente = fuentes[0];
      if (!fuente.eventoPagoId) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: "El evento elegido ya no está disponible. Vuelva a buscar el beneficiario",
        };
        return false;
      }
      const disponible = Number(fuente.montoDisponible);
      const monto = Number(fuente.monto) || 0;
      if (!fuente.montoVariable && disponible > 0 && monto > disponible + 0.01) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: `El anticipo ($${monto.toFixed(
            2
          )}) no puede superar lo disponible ($${disponible.toFixed(2)})`,
        };
        return false;
      }
      this.validacionPrestamoTipoD = { ok: true };
      return true;
    }
    if (this.esPrestamoExterno) {
      if (!this.formulario.fechaInicioCobros) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: "Indique la fecha del primer cobro",
        };
        return false;
      }
      if (!(Number(this.formulario.cuotas) > 0)) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: "Indique el número de cuotas de cobro",
        };
        return false;
      }
      if (!this.tablaAmortizacion.length) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: "Genere las fechas de cobro que cubran el valor del préstamo",
        };
        return false;
      }
      for (const fila of this.tablaAmortizacion) {
        if (!(Number(fila.monto) > 0.009) || !fila.fechaMin) {
          this.validacionPrestamoTipoD = {
            ok: false,
            mensaje: "Cada cuota de cobro debe tener fecha y un valor mayor a cero",
          };
          return false;
        }
      }
      const diferencia = Math.abs(
        this.sumaCuotasPrestamo - this.totalPrestamoCalculado
      );
      if (diferencia > 0.05) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: `La suma de cobros ($${this.sumaCuotasPrestamo.toFixed(
            2
          )}) debe cubrir el préstamo ($${this.totalPrestamoCalculado.toFixed(
            2
          )})`,
        };
        return false;
      }
      this.validacionPrestamoTipoD = { ok: true };
      return true;
    }
    if (!this.fuentesPrestamoSeleccionadas.length) {
      this.validacionPrestamoTipoD = {
        ok: false,
        mensaje:
          "Seleccione al menos un tipo de pago y coloque la cuota referencial a descontar",
      };
      return false;
    }
    if (!this.formulario.fechaInicioCobros) {
      this.validacionPrestamoTipoD = {
        ok: false,
        mensaje: "Indique la fecha de inicio de cobro de las cuotas",
      };
      return false;
    }
    for (const fuente of this.fuentesPrestamoSeleccionadas) {
      const bruto = Number(fuente.montoPago) || 0;
      const cuota = Number(fuente.monto) || 0;
      if (!fuente.montoVariable && bruto > 0 && cuota > bruto + 0.009) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: `La cuota de ${fuente.transaccionNomina} ($${cuota.toFixed(
            2
          )}) no puede superar el pago ($${bruto.toFixed(2)})`,
        };
        return false;
      }
    }
    if (paraGuardar || this.tablaAmortizacion.length) {
      return this.validarCuadroCuotasPrestamoInterno();
    }
    this.validacionPrestamoTipoD = { ok: true };
    return true;
  }

  private validarCuadroCuotasPrestamoInterno(): boolean {
    if (!this.tablaAmortizacion.length) {
      this.validacionPrestamoTipoD = {
        ok: false,
        mensaje:
          "Genere las cuotas proyectadas y ajuste los valores hasta cubrir el total del préstamo",
      };
      return false;
    }
    for (const fila of this.tablaAmortizacion) {
      const monto = this.descuentoNuevoFila(fila);
      if (!(monto > 0.009)) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: `La cuota ${fila.numeroCuota} debe ser mayor a cero`,
        };
        return false;
      }
      const bruto = Number(fila.montoBrutoPago);
      const descC = Number(fila.descuentoExistente) || 0;
      if (bruto > 0 && monto > bruto - descC + 0.01) {
        this.validacionPrestamoTipoD = {
          ok: false,
          mensaje: `La cuota ${fila.numeroCuota} ($${monto.toFixed(
            2
          )}) no puede superar lo disponible en ese pago ($${(
            bruto - descC
          ).toFixed(2)})`,
        };
        return false;
      }
    }
    const diferencia = Math.abs(
      this.sumaCuotasTablaPrestamo - this.totalPrestamoCalculado
    );
    if (diferencia > 0.05) {
      this.validacionPrestamoTipoD = {
        ok: false,
        mensaje: `La suma de cuotas ($${this.sumaCuotasTablaPrestamo.toFixed(
          2
        )}) debe cubrir el préstamo ($${this.totalPrestamoCalculado.toFixed(
          2
        )})`,
      };
      return false;
    }
    this.validacionPrestamoTipoD = { ok: true };
    return true;
  }

  generarTablaPrestamo(forzar = false) {
    if (!this.esTipoD || this.esAnticipo) {
      if (this.esAnticipo) {
        this.sincronizarFuentesPrestamoEnFormulario();
      }
      return;
    }
    if (this.esPrestamoExterno) {
      if (
        !(this.montoPrestadoForm > 0) ||
        !this.formulario.fechaDesembolso ||
        !this.formulario.fechaInicioCobros
      ) {
        if (forzar) this.tablaAmortizacion = [];
        return;
      }
      this._nominasService.prestamoPrevia(this.formulario).subscribe(
        (res) => {
          this.tablaAmortizacion = this.normalizarFechasAmortizacion(
            res.tabla || []
          );
          this.formulario.cuotaEvento = res.cuotaEvento;
          this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
          this.amortizacionEditadaManual = false;
          this.recalcularSaldosCobrosExternos();
          this.validarPrestamoTipoD();
        },
        () => {}
      );
      return;
    }
    this.sincronizarFuentesPrestamoEnFormulario();
    if (this.amortizacionEditadaManual && !forzar) {
      this.recalcularSaldosPrestamoInterno();
      this.validarPrestamoTipoD(true);
      return;
    }
    if (!this.validarPrestamoTipoD(false)) {
      if (forzar) this.tablaAmortizacion = [];
      return;
    }
    this._nominasService.prestamoPrevia(this.formulario).subscribe(
      (res) => {
        this.tablaAmortizacion = this.normalizarFechasAmortizacion(res.tabla || []);
        this.formulario.cuotaEvento = res.cuotaEvento;
        this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
        this.amortizacionEditadaManual = false;
        this.eventosNominaPorCrear = res.eventosNominaPorCrear || 0;
        this.mensajeEventosNominaPrestamo = res.mensajeEventosNomina || "";
        if (res.validacionDescuento && !res.validacionDescuento.ok) {
          this.validacionPrestamoTipoD = res.validacionDescuento;
        } else {
          this.validarPrestamoTipoD(true);
        }
      },
      () => {}
    );
  }

  onReglaAsociadaSeleccionChanged(event?: { value?: string; event?: Event }) {
    if (event && !event.event) return;
    this.onReglaAsociadaChanged();
  }

  onReglaAsociadaChanged() {
    const regla = this.reglaPagoAsociadaSeleccionada;
    if (regla) {
      this.formulario.frecuencia = regla.frecuencia;
      this.formulario.parametro = regla.parametro;
      if (!this.formulario.centroCosto?.trim() && regla.centroCosto) {
        this.formulario.centroCosto = regla.centroCosto;
      }
    }
    this.generarTablaDescuento(true);
  }

  onConceptoDescuentoChanged() {
    if (!this.esConceptoOtros) {
      this.conceptoDescuentoOtro = "";
    }
  }

  private sincronizarConceptoDescuentoDesdeValorGuardado(
    valor?: string | null
  ) {
    const guardado = (valor || "").trim();
    if (this.conceptosDescuento.includes(guardado)) {
      this.formulario.conceptoDescuento = guardado;
      this.conceptoDescuentoOtro = "";
      return;
    }
    if (guardado.startsWith(this.prefijoConceptoOtros)) {
      this.formulario.conceptoDescuento = "Otros";
      this.conceptoDescuentoOtro = guardado
        .slice(this.prefijoConceptoOtros.length)
        .trim();
      return;
    }
    this.conceptoDescuentoOtro = "";
  }

  private prepararConceptoDescuentoParaGuardar() {
    if (!this.esDescuentosGenerales || !this.esConceptoOtros) return;
    const detalle = this.conceptoDescuentoOtro.trim();
    if (!detalle) {
      this.formulario.conceptoDescuento = "Otros";
      return;
    }
    const nuevoConcepto = detalle;
    if (!this.conceptosDescuento.includes(nuevoConcepto)) {
      const otrosIndex = this.conceptosDescuento.indexOf("Otros");
      this.conceptosDescuento.splice(
        otrosIndex >= 0 ? otrosIndex : this.conceptosDescuento.length,
        0,
        nuevoConcepto
      );
    }
    this.formulario.conceptoDescuento = nuevoConcepto;
  }

  private prepararConceptoExternoParaGuardar() {
    if (!this.esExternoTipoB || !this.esConceptoExternoOtro) return;
    const detalle = this.conceptoExternoOtro.trim().replace(/\s+/g, " ");
    if (!detalle) {
      this.formulario.transaccionNomina = this.opcionTransaccionExternaOtro;
      return;
    }
    const clave = detalle.toLowerCase();
    if (
      clave === this.opcionTransaccionExternaOtro.toLowerCase() ||
      clave === this.transaccionExternaFija.toLowerCase()
    ) {
      this.formulario.transaccionNomina = this.transaccionExternaFija;
      this.conceptoExternoOtro = "";
      return;
    }
    const existente = this.conceptosExternosCatalogo.find(
      (concepto) => (concepto || "").trim().toLowerCase() === clave
    );
    const nombreFinal = existente || detalle;
    if (!this.conceptosExternosCatalogo.includes(nombreFinal)) {
      this.conceptosExternosCatalogo = [
        ...this.conceptosExternosCatalogo,
        nombreFinal,
      ];
    }
    this.formulario.transaccionNomina = nombreFinal;
    this.conceptoExternoOtro = "";
    this.actualizarOpcionesTransaccionB();
  }

  onTransaccionTipoCChanged() {
    if (this.esDescuentosGenerales) {
      this.formulario.fuente = "Manual";
      this.formulario.modalidadDescuento =
        this.formulario.modalidadDescuento || "Valor unico";
      this.formulario.conceptoDescuento =
        this.formulario.conceptoDescuento || this.conceptosDescuento[0];
      this.formulario.semanaAplicacion =
        this.formulario.semanaAplicacion || "Esta semana";
      this.formulario.cuotas = 1;
      this.tablaAmortizacion = [];
      if (this.esExternoDescuentosC) {
        this.formulario.asociarFacturaPendiente = true;
        this.formulario.reglaPagoAsociadaId = undefined;
        this.cargarFacturasPendientes();
        this.cargarEventosDescuentoExterno();
      }
    } else if (this.esSeguridadSocial) {
      this.formulario.tipoBeneficiario = "Interno";
      this.formulario.fuente = "TMS";
      this.formulario.cuotas = this.cuotasSegSocial;
      this.limpiarFacturaAsociada();
      if (!this.formulario.fechaInicioPagos) {
        this.formulario.fechaInicioPagos = new Date();
      }
      this.aplicarMontoSegSocialDesdeTms();
    }
    this.generarTablaDescuento(true);
  }

  onModalidadDescuentoChanged() {
    if (this.formulario.modalidadDescuento === "Valor unico") {
      this.formulario.cuotas = 1;
    } else if (!this.formulario.cuotas || this.formulario.cuotas < 2) {
      this.formulario.cuotas = 2;
    }
    this.onMontoDescuentoChanged();
  }

  onSemanaAplicacionChanged() {
    if (this.formulario.semanaAplicacion !== "Semana especifica") {
      this.formulario.fechaAplicacionDescuento = undefined;
    } else if (!this.formulario.fechaAplicacionDescuento) {
      this.formulario.fechaAplicacionDescuento = new Date();
    }
    this.generarTablaDescuento(true);
  }

  onFechaAplicacionDescuentoChanged() {
    this.generarTablaDescuento(true);
  }

  onFechaInicioSeguridadSocialChanged() {
    this.generarTablaDescuento(true);
  }

  onCuotasDescuentoChanged() {
    this.onMontoDescuentoChanged();
  }

  onMontoDescuentoChanged() {
    this.formulario.monto = this.formulario.montoTotalDeuda || 0;
    this.formulario.cuotaEvento = this.cuotaDescuentoCalculada;
    if (this.esExternoDescuentosC) {
      const fuente = this.fuentesPrestamo.find((f) => f.seleccionado);
      if (fuente) {
        const max = Number(fuente.montoDisponible);
        let monto = Number(this.formulario.montoTotalDeuda) || 0;
        if (!fuente.montoVariable && max > 0 && monto > max + 0.01) {
          monto = max;
          this.formulario.montoTotalDeuda = monto;
          this.formulario.monto = monto;
        }
        fuente.monto = monto;
        this.sincronizarFuentesDescuentoC();
      }
    }
    this.generarTablaDescuento(true);
    if (!this.formulario.reglaPagoAsociadaId) {
      this.validarDescuentoVsPagoBruto();
    }
  }

  aplicarMontoSegSocialDesdeTms() {
    if (!this.beneficiario) return;
    const base = this.beneficiario.salarioCalculoVariablesPrestacionales || 0;
    const total =
      this.beneficiario.montoSeguridadSocial ??
      this.calcularMontoSegSocialDesdeBase(base);
    const porcentaje =
      this.beneficiario.porcentajeAportePersonal ??
      this.obtenerAportePersonalConfig()?.porcentaje ??
      0;
    this.formulario.montoBaseTms = base;
    this.formulario.porcentajeAportePersonal = porcentaje;
    this.formulario.montoTotalDeuda = total;
    this.formulario.monto = total;
    this.formulario.campoMontoTms = "salarioCalculoVariablesPrestacionales";
    this.formulario.cuotaEvento = this.cuotaDescuentoSegSocial;
  }

  generarTablaDescuento(forzar = false) {
    if (!this.esTipoC || this.esExternoDescuentosC) {
      if (this.esExternoDescuentosC) {
        this.tablaAmortizacion = [];
        this.validarDescuentoVsFacturaExterna();
      } else if (!this.esTipoC) {
        this.tablaAmortizacion = [];
      }
      return;
    }
    if (!this.formulario.reglaPagoAsociadaId) {
      this.tablaAmortizacion = [];
      return;
    }
    if (this.esSeguridadSocial && !this.formulario.fechaInicioPagos) {
      this.tablaAmortizacion = [];
      return;
    }
    if (this.esDescuentosGenerales && this.esSemanaEspecifica && !this.formulario.fechaAplicacionDescuento) {
      this.tablaAmortizacion = [];
      return;
    }
    const total = Number(this.formulario.montoTotalDeuda) || 0;
    if (!total) return;

    const payload = { ...this.formulario };
    if (this.esSeguridadSocial) {
      payload.cuotas = this.cuotasSegSocial;
    }

    this._nominasService
      .descuentoPrevia(payload)
      .subscribe(
        (res) => {
          if (forzar || !this.amortizacionEditadaManual) {
            this.tablaAmortizacion = this.normalizarFechasAmortizacion(
              res.tabla
            );
            this.amortizacionEditadaManual = false;
          }
          this.formulario.cuotaEvento = res.cuotaEvento;
          this.validacionAmortizacion = {
            ok: true,
            suma: res.total,
            pendiente: 0,
          };
          this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
          if (res.validacionDescuento) {
            this.validacionDescuentoTipoC = res.validacionDescuento;
          } else {
            this.validarDescuentoVsPagoBruto();
          }
        },
        () => {
          this.validacionDescuentoTipoC = null;
        }
      );
  }

  onFrecuenciaChanged(_event?: { event?: Event }) {
    if (_event && !_event.event) return;
    this.actualizarParametrosPorFrecuencia();
    this.formulario.parametro = this.parametrosActuales[0] || "";
    if (this.esTipoB) {
      if (this.esAnual) {
        this.formulario.vigenciaRegla = "Unica vez";
        this.formulario.modalidadMonto = "Finito";
        this.asegurarFechaReferenciaTipoB();
        if (this.esTransaccionBeneficiosAnuales) {
          if (!this.formulario.cuotas || this.formulario.cuotas < 1) {
            this.formulario.cuotas = 1;
          }
        } else if (!this.formulario.cuotas || this.formulario.cuotas < 1) {
          this.formulario.cuotas = 4;
        }
      } else if (this.formulario.modalidadMonto === "Finito") {
        this.asegurarFechaReferenciaTipoB();
      } else {
        this.asegurarFechaInicioCalculo();
      }
      this.sincronizarParametroDiaMes();
      this.amortizacionEditadaManual = false;
      this.generarAmortizacion(true);
    }
  }

  actualizarParametrosPorFrecuencia() {
    if (this.esTipoB) {
      switch (this.formulario.frecuencia) {
        case "Anual":
          this.parametrosActuales = this.parametrosAnualB;
          break;
        case "Quincenal":
          this.parametrosActuales = this.parametrosQuincenal;
          break;
        case "Mensual":
          this.parametrosActuales = this.parametrosMensualB;
          if (!this.formulario.diaDelMes) this.formulario.diaDelMes = 1;
          this.sincronizarParametroDiaMes();
          break;
        case "Unica":
          this.parametrosActuales = ["Fecha unica"];
          break;
        case "Diario":
          this.parametrosActuales = ["Todos los dias"];
          break;
        default:
          this.parametrosActuales = this.parametrosSemanal;
      }
      return;
    }
    switch (this.formulario.frecuencia) {
      case "Diario":
        this.parametrosActuales = ["Todos los dias"];
        if (!this.formulario.parametro) {
          this.formulario.parametro = "Todos los dias";
        }
        break;
      case "Dominical":
        this.parametrosActuales = this.parametrosDominical;
        if (!this.formulario.parametro) {
          this.formulario.parametro = "Los domingos";
        }
        break;
      case "Quincenal":
        this.parametrosActuales = this.parametrosQuincenal;
        break;
      case "Mensual":
        this.parametrosActuales = this.parametrosMensual;
        break;
      default:
        this.parametrosActuales = this.parametrosSemanal;
    }
  }

  onModoBusquedaBeneficiarioChanged(event?: { event?: Event }) {
    if (event && event.event === undefined) return;
    if (this.modoBusquedaBeneficiario === "nombre") {
      this.cedulaSeleccionadaNombre =
        (this.formulario.cedulaBeneficiario || "").trim() || null;
      this.cargarOpcionesBeneficiarioNombre();
    }
  }

  cargarOpcionesBeneficiarioNombre() {
    const tipo =
      this.formulario.tipoBeneficiario === "Externo" ? "Externo" : "Interno";
    this.cargandoBeneficiariosNombre = true;
    this._nominasService.getBeneficiariosBusqueda(tipo).subscribe(
      (lista) => {
        this.opcionesBeneficiarioNombre = lista || [];
        this.cargandoBeneficiariosNombre = false;
      },
      () => {
        this.opcionesBeneficiarioNombre = [];
        this.cargandoBeneficiariosNombre = false;
      }
    );
  }

  onBeneficiarioNombreSeleccionado(event?: {
    value?: string;
    event?: Event;
  }) {
    if (event && event.event === undefined) return;
    const cedula = (event?.value || "").trim();
    if (!cedula) {
      this.formulario.cedulaBeneficiario = "";
      this.formulario.nombreBeneficiario = "";
      this.beneficiario = null;
      return;
    }
    if (
      cedula === (this.formulario.cedulaBeneficiario || "").trim() &&
      this.beneficiario
    ) {
      return;
    }
    this.formulario.cedulaBeneficiario = cedula;
    this.buscarBeneficiario();
  }

  buscarBeneficiario() {
    const doc = (this.formulario.cedulaBeneficiario || "").trim();
    if (!doc) {
      Swal.fire("Validación", "Ingrese la cédula o RUC del beneficiario", "warning");
      return;
    }
    const peticion =
      this.formulario.tipoBeneficiario === "Interno"
        ? this._nominasService.getBeneficiarioInterno(doc)
        : this._nominasService.getBeneficiarioExterno(doc);

    peticion.subscribe(
      (res) => {
        this.beneficiario = res;
        this.formulario.cedulaBeneficiario = res.cedula;
        this.formulario.nombreBeneficiario = res.nombre;
        this.cedulaSeleccionadaNombre = res.cedula;
        this.formulario.empleadoActivo = res.activo !== false;
        this.formulario.tablaMaestraSalarialId = res.tablaMaestraSalarialId;
        this.formulario.proveedorId = res.proveedorId;
        this.formulario.cargoNomina = res.cargo || "";

        if (this.esTipoB && this.formulario.tipoBeneficiario === "Interno") {
          if (!this.formulario.centroCosto?.trim()) {
            this.formulario.centroCosto =
              res.nombre || this.formulario.nombreBeneficiario || "";
          }
        }

        if (this.esTipoC) {
          if (this.esExternoDescuentosC) {
            this.cargarFacturasPendientes();
            this.cargarEventosDescuentoExterno();
          } else {
            this.cargarReglasPagoAsociables();
          }
          if (this.esSeguridadSocial) {
            this.aplicarMontoSegSocialDesdeTms();
            this.generarTablaDescuento(true);
          }
        } else if (this.esTipoD) {
          if (
            this.formulario.tipoBeneficiario === "Interno" &&
            !this.formulario.centroCosto?.trim()
          ) {
            this.formulario.centroCosto =
              res.nombre || this.formulario.nombreBeneficiario || "";
          }
          if (this.esPrestamoExterno) {
            if (!this.tablaAmortizacion.length) {
              this.generarTablaPrestamo(true);
            } else {
              this.recalcularSaldosCobrosExternos();
              this.validarPrestamoTipoD();
            }
          } else {
            this.cargarFuentesPrestamo();
          }
        } else if (this.esDominical) {
          this.formulario.fuente = "FACTURACION_DOMINICAL";
          this.formulario.monto = 0;
          this.formulario.montoVariable = true;
        } else if (
          this.formulario.tipoBeneficiario === "Interno" &&
          this.formulario.fuente === "TMS"
        ) {
          this.aplicarMontoDesdeTms();
          if (res.periodoPago && !this.modoEdicion) {
            const mapa: Record<string, ReglaPagoNomina["frecuencia"]> = {
              Diario: "Diario",
              Semanal: "Semanal",
              Quincenal: "Quincenal",
              Mensual: "Mensual",
            };
            if (mapa[res.periodoPago]) {
              this.formulario.frecuencia = mapa[res.periodoPago];
              this.onFrecuenciaChanged();
            }
          }
        }

        if (res.estadoEmpleado === "INACTIVO") {
          Swal.fire(
            "Empleado inactivo",
            "El contrato laboral está finalizado. Solo podrá guardar borrador; no autorizar pagos.",
            "warning"
          );
        }

        if (
          (this.esExternoTipoB && this.formulario.asociarFacturaPendiente) ||
          this.esExternoDescuentosC ||
          this.esAnticipoExterno
        ) {
          this.cargarFacturasPendientes();
        }
        if (this.esExternoDescuentosC) {
          this.cargarEventosDescuentoExterno();
        }
      },
      (err) => {
        this.beneficiario = null;
        this.formulario.nombreBeneficiario = "";
        this.cedulaSeleccionadaNombre = null;
        mostrarErrorNominaApi(
          "No encontrado",
          err,
          "Beneficiario no registrado"
        );
      }
    );
  }

  aplicarMontoDesdeTms() {
    if (!this.beneficiario || this.formulario.fuente !== "TMS") {
      return;
    }
    if (this.formulario.tipoBeneficiario !== "Interno") {
      return;
    }
    this.formulario.monto = this.beneficiario.asignacionSalarial || 0;
    this.formulario.campoMontoTms = "asignacionSalarial";
  }

  onFuenteChanged() {
    this.aplicarMontoDesdeTms();
  }

  /** El usuario cambió la fecha contable: desde ahora se aplica a los pagos de la regla. */
  onFechaContableChanged(e: { value?: Date; event?: Event }) {
    if (!e?.event) return;
    this.formulario.fechaContableManual = !!e.value;
    if (!e.value) this.formulario.fechaContable = new Date();
  }

  /** Subcuenta del descuento según el pago donde se aplica (igual que el backend). */
  subCuentaDescuentoParaPago(transaccionPago?: string): string {
    return (transaccionPago || "").toLowerCase().includes("arriendo")
      ? "1.3.4 Arriendos_Descuentos"
      : "1.3.4 Nominas_Descuentos";
  }

  limpiarFormulario() {
    this.formulario = this.nuevaRegla();
    this.conceptoDescuentoOtro = "";
    this.conceptoExternoOtro = "";
    this.beneficiario = null;
    this.modoEdicion = false;
    this.reglaSeleccionada = null;
    this.proyeccionVista = null;
    this.tablaAmortizacion = [];
    this.amortizacionEditadaManual = false;
    this.validacionAmortizacion = null;
    this.validacionDescuentoTipoC = null;
    this.validacionPrestamoTipoD = null;
    this.mensajeEventosNominaPrestamo = "";
    this.eventosNominaPorCrear = 0;
    this.reglasPagoAsociables = [];
    this.fuentesPrestamo = [];
    this.limpiarFacturaAsociada();
    this.actualizarParametrosPorFrecuencia();
    this.actualizarOpcionesTransaccionB();
    this.modoBusquedaBeneficiario = "cedula";
    this.cedulaSeleccionadaNombre = null;
  }

  onAsociarFacturaChanged(event?: { value?: boolean; event?: Event }) {
    if (event && !event.event) return;
    if (!this.esExternoTipoB) {
      this.limpiarFacturaAsociada();
      return;
    }
    if (this.formulario.asociarFacturaPendiente) {
      this.cargarFacturasPendientes();
      return;
    }
    this.limpiarFacturaAsociada(false);
  }

  limpiarFacturaAsociada(limpiarCheck = true) {
    if (limpiarCheck) {
      this.formulario.asociarFacturaPendiente = false;
    }
    this.formulario.facturaProveedorId = undefined;
    this.formulario.nFacturaProveedor = "";
    this.formulario.nSolicitudFactura = undefined;
    this.formulario.valorAdeudadoFactura = undefined;
    this.facturasPendientes = [];
    this.facturaPendienteSeleccionada = null;
    this.cargandoFacturasPendientes = false;
  }

  private sincronizarFacturaPendienteSeleccionada() {
    const id = this.formulario.facturaProveedorId;
    this.facturaPendienteSeleccionada = id
      ? this.facturasPendientes.find((f) => String(f._id) === String(id)) || null
      : null;
  }

  cargarFacturasPendientes() {
    const proveedor = (this.formulario.nombreBeneficiario || "").trim();
    const listarParaTipoC = this.esExternoDescuentosC;
    const listarParaTipoB =
      this.esExternoTipoB && this.formulario.asociarFacturaPendiente;
    if (!listarParaTipoC && !listarParaTipoB && !this.esAnticipoExterno) {
      this.facturasPendientes = [];
      this.sincronizarFacturaPendienteSeleccionada();
      return;
    }
    if (!proveedor) {
      this.facturasPendientes = [];
      this.sincronizarFacturaPendienteSeleccionada();
      return;
    }
    this.cargandoFacturasPendientes = true;
    this._nominasService.getFacturasPendientesProveedor(proveedor).subscribe(
      (res) => {
        this.facturasPendientes = res || [];
        this.cargandoFacturasPendientes = false;
        if (
          this.formulario.facturaProveedorId &&
          !this.facturasPendientes.some(
            (f) => String(f._id) === String(this.formulario.facturaProveedorId)
          )
        ) {
          this.formulario.facturaProveedorId = undefined;
        }
        this.sincronizarFacturaPendienteSeleccionada();
      },
      (err) => {
        this.cargandoFacturasPendientes = false;
        this.facturasPendientes = [];
        this.sincronizarFacturaPendienteSeleccionada();
        mostrarErrorNominaApi(
          "Error",
          err,
          "No se pudieron cargar las facturas pendientes"
        );
      }
    );
  }

  onFacturaPendienteChanged(event?: { value?: string; event?: Event }) {
    if (event && !event.event) return;
    this.sincronizarFacturaPendienteSeleccionada();
    const factura = this.facturaPendienteSeleccionada;
    if (!factura) {
      this.formulario.nFacturaProveedor = "";
      this.formulario.nSolicitudFactura = undefined;
      this.formulario.valorAdeudadoFactura = undefined;
      if (this.esAnticipoExterno) {
        this.formulario.asociarFacturaPendiente = false;
        this.validarPrestamoTipoD();
      }
      if (this.esExternoDescuentosC) {
        this.validarDescuentoVsFacturaExterna();
      }
      return;
    }
    this.formulario.facturaProveedorId = factura._id;
    this.formulario.nFacturaProveedor = factura.nFactura;
    this.formulario.nSolicitudFactura = factura.nSolicitud;
    this.formulario.valorAdeudadoFactura = factura.valorAdeudado;
    if (this.esAnticipoExterno) {
      // Factura o pago, no ambos: al elegir factura se quita el pago marcado.
      for (const f of this.fuentesPrestamo) {
        f.seleccionado = false;
        f.monto = 0;
      }
      this.formulario.asociarFacturaPendiente = true;
      this.sincronizarFuentesPrestamoEnFormulario();
      this.validarPrestamoTipoD();
      return;
    }
    if (this.esExternoDescuentosC) {
      for (const f of this.fuentesPrestamo) {
        f.seleccionado = false;
        f.monto = 0;
      }
      this.formulario.asociarFacturaPendiente = true;
      this.sincronizarFuentesDescuentoC();
      this.validarDescuentoVsFacturaExterna();
      return;
    }
    if (
      (!this.formulario.cuotaEvento || this.formulario.cuotaEvento <= 0) &&
      factura.valorAdeudado > 0
    ) {
      this.formulario.cuotaEvento = factura.valorAdeudado;
      if (this.formulario.modalidadMonto === "Finito" || this.usaAmortizacion) {
        this.formulario.montoTotalDeuda = factura.valorAdeudado;
      }
      this.onDatosAmortizacionChanged();
    }
  }

  guardarRegla() {
    if (!this.formulario.cedulaBeneficiario?.trim()) {
      Swal.fire("Validación", "Ingrese la cédula del beneficiario", "warning");
      return;
    }
    if (!this.formulario.nombreBeneficiario?.trim()) {
      Swal.fire(
        "Validación",
        "Busque el beneficiario para cargar el nombre",
        "warning"
      );
      return;
    }
    if (!this.formulario.centroCosto?.trim()) {
      Swal.fire(
        "Validación",
        this.esTipoB
          ? "Seleccione el centro de costo (raíz de la deuda)"
          : "Seleccione el centro de costo",
        "warning"
      );
      return;
    }
    if (this.esExternoTipoB && this.formulario.asociarFacturaPendiente) {
      if (!this.formulario.facturaProveedorId) {
        Swal.fire(
          "Validación",
          "Seleccione la factura pendiente del proveedor",
          "warning"
        );
        return;
      }
    }
    if (this.esTipoD) {
      this.sincronizarFuentesPrestamoEnFormulario();
      if (!this.validarPrestamoTipoD(true)) {
        Swal.fire(
          "Validación",
          this.validacionPrestamoTipoD?.mensaje ||
            (this.esAnticipo
              ? "Revise el anticipo y el evento de pago elegido"
              : "Revise el préstamo y las cuotas referenciales"),
          "warning"
        );
        return;
      }
      this.formulario.transaccionNomina = this.esAnticipo
        ? this.transaccionAnticipo
        : this.transaccionPrestamo;
      this.formulario.esDescuento = true;
      this.formulario.fuente = "Manual";
      this.formulario.frecuencia = "Unica";
      this.formulario.parametro = this.esAnticipo ? "Anticipo" : "Prestamo";
      this.formulario.fechaDesembolso = this.formulario.fechaDesembolso;
      this.formulario.fechaInicioPagos = this.formulario.fechaDesembolso;
      this.formulario.fechaInicioCobros = this.esAnticipo
        ? (this.fuentesPrestamoSeleccionadas[0] &&
          this.fuentesPrestamoSeleccionadas[0].fechaEvento
            ? (fechaCalendarioLocal(
                this.fuentesPrestamoSeleccionadas[0].fechaEvento
              ) as Date)
            : null) ||
          this.formulario.fechaInicioCobros ||
          this.formulario.fechaDesembolso
        : this.formulario.fechaInicioCobros || this.formulario.fechaDesembolso;
      this.formulario.frecuenciaCobro =
        this.formulario.frecuenciaCobro || "Mensual";
      this.formulario.montoPrestado = this.montoPrestadoForm;
      this.formulario.porcentajeInteres = this.esAnticipo
        ? 0
        : this.porcentajeInteresForm;
      this.formulario.montoInteres = this.esAnticipo
        ? 0
        : this.montoInteresCalculado;
      this.formulario.montoTotalDeuda = this.totalPrestamoCalculado;
      this.formulario.monto = this.totalPrestamoCalculado;
      this.formulario.cuotaEvento = this.sumaCuotasPrestamo;
      this.formulario.cuotas = this.esAnticipo
        ? 1
        : this.esPrestamoInterno && this.tablaAmortizacion.length
        ? this.tablaAmortizacion.length
        : this.formulario.cuotas;
      this.formulario.tablaAmortizacion = this.esAnticipo
        ? []
        : [...this.tablaAmortizacion];
    } else if (this.esTipoC) {
      if (this.esExternoDescuentosC) {
        this.sincronizarFuentesDescuentoC();
        const hayFactura = !!this.formulario.facturaProveedorId;
        const hayEventos = this.fuentesPrestamoSeleccionadas.length > 0;
        if (hayFactura && hayEventos) {
          Swal.fire(
            "Validación",
            "Elija una factura pendiente o un pago programado, no ambos",
            "warning"
          );
          return;
        }
        if (!hayFactura && !hayEventos) {
          Swal.fire(
            "Validación",
            "Seleccione una factura pendiente o un pago programado al que aplicar el descuento",
            "warning"
          );
          return;
        }
      } else {
        if (!this.formulario.reglaPagoAsociadaId) {
          Swal.fire(
            "Validación",
            "Seleccione la regla de pago (tipo A autorizada) a la que se aplicará el descuento",
            "warning"
          );
          return;
        }
        if (!this.reglasPagoAsociables.length) {
          Swal.fire(
            "Validación",
            "No hay reglas de pago tipo A autorizadas para este empleado. Autorice primero la nómina.",
            "warning"
          );
          return;
        }
      }
      if (this.esSeguridadSocial && !this.formulario.fechaInicioPagos) {
        Swal.fire(
          "Validación",
          "Indique la fecha desde la que iniciará el pago de seguridad social",
          "warning"
        );
        return;
      }
      const total = Number(this.formulario.montoTotalDeuda) || 0;
      if (!total || total <= 0) {
        Swal.fire(
          "Validación",
          "El monto del descuento debe ser mayor a cero",
          "warning"
        );
        return;
      }
      if (this.esDescuentosGenerales) {
        if (!this.formulario.conceptoDescuento) {
          Swal.fire("Validación", "Seleccione el concepto del descuento", "warning");
          return;
        }
        if (this.esConceptoOtros && !this.conceptoDescuentoOtro.trim()) {
          Swal.fire(
            "Validación",
            "Indique el motivo o causa del descuento",
            "warning"
          );
          return;
        }
        if (this.esExternoDescuentosC) {
          this.formulario.modalidadDescuento = "Valor unico";
          this.formulario.cuotas = 1;
          this.formulario.asociarFacturaPendiente = !!this.formulario
            .facturaProveedorId;
        } else {
          if (!this.formulario.modalidadDescuento) {
            Swal.fire(
              "Validación",
              "Indique si el descuento es por cuota o valor único",
              "warning"
            );
            return;
          }
          if (!this.formulario.semanaAplicacion) {
            Swal.fire(
              "Validación",
              "Indique en qué semana se aplicará el descuento",
              "warning"
            );
            return;
          }
          if (
            this.esSemanaEspecifica &&
            !this.formulario.fechaAplicacionDescuento
          ) {
            Swal.fire(
              "Validación",
              "Indique la fecha de la semana de aplicación del descuento",
              "warning"
            );
            return;
          }
          if (
            this.formulario.modalidadDescuento === "Por cuota" &&
            (!this.formulario.cuotas || this.formulario.cuotas < 2)
          ) {
            Swal.fire(
              "Validación",
              "Para descuento por cuota indique al menos 2 cuotas",
              "warning"
            );
            return;
          }
          if (!this.tablaAmortizacion.length) {
            Swal.fire(
              "Validación",
              "Genere la vista de cuotas para confirmar las fechas de aplicación",
              "warning"
            );
            return;
          }
          this.formulario.cuotas =
            this.formulario.modalidadDescuento === "Por cuota"
              ? this.formulario.cuotas
              : 1;
        }
      } else {
        this.formulario.cuotas = this.cuotasSegSocial;
      }
      this.formulario.cuotaEvento = this.esExternoDescuentosC
        ? total
        : this.cuotaDescuentoCalculada;
      this.formulario.monto = total;
      this.formulario.esDescuento = true;
      if (this.esSeguridadSocial && this.beneficiario) {
        this.aplicarMontoSegSocialDesdeTms();
      }
      this.formulario.tablaAmortizacion = this.esExternoDescuentosC
        ? []
        : [...this.tablaAmortizacion];
      if (!this.validarDescuentoVsPagoBruto()) {
        Swal.fire(
          "Validación",
          this.validacionDescuentoTipoC?.mensaje ||
            (this.esExternoDescuentosC
              ? "El descuento no puede superar el saldo de la factura."
              : "El descuento no puede superar el pago bruto de la regla asociada."),
          "warning"
        );
        return;
      }
    } else if (this.esTipoB) {
      if (this.esConceptoExternoOtro && !this.conceptoExternoOtro.trim()) {
        Swal.fire(
          "Validación",
          "Indique el nombre de la nueva transacción",
          "warning"
        );
        return;
      }
      this.sincronizarParametroDiaMes();
      if (
        !this.usaAmortizacion &&
        !this.formulario.fechaInicioPagos
      ) {
        Swal.fire(
          "Validación",
          "Indique la fecha desde la que se calcularán los pagos",
          "warning"
        );
        return;
      }
      if (this.usaAmortizacion && !this.formulario.fechaReferenciaAnual) {
        Swal.fire(
          "Validación",
          (Number(this.formulario.cuotas) || 1) === 1
            ? "Indique la fecha de pago"
            : "Indique la fecha de inicio de la primera cuota",
          "warning"
        );
        return;
      }
      if (this.usaAmortizacion) {
        this.formulario.tablaAmortizacion = [...this.tablaAmortizacion];
        this.validarAmortizacionLocal();
        if (this.validacionAmortizacion && !this.validacionAmortizacion.ok) {
          Swal.fire(
            "Validación",
            this.validacionAmortizacion.mensaje || "Revise la tabla de amortización",
            "warning"
          );
          return;
        }
        if (
          !this.formulario.montoTotalDeuda ||
          this.formulario.montoTotalDeuda <= 0
        ) {
          Swal.fire("Validación", "Indique el monto total a pagar", "warning");
          return;
        }
        if (!this.formulario.cuotas || this.formulario.cuotas < 1) {
          Swal.fire("Validación", "Indique el número de cuotas", "warning");
          return;
        }
        if (!this.tablaAmortizacion.length) {
          Swal.fire(
            "Validación",
            "Genere la tabla de amortización",
            "warning"
          );
          return;
        }
        this.formulario.cuotaEvento =
          this.tablaAmortizacion[0]?.monto || this.formulario.cuotaEvento;
      } else if (!this.formulario.cuotaEvento || this.formulario.cuotaEvento <= 0) {
        Swal.fire(
          "Validación",
          "La cuota por evento debe ser mayor a cero",
          "warning"
        );
        return;
      }
      if (
        !this.usaAmortizacion &&
        this.formulario.modalidadMonto === "Finito"
      ) {
        if (!this.formulario.cuotas || this.formulario.cuotas < 1) {
          Swal.fire("Validación", "Indique el número de cuotas", "warning");
          return;
        }
        if (
          !this.formulario.montoTotalDeuda ||
          this.formulario.montoTotalDeuda <= 0
        ) {
          Swal.fire(
            "Validación",
            "Indique el monto total de la deuda",
            "warning"
          );
          return;
        }
      }
      this.formulario.fuente = "Manual";
      this.formulario.monto =
        this.formulario.cuotaEvento || this.tablaAmortizacion[0]?.monto || 0;
    } else if (
      !this.esDominical &&
      (!this.formulario.monto || this.formulario.monto <= 0)
    ) {
      Swal.fire("Validación", "El monto debe ser mayor a cero", "warning");
      return;
    }
    if (this.esTipoA && !this.formulario.fechaInicioPagos) {
      Swal.fire(
        "Validación",
        this.esDominical
          ? "Seleccione el domingo desde el que iniciarán los pagos dominicales"
          : "Indique la fecha desde la que se calcularán los pagos",
        "warning"
      );
      return;
    }
    if (this.esDominical && !this.fechaInicioDominicalEsDomingo) {
      Swal.fire(
        "Validación",
        "Seleccione el domingo desde el que iniciarán los pagos dominicales",
        "warning"
      );
      return;
    }
    if (this.esDominical && this.formulario.tipoBeneficiario !== "Interno") {
      Swal.fire(
        "Validación",
        "El pago dominical solo aplica a beneficiarios internos",
        "warning"
      );
      return;
    }

    this.prepararConceptoDescuentoParaGuardar();
    this.prepararConceptoExternoParaGuardar();

    const payload: ReglaPagoNomina = {
      ...this.formulario,
      creadoPor: this.usuarioNombre,
      notas:
        this.esTipoA || this.esTipoB || this.esTipoC || this.esTipoD
          ? String(this.formulario.notas || "").trim()
          : "",
    };
    if (this.esExternoDescuentosC) {
      this.sincronizarFuentesDescuentoC();
      const hayEventos = this.fuentesPrestamoSeleccionadas.length > 0;
      payload.asociarFacturaPendiente =
        !!payload.facturaProveedorId && !hayEventos;
      payload.fuentesDescuentoPrestamo = hayEventos
        ? this.formulario.fuentesDescuentoPrestamo
        : [];
      if (!payload.asociarFacturaPendiente) {
        payload.facturaProveedorId = undefined;
        payload.nFacturaProveedor = "";
        payload.nSolicitudFactura = undefined;
        payload.valorAdeudadoFactura = undefined;
      }
    }
    if (this.esAnticipo) {
      payload.asociarFacturaPendiente = this.esAnticipoAFactura;
      if (payload.asociarFacturaPendiente) {
        payload.fuentesDescuentoPrestamo = [];
      }
    }
    if (
      !(
        (this.esExternoTipoB && payload.asociarFacturaPendiente) ||
        (this.esExternoDescuentosC && payload.asociarFacturaPendiente) ||
        (this.esAnticipoExterno && payload.asociarFacturaPendiente)
      )
    ) {
      if (!this.esExternoDescuentosC) {
        payload.asociarFacturaPendiente = false;
        payload.facturaProveedorId = undefined;
        payload.nFacturaProveedor = "";
        payload.nSolicitudFactura = undefined;
        payload.valorAdeudadoFactura = undefined;
      }
    }

    const peticion = this.modoEdicion && this.reglaSeleccionada?._id
      ? this._nominasService.actualizarReglaPago(
          this.reglaSeleccionada._id,
          payload
        )
      : this._nominasService.crearReglaPago(payload);

    peticion.subscribe(
      (res: any) => {
        Swal.fire("Éxito", "Regla guardada en borrador", "success");
        this.cargarReglas();
        this.cargarConceptosExternos();
        if (res?.data?._id) {
          const regla = normalizarReglaPagoNomina(res.data);
          this.reglaSeleccionada = regla;
          this.formulario = { ...regla };
          this.sincronizarConceptoDescuentoDesdeValorGuardado(
            regla.conceptoDescuento
          );
          if (regla.tablaAmortizacion?.length) {
            this.tablaAmortizacion = [...regla.tablaAmortizacion];
          }
          if (regla.tipoRegla === "D") {
            this.fuentesPrestamo = [...(regla.fuentesDescuentoPrestamo || [])];
            this.cargarFuentesPrestamo();
          }
          if (regla.tipoRegla === "C" && this.esExternoDescuentosC) {
            this.fuentesPrestamo = [...(regla.fuentesDescuentoPrestamo || [])];
            this.cargarEventosDescuentoExterno();
          }
          this.modoEdicion = true;
        }
      },
      (err) => {
        mostrarErrorNominaApi("Error", err, "No se pudo guardar la regla");
      }
    );
  }

  autorizarRegla() {
    const id = this.reglaSeleccionada?._id;
    if (!id) {
      Swal.fire(
        "Validación",
        "Guarde la regla antes de autorizar",
        "warning"
      );
      return;
    }
    if (this.esTipoC && !this.validarDescuentoVsPagoBruto()) {
      Swal.fire(
        "Validación",
        this.validacionDescuentoTipoC?.mensaje ||
          "El descuento no puede superar el pago bruto de la regla asociada.",
        "warning"
      );
      return;
    }
    if (this.esTipoD && !this.validarPrestamoTipoD(true)) {
      Swal.fire(
        "Validación",
        this.validacionPrestamoTipoD?.mensaje ||
          (this.esAnticipo
            ? "Revise el anticipo y el evento de pago elegido"
            : "Revise el préstamo y las cuotas referenciales"),
        "warning"
      );
      return;
    }
    if (
      this.formulario.tipoBeneficiario === "Interno" &&
      this.formulario.empleadoActivo === false
    ) {
      Swal.fire(
        "No autorizado",
        "El empleado está INACTIVO. La regla finaliza con el contrato laboral.",
        "error"
      );
      return;
    }
    if (!this.formulario.centroCosto?.trim()) {
      Swal.fire(
        "Validación",
        "Seleccione el centro de costo antes de autorizar",
        "warning"
      );
      return;
    }

    const textoAutorizar = this.esTipoD
      ? this.esAnticipo
        ? `Se programará el desembolso del anticipo por $${this.montoPrestadoForm.toFixed(
            2
          )} el ${formatoFechaCalendarioNomina(
            this.formulario.fechaDesembolso
          )} (egreso en Anticipos / ${this.etiquetaSubcuentaAnticipo}). El valor se descontará de ${
            this.fuentesPrestamoSeleccionadas[0]
              ? this.fuentesPrestamoSeleccionadas[0].transaccionNomina
              : "pago"
          }${
            this.fuentesPrestamoSeleccionadas[0] &&
            this.fuentesPrestamoSeleccionadas[0].fechaEvento
              ? " del " +
                formatoFechaCalendarioNomina(
                  this.fuentesPrestamoSeleccionadas[0].fechaEvento
                )
              : ""
          }.`
      : this.esPrestamoExterno
        ? `Se programará un desembolso único de $${this.montoPrestadoForm.toFixed(
            2
          )} el ${formatoFechaCalendarioNomina(
            this.formulario.fechaDesembolso
          )} (egreso en 2.1 PRESTAMOS / 2.2.1 Externos). Luego se generarán ${
            this.tablaAmortizacion.length
          } recibos de cobro por un total de $${this.totalPrestamoCalculado.toFixed(
            2
          )}, que se registran en el menú Cobros.`
        : `Se programará un desembolso único de $${this.montoPrestadoForm.toFixed(
          2
        )} el ${formatoFechaCalendarioNomina(
          this.formulario.fechaDesembolso
        )} (egreso en 2.1 PRESTAMOS / 2.1.0 Internos). Las cuotas se descontarán a partir del ${formatoFechaCalendarioNomina(
          this.formulario.fechaInicioCobros
        )} sobre ${this.fuentesPrestamoSeleccionadas.length} tipo(s) de pago, hasta cubrir capital + interés ($${this.totalPrestamoCalculado.toFixed(
          2
        )}).`
      : this.esTipoC
      ? this.esExternoDescuentosC
        ? this.formulario.facturaProveedorId
          ? `Se aplicará un descuento de $${(this.formulario.montoTotalDeuda || 0).toFixed(
              2
            )} (${this.conceptoDescuentoTexto || "Descuentos"}) a la factura ${
              this.formulario.nFacturaProveedor || "pendiente"
            }. El saldo de esa deuda se reducirá en ese valor.`
          : `Se aplicará un descuento de $${(this.formulario.montoTotalDeuda || 0).toFixed(
              2
            )} (${this.conceptoDescuentoTexto || "Descuentos"}) al pago ${
              this.fuentesPrestamoSeleccionadas[0]
                ? this.fuentesPrestamoSeleccionadas[0].transaccionNomina
                : "programado"
            }${
              this.fuentesPrestamoSeleccionadas[0] &&
              this.fuentesPrestamoSeleccionadas[0].fechaEvento
                ? " del " +
                  formatoFechaCalendarioNomina(
                    this.fuentesPrestamoSeleccionadas[0].fechaEvento
                  )
                : ""
            }. Al ejecutarlo se registra en ${this.subCuentaDescuentoParaPago(
              this.fuentesPrestamoSeleccionadas[0]?.transaccionNomina
            )}.`
        : this.esDescuentosGenerales
        ? `Se aplicará descuento (${this.conceptoDescuentoTexto || ""}, ${this.formulario.modalidadDescuento || ""}) en ${this.formulario.semanaAplicacion === "Esta semana" ? "la semana actual" : "la semana indicada"} sobre la regla de pago asociada. Monto total: $${(this.formulario.montoTotalDeuda || 0).toFixed(2)}.`
        : `Se aplicará descuento de seguridad social ($${this.cuotaDescuentoSegSocial.toFixed(2)}/semana en las 4 primeras semanas de cada mes) sobre la regla de pago asociada. Ejemplo: $${this.montoBrutoReglaAsociada.toFixed(2)} − $${this.cuotaDescuentoSegSocial.toFixed(2)} = $${this.ejemploNetoSemanal.toFixed(2)} neto a liquidar.`
      : this.esTipoB
      ? this.usaAmortizacion
        ? `Se programarán ${this.formulario.cuotas} cuotas por un total de $${this.formulario.montoTotalDeuda} (ejecución manual, parcial o total).`
        : `Se programarán pagos ${this.formulario.frecuencia.toLowerCase()} de $${this.formulario.cuotaEvento} (ejecución manual por el encargado).`
      : this.esDominical
      ? `Se programarán pagos dominicales (monto variable). La liquidación del domingo se realiza en el menú Liquidación Dominical.`
      : `Se programarán pagos ${this.formulario.frecuencia.toLowerCase()} de $${this.formulario.monto} (ejecución manual por el encargado).`;

    Swal.fire({
      title: "¿Autorizar evento de pago?",
      text: textoAutorizar,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Autorizar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (!result.value) return;
      this.autorizandoRegla = true;
      Swal.fire({
        title: "Autorizando...",
        html: this.esTipoD && this.esAnticipo
          ? "Generando el desembolso y registrando el egreso en caja. Por favor espere."
          : "Generando los pagos programados. Por favor espere.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        onBeforeOpen: () => Swal.showLoading(),
      });
      this._nominasService.autorizarReglaPago(id, { usuario: this.usuarioNombre }).subscribe(
        (res: any) => {
          this.autorizandoRegla = false;
          const desembolso = res?.desembolsoAnticipo;
          if (desembolso) {
            const ej = (desembolso.ejecutados || [])[0];
            const ok = !desembolso.error && ej;
            Swal.fire(
              ok ? "Anticipo autorizado" : "Anticipo autorizado con observación",
              ok
                ? `Se registró el egreso del anticipo por ${Number(ej.valor || this.montoPrestadoForm || 0).toFixed(2)} en transacciones financieras (caja menor)${
                    ej.comprobante ? ` y se generó el comprobante ${ej.comprobante}` : ""
                  }. El valor se descontará del pago elegido.`
                : `La regla quedó autorizada, pero no se pudo registrar el egreso del desembolso: ${
                    desembolso.error || "sin desembolso pendiente"
                  }. Puede pagarlo desde Pagos programados.`,
              ok ? "success" : "warning"
            );
            this.limpiarFormulario();
            this.cargarReglas();
            return;
          }
          const msg =
            this.esTipoD && this.esPrestamoExterno
              ? `Regla autorizada. Se programó el desembolso (${res.eventosGenerados || 0}) y ${res.cobrosGenerados || 0} recibos de cobro. Regístrelos en el menú Cobros.`
              : this.esTipoD && res.eventosGenerados
              ? `Regla autorizada. Se programó el desembolso (${res.eventosGenerados} pago) y el descuento aplica en ${res.eventosActualizados || 0} pago(s) pendiente(s).`
              : this.esExternoDescuentosC
              ? this.formulario.facturaProveedorId
                ? `Regla autorizada. Se aplicó el descuento de $${Number(
                    this.formulario.montoTotalDeuda || res.cuotaDescuento || 0
                  ).toFixed(2)} a la factura ${
                    this.formulario.nFacturaProveedor || "pendiente"
                  }.`
                : `Regla autorizada. Se aplicó el descuento de $${Number(
                    this.formulario.montoTotalDeuda || res.cuotaDescuento || 0
                  ).toFixed(2)} al pago programado seleccionado.`
              : res.eventosActualizados != null
              ? `Regla autorizada. Descuento aplicado en ${res.eventosActualizados} pago(s) programado(s) pendiente(s).`
              : res.eventosGenerados != null
              ? `Regla autorizada. ${res.eventosGenerados} pagos programados (pendientes de ejecución).`
              : this.esTipoB
              ? "Regla autorizada. Pagos programados pendientes de ejecución."
              : this.esTipoC
              ? "Regla de descuento activa sobre pagos programados."
              : this.esTipoD
              ? "Regla de préstamo activa: desembolso programado y descuento al pagar."
              : "Evento de pago activo";
          Swal.fire("Autorizado", msg, "success");
          this.limpiarFormulario();
          this.cargarReglas();
        },
        (err) => {
          this.autorizandoRegla = false;
          Swal.close();
          mostrarErrorNominaApi("Error", err, "No se pudo autorizar");
        }
      );
    });
  }

  verProyeccion(regla: ReglaPagoNomina) {
    if (regla.estadoRegla === "Autorizada" && regla.proyeccion?.meses?.length) {
      this.proyeccionVista = regla.proyeccion;
      return;
    }
    if (regla._id) {
      this._nominasService
        .getProyeccionRegla(regla._id, regla.mesesProyeccion || 3)
        .subscribe(
          (res) => {
            this.proyeccionVista = res;
          },
          () =>
            mostrarErrorNominaApi(
              "Error",
              null,
              "No se pudo calcular la proyección"
            )
        );
      return;
    }
    this._nominasService.vistaPreviaProyeccion(this.formulario).subscribe(
      (res) => {
        this.proyeccionVista = res;
      },
      () =>
        mostrarErrorNominaApi(
          "Error",
          null,
          "No se pudo calcular la proyección"
        )
    );
  }

  editarRegla(regla: ReglaPagoNomina) {
    if (regla.estadoRegla === "Autorizada") {
      this.reglaSeleccionada = regla;
      this.formulario = { ...regla };
      this.actualizarOpcionesTransaccionB();
      this.cargarSubCuentasContables(regla.cuentaContableId);
      if (regla.tipoRegla === "C") {
        this.sincronizarConceptoDescuentoDesdeValorGuardado(
          regla.conceptoDescuento
        );
      }
      if (!regla.tipoRegla || regla.tipoRegla === "A") {
        this.formulario.transaccionNomina = this.normalizarTransaccionNominaA(
          regla.transaccionNomina
        );
        if (this.esDominical) {
          this.aplicarConfigDominical();
        }
      }
      this.tablaAmortizacion = regla.tablaAmortizacion
        ? this.normalizarFechasAmortizacion([...regla.tablaAmortizacion])
        : [];
      if (regla.tipoRegla === "C" && regla.cedulaBeneficiario) {
        this.fuentesPrestamo = [...(regla.fuentesDescuentoPrestamo || [])];
        this.formulario.fuentesDescuentoPrestamo = [
          ...(regla.fuentesDescuentoPrestamo || []),
        ];
        this._nominasService
          .getReglasPagoAsociables(regla.cedulaBeneficiario)
          .subscribe((res) => {
            this.reglasPagoAsociables = this.mapearReglasAsociables(res);
            this.validarDescuentoVsPagoBruto();
          });
        this.buscarBeneficiario();
      }
      if (regla.tipoRegla === "D" && regla.cedulaBeneficiario) {
        this.fuentesPrestamo = [...(regla.fuentesDescuentoPrestamo || [])];
        this.buscarBeneficiario();
      }
      this.verProyeccion(regla);
      return;
    }
    this.modoEdicion = true;
    this.reglaSeleccionada = regla;
    this.formulario = { ...regla };
    this.actualizarOpcionesTransaccionB();
    this.cargarSubCuentasContables(regla.cuentaContableId);
    if (regla.tipoRegla === "C") {
      this.sincronizarConceptoDescuentoDesdeValorGuardado(
        regla.conceptoDescuento
      );
      this.tablaAmortizacion = regla.tablaAmortizacion
        ? this.normalizarFechasAmortizacion([...regla.tablaAmortizacion])
        : [];
      if (regla.fechaAplicacionDescuento) {
        this.formulario.fechaAplicacionDescuento = fechaCalendarioLocal(
          regla.fechaAplicacionDescuento
        ) as Date;
      }
      this.actualizarParametrosPorFrecuencia();
      this.fuentesPrestamo = [...(regla.fuentesDescuentoPrestamo || [])];
      this.formulario.fuentesDescuentoPrestamo = [
        ...(regla.fuentesDescuentoPrestamo || []),
      ];
      if (regla.cedulaBeneficiario) {
        this.buscarBeneficiario();
      }
      this.validarDescuentoVsPagoBruto();
      return;
    }
    if (regla.tipoRegla === "D") {
      this.tablaAmortizacion = regla.tablaAmortizacion
        ? this.normalizarFechasAmortizacion([...regla.tablaAmortizacion])
        : [];
      this.fuentesPrestamo = [...(regla.fuentesDescuentoPrestamo || [])];
      this.formulario.transaccionNomina = (regla.transaccionNomina || "")
        .toLowerCase()
        .includes("anticipo")
        ? this.transaccionAnticipo
        : this.transaccionPrestamo;
      this.formulario.fechaDesembolso =
        (regla.fechaDesembolso
          ? (fechaCalendarioLocal(regla.fechaDesembolso) as Date)
          : null) ||
        (regla.fechaInicioPagos
          ? (fechaCalendarioLocal(regla.fechaInicioPagos) as Date)
          : new Date());
      this.formulario.fechaInicioPagos = this.formulario.fechaDesembolso;
      this.formulario.fechaInicioCobros =
        this.formulario.fechaInicioCobros ||
        (regla.fechaInicioCobros
          ? (fechaCalendarioLocal(regla.fechaInicioCobros) as Date)
          : this.formulario.fechaDesembolso);
      if (this.esPrestamoExterno && this.tablaAmortizacion.length) {
        this.recalcularSaldosCobrosExternos();
      }
      if (regla.cedulaBeneficiario) {
        this.buscarBeneficiario();
      } else {
        this.validarPrestamoTipoD();
      }
      return;
    }
    if (regla.tipoRegla === "B" && !regla.cuotaEvento) {
      this.formulario.cuotaEvento = regla.monto;
    }
    this.tablaAmortizacion = regla.tablaAmortizacion
      ? this.normalizarFechasAmortizacion([...regla.tablaAmortizacion])
      : [];
    this.formulario.transaccionNomina = this.normalizarTransaccionNominaA(
      regla.transaccionNomina
    );
    if (this.esDominical) {
      this.aplicarConfigDominical();
    } else if (!regla.tipoRegla || regla.tipoRegla === "A") {
      this.asegurarFechaInicioCalculo();
    } else if (regla.tipoRegla === "B" && !this.usaAmortizacion) {
      this.asegurarFechaInicioCalculo();
    }
    this.amortizacionEditadaManual = this.tablaAmortizacion.length > 0;
    if (!this.esDominical) {
      this.actualizarParametrosPorFrecuencia();
    }
    if (this.usaAmortizacion && !this.tablaAmortizacion.length) {
      this.generarAmortizacion(true);
    } else if (this.tablaAmortizacion.length) {
      this.validarAmortizacionLocal();
    }
    if (regla.cedulaBeneficiario) {
      this.buscarBeneficiario();
    }
  }

  eliminarRegla(regla: ReglaPagoNomina) {
    if (!regla._id) return;
    const reglaId = regla._id;
    Swal.fire({
      title: "¿Eliminar regla?",
      text: regla.nombreBeneficiario,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Eliminar",
    }).then((result) => {
      if (!result.value) return;
      this._nominasService.eliminarReglaPago(reglaId).subscribe(
        () => {
          Swal.fire("Eliminada", "", "success");
          if (this.reglaSeleccionada?._id === regla._id) {
            this.limpiarFormulario();
          }
          this.cargarReglas();
        },
        (err) =>
          mostrarErrorNominaApi("Error", err, "No se pudo eliminar")
      );
    });
  }

  finalizarRegla(regla: ReglaPagoNomina) {
    if (!regla._id) return;
    const reglaId = regla._id;
    const textoFinalizar =
      regla.tipoRegla === "C"
        ? "Se quitará el descuento de los pagos programados pendientes de la regla asociada. Los pagos ya ejecutados no se modifican."
        : regla.tipoRegla === "D"
        ? "Se quitará el descuento de préstamo de los pagos programados pendientes. Los abonos ya aplicados quedan registrados."
        : "Se eliminarán los pagos programados pendientes de esta regla. Los ya ejecutados se conservan.";
    Swal.fire({
      title: "¿Finalizar regla?",
      text: textoFinalizar,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Finalizar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (!result.value) return;
      this._nominasService.finalizarReglaPago(reglaId).subscribe(
        (res: any) => {
          const n = res?.eventosEliminados ?? 0;
          Swal.fire(
            "Finalizada",
            n
              ? `Regla finalizada. ${n} pago(s) pendiente(s) eliminado(s).`
              : "La regla dejó de generar pagos",
            "success"
          );
          this.cargarReglas();
        },
        (err) =>
          mostrarErrorNominaApi("Error", err, "No se pudo finalizar")
      );
    });
  }

  etiquetaEstado(estado: string): string {
    return estado || "Borrador";
  }

  claseMes(indice: number): string {
    return indice % 2 === 0 ? "mes-mayo" : "mes-junio";
  }
}
