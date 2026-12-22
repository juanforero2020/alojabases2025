const ReglaPagoNomina = require("../models/reglaPagoNomina");
const EventoPagoProgramado = require("../models/eventoPagoProgramado");
const {
  NOMINA_PRUEBA_PAGO_CUALQUIER_DIA,
} = require("../utils/nominaPrueba");
const TablaMaestraSalarial = require("../models/tablaMaestraSalarial");
const TransaccionFinanciera = require("../models/transaccionFinanciera");
const SubCuenta = require("../models/subCuentas");
const Cuenta = require("../models/cuentas");
const dominicalNominaService = require("./dominicalNominaService");
const tipoANominaService = require("./tipoANominaService");
const {
  construirProyeccionTipoB,
  calcularMontoCuota,
  generarTablaAmortizacion,
  validarTablaAmortizacion,
  esReglaAmortizacion,
  montoTotalRegla,
} = require("../utils/proyeccionPagosTipoB");
const {
  montoDescuentoReglaCEnEvento,
  esDescuentosGenerales,
} = require("../utils/proyeccionPagosTipoC");
const {
  obtenerLineasPrestamoEvento,
  registrarAbonosPrestamo,
} = require("../utils/proyeccionPagosTipoD");

const {
  MAPA_CUENTA_POR_SUBCUENTA,
  SUBCUENTAS_NOMINA,
  subCuentaPagoNomina,
  subCuentaDescuentoNomina,
  subCuentaDescuentosSegunPago,
  esSubCuentaPrestamoNomina,
  esAnticipoNomina,
  esSubCuentaAnticipoNomina,
} = require("../utils/cuentasContablesNomina");
const {
  aplicarPagoFacturaProveedor,
  validarFacturaParaPago,
} = require("../utils/facturaProveedorNomina");

const { crearComprobantePagoNomina } = require("../utils/comprobantePagoNomina");
const ComprobantePago = require("../models/comprobantePago");
const { resolverFechaContable, diaContable } = require("../utils/fechaContableNomina");
const CajaMenor = require("../models/cajaMenor");
const balanceNomina = require("./balanceNominaService");

/**
 * El pago ya quedó registrado en finanzas: si el comprobante falla no se revierte
 * el pago, solo se informa (el resultado trae comprobantePago = { error }).
 */
async function crearComprobantePagoSeguro(datos) {
  try {
    return await crearComprobantePagoNomina(datos);
  } catch (err) {
    console.error("No se pudo crear el comprobante de pago de nómina:", err);
    return { error: err.message || "No se pudo crear el comprobante de pago" };
  }
}

const SUB_CUENTA_PAGO = SUBCUENTAS_NOMINA.COMPLEMENTARIOS;
const SUB_CUENTA_DESCUENTO = SUBCUENTAS_NOMINA.DESCUENTOS;
const TIPO_TRANSACCION = "PAGO_NOMINA_TIPO_B";
const TIPO_TRANSACCION_A = "PAGO_NOMINA_TIPO_A";
const TIPO_TRANSACCION_DESCUENTO = "DESCUENTO_NOMINA";

function esEventoMontoVariable(evento, regla) {
  return (
    evento.tipoRegla === "A" &&
    (regla?.frecuencia === "Dominical" ||
      regla?.montoVariable ||
      evento.modalidadMonto === "Variable")
  );
}

async function ejecutarEventoDominicalProgramado(evento, regla, opciones = {}) {
  const resultado = await dominicalNominaService.liquidarDominical(
    evento.fechaProgramada,
    {
      cedula: evento.cedulaBeneficiario,
      usuario: opciones.usuario,
      sucursal: opciones.sucursal,
      fechaContable: opciones.fechaContable,
      aplicarAjustes: true,
    }
  );

  const item = (resultado.resultados || []).find(
    (r) => r.cedula === evento.cedulaBeneficiario
  );
  if (!item) {
    throw new Error("No se encontró liquidación dominical para este empleado");
  }
  if (item.error) {
    throw new Error(item.error);
  }
  if (item.yaLiquidado) {
    throw new Error("Este domingo ya fue liquidado para este empleado");
  }

  const montoBruto = Number(item.montoBruto) || 0;
  const montoNeto = Number(item.montoNeto) || 0;

  evento.montoBruto = montoBruto;
  evento.monto = montoBruto;
  evento.montoPagado = montoNeto;
  evento.montoDescuento = Math.max(0, Math.round((montoBruto - montoNeto) * 100) / 100);
  evento.estado = "Ejecutado";
  evento.transaccionFinancieraId = item.transaccion?._id;
  evento.ejecutadoPor = opciones.usuario || "";
  evento.fechaEjecucion = new Date();
  let comprobantePago = null;
  if (item.transaccion?._id) {
    const txDominical = await TransaccionFinanciera.findById(item.transaccion._id);
    comprobantePago = await crearComprobantePagoSeguro({
      evento,
      regla,
      transaccion: txDominical,
      transaccionesDescuento: [],
      montoPagado: montoNeto,
      concepto: "Pago dominical",
      opciones: { usuario: opciones.usuario, sucursal: opciones.sucursal },
    });
    evento.pagosParciales = evento.pagosParciales || [];
    evento.pagosParciales.push({
      monto: montoNeto,
      fecha: new Date(),
      transaccionFinancieraId: item.transaccion._id,
      ejecutadoPor: opciones.usuario || "",
      notas: opciones.notas,
      comprobantePagoId: comprobantePago ? comprobantePago._id : undefined,
      comprobantePagoNumero: comprobantePago ? comprobantePago.numero : undefined,
    });
  }
  await evento.save();

  return {
    evento,
    transaccion: item.transaccion || null,
    comprobantePago,
    montoPagado: montoNeto,
    saldoPendiente: 0,
  };
}

function normalizarReglaTipoB(regla) {
  const doc =
    regla && typeof regla.toObject === "function" ? regla.toObject() : { ...regla };
  doc.tipoRegla = "B";
  doc.fuente = "Manual";

  if (esReglaAmortizacion(doc)) {
    doc.modalidadMonto = "Finito";
    if (!doc.montoTotalDeuda && doc.monto) {
      doc.montoTotalDeuda = doc.monto;
    }
    doc.tablaAmortizacion = generarTablaAmortizacion(doc);
    doc.cuotaEvento = doc.tablaAmortizacion.length
      ? doc.tablaAmortizacion[0].monto
      : calcularMontoCuota(doc);
    doc.monto = doc.cuotaEvento;
  } else {
    doc.monto = calcularMontoCuota(doc);
    if (!doc.cuotaEvento) doc.cuotaEvento = doc.monto;
  }
  return doc;
}

function validarReglaTipoB(regla) {
  const transaccion = (regla.transaccionNomina || "").toString().trim();
  if (!transaccion || transaccion.toLowerCase() === "otro") {
    return "Indique la transacción de nómina";
  }

  if (!(regla.centroCosto || "").trim()) {
    return "El centro de costo es obligatorio para reglas tipo B";
  }

  if (!regla.cuentaContableId || !regla.subCuentaContableId) {
    return "Seleccione la cuenta y subcuenta contable del pago";
  }

  if (regla.tipoBeneficiario === "Externo" && regla.asociarFacturaPendiente) {
    if (!regla.facturaProveedorId) {
      return "Seleccione la factura pendiente del proveedor";
    }
  }

  if (regla.frecuencia === "Anual" && !regla.fechaReferenciaAnual && !regla.fechaInicioPagos) {
    return "Indique la fecha de referencia anual (inicio del periodo de pago)";
  }

  if (esReglaAmortizacion(regla) && !regla.fechaReferenciaAnual && !regla.fechaInicioPagos) {
    return "Indique la fecha de inicio de la primera cuota";
  }

  if (
    !esReglaAmortizacion(regla) &&
    !regla.fechaInicioPagos &&
    !regla.fechaReferenciaAnual
  ) {
    return "Indique la fecha desde la que se calcularán los pagos";
  }

  if (esReglaAmortizacion(regla)) {
    const total = montoTotalRegla(regla);
    if (!total || total <= 0) {
      return "Indique el monto total a pagar";
    }
    if (!regla.cuotas || regla.cuotas < 1) {
      return "Indique el número de cuotas";
    }
    const tabla = generarTablaAmortizacion(regla);
    const val = validarTablaAmortizacion(tabla, total);
    if (!val.ok) return val.mensaje;
    return null;
  }

  const cuota = calcularMontoCuota(regla);
  if (!cuota || cuota <= 0) {
    return "La cuota por evento debe ser mayor a cero";
  }
  if (regla.modalidadMonto === "Finito") {
    if (!regla.cuotas || regla.cuotas < 1) {
      return "Indique el número de cuotas de la deuda";
    }
    if (!regla.montoTotalDeuda || regla.montoTotalDeuda <= 0) {
      return "Indique el monto total de la deuda";
    }
  }
  return null;
}

async function eliminarEventosNoPagadosRegla(reglaId) {
  const resultado = await EventoPagoProgramado.deleteMany({
    reglaPagoId: reglaId,
    estado: { $in: ["Pendiente", "Parcial"] },
  });
  return resultado.deletedCount || 0;
}

async function generarEventosProgramados(regla, opciones = {}) {
  const reglaObj = normalizarReglaTipoB(regla);
  const msg = validarReglaTipoB(reglaObj);
  if (msg) throw new Error(msg);

  await eliminarEventosNoPagadosRegla(regla._id);

  const proyeccion = construirProyeccionTipoB(reglaObj, opciones);
  const creados = [];

  for (const ev of proyeccion.eventos) {
    const doc = new EventoPagoProgramado({
      reglaPagoId: regla._id,
      tipoRegla: "B",
      numeroCuota: ev.numeroCuota,
      totalCuotas: ev.totalCuotas,
      fechaProgramada: ev.fechaProgramada,
      fechaMin: ev.fechaMin || ev.fechaProgramada,
      fechaMax: ev.fechaMax || ev.fechaProgramada,
      monto: ev.monto,
      montoPagado: 0,
      centroCosto: reglaObj.centroCosto,
      transaccionNomina: reglaObj.transaccionNomina,
      cedulaBeneficiario: reglaObj.cedulaBeneficiario,
      nombreBeneficiario: reglaObj.nombreBeneficiario,
      modalidadMonto: reglaObj.modalidadMonto,
      estado: "Pendiente",
      notas: String(reglaObj.notas || "").trim(),
      facturaProveedorId: reglaObj.facturaProveedorId || undefined,
      nFacturaProveedor: reglaObj.nFacturaProveedor || "",
      nSolicitudFactura: reglaObj.nSolicitudFactura || undefined,
    });
    await doc.save();
    creados.push(doc);
  }

  if (reglaObj.tablaAmortizacion?.length) {
    regla.tablaAmortizacion = reglaObj.tablaAmortizacion;
  }

  if (reglaObj.cedulaBeneficiario) {
    const {
      recalcularPrestamosBeneficiario,
    } = require("../utils/proyeccionPagosTipoD");
    await recalcularPrestamosBeneficiario(reglaObj.cedulaBeneficiario);
  }

  return { proyeccion, eventos: creados };
}

function claveCalendarioUtc(fecha) {
  const d = new Date(fecha);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function claveHoyCalendarioEcuador() {
  const ecuador = new Date(Date.now() - 5 * 60 * 60 * 1000);
  return Date.UTC(
    ecuador.getUTCFullYear(),
    ecuador.getUTCMonth(),
    ecuador.getUTCDate()
  );
}

function eventoVentanaVencida(evento) {
  const hoy = claveHoyCalendarioEcuador();
  if (evento.fechaMax) {
    return hoy > claveCalendarioUtc(evento.fechaMax);
  }
  if (!evento.fechaMin && evento.fechaProgramada) {
    return hoy > claveCalendarioUtc(evento.fechaProgramada);
  }
  return false;
}

function formatoFechaCalendario(fecha) {
  if (!fecha) return "";
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return "";
  const iso = d.toISOString().slice(0, 10);
  const [anio, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${anio}`;
}

function textoFechaCorrespondePago(evento) {
  if (evento.fechaMin && evento.fechaMax) {
    const fMin = formatoFechaCalendario(evento.fechaMin);
    const fMax = formatoFechaCalendario(evento.fechaMax);
    if (fMin && fMax && fMin === fMax) return fMin;
    if (fMin && fMax) return `${fMin} — ${fMax}`;
  }
  if (evento.fechaMin) return formatoFechaCalendario(evento.fechaMin);
  return formatoFechaCalendario(evento.fechaProgramada) || "sin fecha";
}

function textoNotas(...valores) {
  return [...new Set(valores.map((v) => String(v || "").trim()).filter(Boolean))].join(
    " | "
  );
}

function construirNotasTransaccionNomina(evento, opciones = {}) {
  const nombre = (evento.nombreBeneficiario || "").trim() || "Sin nombre";
  const transaccion =
    opciones.prefijo || evento.transaccionNomina || "Pago programado";
  const cuota =
    opciones.cuota || `cuota ${evento.numeroCuota}/${evento.totalCuotas}`;
  const fechaCorresponde = textoFechaCorrespondePago(evento);
  let notas = `${transaccion} — ${nombre} — ${cuota} — fecha corresponde ${fechaCorresponde}`;
  if (opciones.detalle) {
    notas += `. ${opciones.detalle}`;
  }
  return notas;
}

function esRolUsuario(opciones = {}) {
  if (opciones.esAdministrador === true) return false;
  const rol = (opciones.rol || "").toString().trim();
  return rol === "Usuario" || opciones.esUsuario === true;
}

function grupoCargoUsuario(cargo) {
  const g = dominicalNominaService.normalizarCargoDominical(cargo);
  if (g === "BODEGUERO") return "BODEGUERO";
  if (g === "VENDEDOR") return "VENDEDOR";
  return "OTRO";
}

function hoyCalendarioLocal() {
  const n = new Date();
  n.setHours(0, 0, 0, 0);
  return n;
}

async function assertUsuarioPuedePagarEvento(evento, opciones) {
  if (!esRolUsuario(opciones)) return;

  const hoy = hoyCalendarioLocal();
  if (!NOMINA_PRUEBA_PAGO_CUALQUIER_DIA && hoy.getDay() !== 0) {
    throw new Error(
      "El pago solo se habilita el domingo correspondiente, no en fechas antiguas o posteriores"
    );
  }

  if (evento.pagoAdicionalAutorizado) return;

  const cedula = (evento.cedulaBeneficiario || "").trim();
  const tms = cedula
    ? await TablaMaestraSalarial.findOne({ cedula }).lean()
    : null;
  const grupo = grupoCargoUsuario(tms?.cargo);
  if (grupo !== "VENDEDOR" && grupo !== "BODEGUERO") {
    return;
  }

  const mismos = await TablaMaestraSalarial.find({
    activo: { $ne: false },
  }).lean();
  const delGrupo = mismos
    .filter((r) => grupoCargoUsuario(r.cargo) === grupo)
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es"));
  const principal = delGrupo[0];
  if (!principal || String(principal.cedula || "").trim() !== cedula) {
    throw new Error(
      "El administrador debe autorizar el pago de este trabajador"
    );
  }
}

async function autorizarEventoFueraPlazo(eventoId, opciones = {}) {
  const evento = await EventoPagoProgramado.findById(eventoId);
  if (!evento) throw new Error("Evento programado no encontrado");
  if (evento.estado !== "Pendiente" && evento.estado !== "Parcial") {
    throw new Error("Solo se pueden autorizar eventos pendientes o parciales");
  }
  if (!eventoVentanaVencida(evento)) {
    throw new Error(
      "La ventana de pago aún no ha vencido; no requiere autorización"
    );
  }
  if (evento.pagoFueraPlazoAutorizado) {
    throw new Error("Este pago ya fue autorizado fuera de plazo");
  }

  evento.pagoFueraPlazoAutorizado = true;
  evento.autorizadoFueraPlazoPor = opciones.usuario || "";
  evento.fechaAutorizacionFueraPlazo = new Date();
  await evento.save();
  return evento;
}

async function autorizarPagoAdicional(eventoId, opciones = {}) {
  const evento = await EventoPagoProgramado.findById(eventoId);
  if (!evento) throw new Error("Evento programado no encontrado");
  if (evento.estado !== "Pendiente" && evento.estado !== "Parcial") {
    throw new Error("Solo se pueden autorizar eventos pendientes o parciales");
  }
  if (evento.pagoAdicionalAutorizado) {
    throw new Error("Este pago adicional ya fue autorizado");
  }

  evento.pagoAdicionalAutorizado = true;
  evento.autorizadoAdicionalPor = opciones.usuario || "";
  evento.fechaAutorizacionAdicional = new Date();
  evento.markModified("pagoAdicionalAutorizado");
  await evento.save();
  await EventoPagoProgramado.collection.updateOne(
    { _id: evento._id },
    {
      $set: {
        pagoAdicionalAutorizado: true,
        autorizadoAdicionalPor: opciones.usuario || "",
        fechaAutorizacionAdicional: new Date(),
      },
    }
  );
  return evento;
}

async function ejecutarEventoProgramado(eventoId, opciones = {}) {
  const evento = await EventoPagoProgramado.findById(eventoId);
  if (!evento) throw new Error("Evento programado no encontrado");
  if (evento.estado === "Ejecutado") {
    throw new Error("Esta cuota ya fue pagada en su totalidad");
  }
  if (evento.estado === "Anulado" || evento.estado === "Cancelado") {
    throw new Error("Este evento está anulado");
  }

  const regla = await ReglaPagoNomina.findById(evento.reglaPagoId);
  // El desembolso de un préstamo/anticipo se puede pagar aunque la regla ya
  // esté Finalizada: el descuento en nómina pudo cubrir el saldo antes de
  // entregar el dinero (p. ej. cierre automático de un pago con neto $0).
  const esDesembolsoDeReglaFinalizada =
    !!regla &&
    regla.tipoRegla === "D" &&
    evento.tipoRegla === "D" &&
    regla.estadoRegla === "Finalizada";
  if (!regla || (regla.estadoRegla !== "Autorizada" && !esDesembolsoDeReglaFinalizada)) {
    throw new Error("La regla de pago no está activa");
  }

  if (esEventoMontoVariable(evento, regla)) {
    return ejecutarEventoDominicalProgramado(evento, regla, opciones);
  }

  await assertUsuarioPuedePagarEvento(evento, opciones);

  const facturaId = evento.facturaProveedorId || regla.facturaProveedorId;
  if (regla.asociarFacturaPendiente && facturaId) {
    await validarFacturaParaPago(facturaId);
  }

  if (evento.cedulaBeneficiario) {
    const {
      recalcularPrestamosBeneficiario,
    } = require("../utils/proyeccionPagosTipoD");
    await recalcularPrestamosBeneficiario(evento.cedulaBeneficiario);
    const recargado = await EventoPagoProgramado.findById(evento._id);
    if (recargado) {
      evento.monto = recargado.monto;
      evento.montoBruto = recargado.montoBruto;
      evento.montoDescuento = recargado.montoDescuento;
      evento.omitirDescuentoPrestamo = recargado.omitirDescuentoPrestamo;
    }
  }

  const montoPendiente = redondear2(
    (Number(evento.monto) || 0) - (Number(evento.montoPagado) || 0)
  );
  let montoPagar = opciones.monto != null ? Number(opciones.monto) : montoPendiente;
  montoPagar = redondear2(montoPagar);

  if (montoPagar < -0.009) {
    throw new Error("Indique un monto mayor a cero");
  }
  if (montoPagar > montoPendiente + 0.01) {
    throw new Error(
      `El monto ($${montoPagar}) supera el saldo pendiente ($${montoPendiente})`
    );
  }

  const esDesembolsoAnticipo =
    (evento.tipoRegla === "D" || regla.tipoRegla === "D") &&
    esAnticipoNomina(evento.transaccionNomina || regla.transaccionNomina);
  const fuenteAnticipo = esDesembolsoAnticipo
    ? (regla.fuentesDescuentoPrestamo || []).find(
        (f) => f.seleccionado !== false && Number(f.monto) > 0
      )
    : null;
  let subCuenta = subCuentaPagoNomina({
    tipoRegla: evento.tipoRegla || regla.tipoRegla,
    transaccionNomina: evento.transaccionNomina || regla.transaccionNomina,
    tipoBeneficiario: regla.tipoBeneficiario,
    frecuencia: regla.frecuencia,
    transaccionEventoAnticipo: fuenteAnticipo
      ? fuenteAnticipo.transaccionNomina
      : undefined,
  });
  if (esDesembolsoAnticipo) {
    await asegurarSubCuentaAnticipo(subCuenta);
  }
  const tipoTransaccion =
    evento.tipoRegla === "A"
      ? TIPO_TRANSACCION_A
      : evento.tipoRegla === "D"
      ? "DESEMBOLSO_PRESTAMO_NOMINA"
      : TIPO_TRANSACCION;

  let { cuenta, tipoCuenta } = await resolverCuentaDesdeSubCuenta(subCuenta);
  // Tipo B o desembolso de anticipo con cuenta/subcuenta elegidas: el egreso va
  // a esa subcuenta (siempre contabilizado, para que aparezca en caja menor).
  const contableElegida =
    (evento.tipoRegla || regla.tipoRegla) === "B" || esDesembolsoAnticipo
      ? await resolverCuentaContableElegida(regla)
      : null;
  if (contableElegida) {
    subCuenta = contableElegida.subCuenta;
    cuenta = contableElegida.cuenta;
    tipoCuenta = contableElegida.tipoCuenta;
  }

  const montoYaPagado = Number(evento.montoPagado) || 0;
  const pagoCompletaCuota = montoPagar >= montoPendiente - 0.01;
  const lineasDescuento = pagoCompletaCuota
    ? await obtenerLineasDescuentoEvento(evento, regla)
    : [];
  const montoDescuento = redondear2(
    lineasDescuento.reduce((s, l) => s + (Number(l.monto) || 0), 0)
  );
  const separarDescuentos = pagoCompletaCuota && montoDescuento > 0.009;
  // Nómina (tipo A): los descuentos/cuotas se registran en caja en el acto con su
  // espejo en ANTICIPOS_NOMINAS_BALANCE; al pagar sale solo el neto.
  const modeloBalance = separarDescuentos && usaBalanceoTiempoReal(evento, regla);

  const montoBruto = redondear2(
    evento.montoBruto != null && Number(evento.montoBruto) > 0
      ? Number(evento.montoBruto)
      : (Number(evento.monto) || 0) + montoDescuento || montoPagar
  );

  if (
    !(montoPagar > 0.009) &&
    !(montoDescuento > 0.009) &&
    !(montoBruto > 0.009)
  ) {
    throw new Error("Indique un monto mayor a cero");
  }

  const valorSalida = modeloBalance
    ? montoPagar
    : separarDescuentos
    ? redondear2(montoBruto - montoYaPagado)
    : montoPagar;

  // Desembolso de préstamo/anticipo: la transacción va a la caja del día de la
  // fecha de desembolso, aunque se pague otro día.
  const fechaContable =
    (evento.tipoRegla || regla.tipoRegla) === "D"
      ? fechaCajaDelDia(regla.fechaDesembolso || evento.fechaProgramada) ||
        new Date()
      : new Date();
  // Fecha contable: la elegida al pagar, o la de la regla si se cambió a mano,
  // o la del pago (la de siempre). "fecha" (día de la caja menor) no cambia.
  const fechaContableTx = resolverFechaContable({
    fechaElegida: opciones.fechaContable,
    regla,
    porDefecto: fechaContable,
  });
  // Pago de nómina (tipo A) con la fecha contable cambiada a mano al pagar: sus
  // transacciones van a la caja menor de esa fecha (solo este pago).
  const moverACajaFechaContable =
    opciones.fechaContableEnCaja === true &&
    !!opciones.fechaContable &&
    (evento.tipoRegla || regla.tipoRegla) === "A";
  const fechaCaja = moverACajaFechaContable ? fechaContableTx : fechaContable;
  if (moverACajaFechaContable) {
    const sucursalCaja = opciones.sucursal || "matriz";
    const { inicio, fin } = rangoDiaEcuador(fechaCaja);
    const cajaCerrada = await CajaMenor.findOne({
      // cajaMenor.fecha se guarda como texto ISO ("2026-10-16T05:00:00.000Z").
      fecha: { $gte: inicio.toISOString(), $lt: fin.toISOString() },
      sucursal: sucursalCaja,
      estado: "Cerrada",
    }).lean();
    if (cajaCerrada) {
      throw new Error(
        `La caja menor del ${formatoFechaCalendario(inicio)} (${sucursalCaja}) está cerrada: ábrala o elija otra fecha contable`
      );
    }
  }
  const baseTx = {
    fecha: fechaCaja,
    fechaContable: fechaContableTx,
    sucursal: opciones.sucursal || "matriz",
    cliente: evento.nombreBeneficiario,
    beneficiario: evento.nombreBeneficiario,
    cedula: evento.cedulaBeneficiario,
    centroCosto: evento.centroCosto,
    isContabilizada: true,
    usuario: opciones.usuario || "",
  };

  const detallePago = separarDescuentos
    ? `Bruto: $${montoBruto.toFixed(2)}. Neto al empleado: $${montoPagar.toFixed(2)}. Descuentos: $${montoDescuento.toFixed(2)}.`
    : `${montoPagar < montoPendiente ? "(pago parcial). " : ""}Centro costo: ${
        evento.centroCosto || ""
      }.`;
  const notasRegla = textoNotas(
    evento.notas,
    regla.notas,
    opciones.notas,
    evento.nFacturaProveedor
      ? `Factura ${evento.nFacturaProveedor}`
      : regla.nFacturaProveedor
      ? `Factura ${regla.nFacturaProveedor}`
      : ""
  );
  const notasPago = construirNotasTransaccionNomina(evento, {
    detalle: [detallePago, notasRegla].filter(Boolean).join(" "),
    prefijo:
      (evento.tipoRegla || regla.tipoRegla) === "D"
        ? esDesembolsoAnticipo
          ? "Desembolso anticipo (egreso, no abona la deuda)"
          : "Desembolso préstamo (egreso, no abona la deuda)"
        : undefined,
  });

  let tx = null;
  if (valorSalida > 0.009) {
    tx = new TransaccionFinanciera({
      ...baseTx,
      valor: valorSalida,
      tipoPago: "Egreso",
      cuenta,
      tipoCuenta,
      subCuenta,
      tipoTransaccion,
      referenciaPrestamo:
        (evento.tipoRegla || regla.tipoRegla) === "D"
          ? String(regla._id)
          : undefined,
      notas: notasPago,
      numFactura: evento.nFacturaProveedor || regla.nFacturaProveedor || "",
      proveedor:
        regla.tipoBeneficiario === "Externo"
          ? evento.nombreBeneficiario
          : "",
      ordenCompra: evento.nSolicitudFactura || regla.nSolicitudFactura || undefined,
      // Desembolso de préstamo/anticipo: "ANT-0008 MARIA SALAZAR" y tipo de documento.
      ...((evento.tipoRegla || regla.tipoRegla) === "D"
        ? {
            numDocumento: [
              (regla.codigoPrestamo || evento.codigoPrestamo || "").trim(),
              (evento.nombreBeneficiario || regla.nombreBeneficiario || "").trim(),
            ]
              .filter(Boolean)
              .join(" "),
            documentoVenta: esDesembolsoAnticipo ? "Anticipo" : "Préstamo",
          }
        : {}),
    });
    await tx.save();
  }

  let transaccionesDescuento = [];
  let balanceAlPagar = null;
  if (modeloBalance) {
    try {
      balanceAlPagar = await registrarDescuentosAlPagar(evento, lineasDescuento, {
        usuario: opciones.usuario,
        sucursal: baseTx.sucursal,
        fechaContable: fechaContableTx,
        fechaCaja: moverACajaFechaContable ? fechaCaja : undefined,
        transaccionPagoId: tx ? tx._id : undefined,
      });
    } catch (e) {
      if (tx) await TransaccionFinanciera.deleteOne({ _id: tx._id }).catch(() => null);
      throw e;
    }
  } else if (separarDescuentos) {
    transaccionesDescuento = await registrarTransaccionesDescuento(baseTx, lineasDescuento, cuenta, evento);
  }
  const txReferencia = tx || transaccionesDescuento[0] || null;

  let pagoFactura = null;
  if (regla.asociarFacturaPendiente && facturaId) {
    pagoFactura = await aplicarPagoFacturaProveedor({
      facturaId,
      monto: montoPagar,
      evento,
      transaccion: txReferencia,
      usuario: opciones.usuario || "",
      observacion: esDesembolsoAnticipo
        ? `Anticipo${regla.codigoPrestamo ? ` ${regla.codigoPrestamo}` : ""}`
        : undefined,
    });
    if (esDesembolsoAnticipo && pagoFactura) {
      await saldarAnticipoAplicadoAFactura(regla, montoPagar, txReferencia, opciones);
    }
  }

  // Comprobante de pago (módulo Comprobante de pago) con el egreso y sus descuentos.
  const tipoPagoComprobante = evento.tipoRegla || regla.tipoRegla;
  const comprobantePago = await crearComprobantePagoSeguro({
    evento,
    regla,
    transaccion: tx,
    transaccionesDescuento,
    deducciones: balanceAlPagar ? balanceAlPagar.detalle : undefined,
    montoPagado: montoPagar,
    concepto:
      tipoPagoComprobante === "D"
        ? esDesembolsoAnticipo
          ? "Desembolso anticipo"
          : "Desembolso préstamo"
        : tipoPagoComprobante === "A"
        ? "Pago de nómina"
        : "Pago nómina (otros pagos)",
    opciones: { usuario: opciones.usuario, sucursal: baseTx.sucursal },
  });

  evento.pagosParciales = evento.pagosParciales || [];
  evento.pagosParciales.push({
    monto: montoPagar,
    fecha: new Date(),
    transaccionFinancieraId: txReferencia ? txReferencia._id : undefined,
    ejecutadoPor: opciones.usuario || "",
    notas: textoNotas(evento.notas, regla.notas, opciones.notas),
    comprobantePagoId: comprobantePago ? comprobantePago._id : undefined,
    comprobantePagoNumero: comprobantePago ? comprobantePago.numero : undefined,
  });

  evento.montoPagado = redondear2(montoYaPagado + montoPagar);
  evento.transaccionFinancieraId = txReferencia ? txReferencia._id : undefined;
  evento.ejecutadoPor = opciones.usuario || "";
  evento.fechaEjecucion = new Date();

  if (evento.montoPagado >= (Number(evento.monto) || 0) - 0.01) {
    evento.estado = "Ejecutado";
    evento.montoPagado = Number(evento.monto);
  } else {
    evento.estado = "Parcial";
  }
  await evento.save();

  if (modeloBalance) {
    // Abonos: cuotas registradas ahora y anticipos (que no generan caja).
    for (const ab of balanceAlPagar.abonos) {
      // eslint-disable-next-line no-await-in-loop
      await registrarAbonosPrestamo(evento, [{ ...ab.linea, monto: ab.monto }], {
        usuario: opciones.usuario || "",
        transaccionId: ab.transaccionId,
      });
    }
  } else if (separarDescuentos) {
    const lineasPrestamo = lineasDescuento.filter((l) => {
      if (l.tipoTransaccion === "DESCUENTO_PRESTAMO_NOMINA") return true;
      const tx = (l.transaccionNomina || "").toLowerCase();
      const et = (l.etiqueta || "").toLowerCase();
      return (
        tx.includes("prestamo") ||
        tx.includes("préstamo") ||
        tx.includes("anticipo") ||
        et.includes("préstamo") ||
        et.includes("prestamo") ||
        et.includes("anticipo")
      );
    });
    if (lineasPrestamo.length) {
      const txPrestamo = transaccionesDescuento.find(
        (t) =>
          t.tipoTransaccion === "DESCUENTO_PRESTAMO_NOMINA" ||
          esSubCuentaPrestamoNomina(t.subCuenta)
      );
      await registrarAbonosPrestamo(evento, lineasPrestamo, {
        usuario: opciones.usuario || "",
        transaccionId: txPrestamo?._id || transaccionesDescuento[0]?._id,
      });
    }
  }

  const pendientesRegla = await EventoPagoProgramado.countDocuments({
    reglaPagoId: regla._id,
    estado: { $in: ["Pendiente", "Parcial"] },
  });
  const esDesembolsoPrestamo =
    (evento.tipoRegla || regla.tipoRegla) === "D";
  if (
    !esDesembolsoPrestamo &&
    pendientesRegla === 0 &&
    (regla.modalidadMonto === "Finito" ||
      regla.vigenciaRegla === "Unica vez" ||
      regla.frecuencia === "Anual")
  ) {
    regla.estadoRegla = "Finalizada";
    await regla.save();
  }

  const puedeExtender = tipoANominaService.puedeOfrecerExtension(
    evento,
    regla,
    pendientesRegla
  );

  return {
    evento,
    transaccion: tx,
    transaccionesDescuento,
    pagoFactura,
    comprobantePago,
    montoPagado: montoPagar,
    saldoPendiente: redondear2(Number(evento.monto) - evento.montoPagado),
    puedeExtender,
    reglaPagoId: String(regla._id),
    cuotasExtension: puedeExtender
      ? tipoANominaService.CUOTAS_EXTENSION_ASIGNACION
      : 0,
  };
}

/** Rango [00:00, 24:00) del día en Ecuador (UTC-5) de una fecha. */
function rangoDiaEcuador(fecha) {
  const ms = new Date(fecha).getTime() - 5 * 3600 * 1000;
  const d = new Date(ms);
  const inicio = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 5, 0, 0));
  const fin = new Date(inicio.getTime() + 24 * 3600 * 1000);
  return { inicio, fin };
}

/** Transacciones financieras que generó el pago de un evento ejecutado. */
async function transaccionesDelPagoEjecutado(evento) {
  const ids = new Set();
  (evento.pagosParciales || []).forEach((p) => {
    if (p.transaccionFinancieraId) ids.add(String(p.transaccionFinancieraId));
  });
  if (evento.transaccionFinancieraId) ids.add(String(evento.transaccionFinancieraId));
  // Descuentos y cuotas registrados en caja (par Ingreso + espejo ANTICIPOS_NOMINAS_BALANCE).
  (evento.descuentosAplicados || []).forEach((a) => {
    if (a.transaccionIngresoId) ids.add(String(a.transaccionIngresoId));
    if (a.transaccionEspejoId) ids.add(String(a.transaccionEspejoId));
  });

  const principales = ids.size
    ? await TransaccionFinanciera.find({ _id: { $in: [...ids] } })
    : [];
  const filtros = [];
  // Pagos nuevos: egreso y descuentos comparten el número de comprobante (CP...).
  const numerosCP = (evento.pagosParciales || [])
    .map((p) => p.comprobantePagoNumero)
    .filter(Boolean);
  if (numerosCP.length) filtros.push({ rCajaId: { $in: numerosCP } });
  // Pagos anteriores al comprobante: descuentos guardados en el mismo instante que el egreso.
  principales.forEach((t) => {
    if (!t.createdAt || !t.cedula) return;
    filtros.push({
      cedula: t.cedula,
      tipoTransaccion: { $in: ["DESCUENTO_NOMINA", "DESCUENTO_PRESTAMO_NOMINA"] },
      createdAt: {
        $gte: new Date(t.createdAt.getTime() - 5000),
        $lte: new Date(t.createdAt.getTime() + 5000),
      },
    });
  });
  const extra = filtros.length ? await TransaccionFinanciera.find({ $or: filtros }) : [];
  const porId = new Map();
  [...principales, ...extra].forEach((t) => porId.set(String(t._id), t));
  return [...porId.values()];
}

/**
 * Antes de eliminar el pago de un desembolso de préstamo/anticipo, comprueba que
 * los valores cuadren y que el préstamo no tenga movimientos posteriores; si algo
 * no coincide se rechaza para no descuadrar el préstamo.
 */
async function validarEliminacionDesembolso(evento, regla, transacciones) {
  const etiqueta = (regla && regla.codigoPrestamo) || evento.codigoPrestamo || "el préstamo";
  if (!regla || regla.tipoRegla !== "D") {
    throw new Error("No se encontró el préstamo/anticipo de este desembolso");
  }
  if (["Anulada", "Cancelada"].includes(regla.estadoRegla)) {
    throw new Error(`${etiqueta} está ${regla.estadoRegla}: no se puede eliminar su desembolso`);
  }

  // 1) Sin abonos: descuentos en nómina, cobros, abonos extraordinarios ni aplicado a factura.
  const abonos = regla.abonosPrestamo || [];
  const totalAbonos = redondear2(abonos.reduce((s, a) => s + (Number(a.monto) || 0), 0));
  if (abonos.length || (regla.cuotasPagadasPrestamo || []).length) {
    throw new Error(
      `${etiqueta} ya tiene ${abonos.length || regla.cuotasPagadasPrestamo.length} abono(s)/cuota(s) pagada(s)` +
        (totalAbonos > 0.009 ? ` por $${totalAbonos.toFixed(2)}` : "") +
        ": no se puede eliminar el desembolso sin revertir primero esos pagos"
    );
  }
  const EventoCobroPrestamo = require("../models/eventoCobroPrestamo");
  const cobrosPagados = await EventoCobroPrestamo.countDocuments({
    reglaPagoId: regla._id,
    $or: [{ montoPagado: { $gt: 0.009 } }, { estado: { $in: ["Ejecutado", "Parcial"] } }],
  });
  if (cobrosPagados) {
    throw new Error(`${etiqueta} ya tiene ${cobrosPagados} cobro(s) registrado(s): no se puede eliminar el desembolso`);
  }

  // 2) El saldo del préstamo debe seguir completo (no se ha cobrado nada).
  const deuda = redondear2(
    Number(regla.montoTotalDeuda) || Number(regla.montoPrestado) || Number(regla.monto) || 0
  );
  if (
    regla.saldoPendientePrestamo != null &&
    Math.abs(redondear2(regla.saldoPendientePrestamo) - deuda) > 0.01
  ) {
    throw new Error(
      `El saldo de ${etiqueta} ($${redondear2(regla.saldoPendientePrestamo).toFixed(2)}) no coincide con su deuda ($${deuda.toFixed(2)}): no se puede eliminar el desembolso`
    );
  }

  // 3) Las transacciones deben ser solo el egreso del desembolso de ESTE préstamo.
  if (!transacciones.length) {
    throw new Error("No se encontraron las transacciones financieras del desembolso");
  }
  const ajenas = transacciones.filter(
    (t) =>
      t.tipoTransaccion !== "DESEMBOLSO_PRESTAMO_NOMINA" ||
      (t.referenciaPrestamo && String(t.referenciaPrestamo) !== String(regla._id))
  );
  if (ajenas.length) {
    throw new Error(
      `El pago tiene ${ajenas.length} transacción(es) que no son del desembolso de ${etiqueta}: revise antes de eliminar`
    );
  }

  // 4) Montos: transacciones = monto pagado del evento = monto prestado.
  const totalTx = redondear2(transacciones.reduce((s, t) => s + (Number(t.valor) || 0), 0));
  const pagadoEvento = redondear2(evento.montoPagado);
  const prestado = redondear2(Number(regla.montoPrestado) || Number(evento.monto) || 0);
  if (Math.abs(totalTx - pagadoEvento) > 0.01 || Math.abs(pagadoEvento - prestado) > 0.01) {
    throw new Error(
      `Los valores no cuadran (transacciones $${totalTx.toFixed(2)}, pagado en el evento $${pagadoEvento.toFixed(2)}, monto prestado $${prestado.toFixed(2)}): no se elimina el desembolso`
    );
  }
}

/**
 * Elimina un pago ya ejecutado: borra sus transacciones financieras y el evento,
 * revierte los abonos a préstamos que hicieron sus descuentos y anula su comprobante de pago.
 * Solo administradores. No aplica a pagos dominicales, desembolsos de préstamos/anticipos
 * ni pagos asociados a facturas de proveedor, ni si la caja menor del día está cerrada.
 */
async function eliminarPagoEjecutado(eventoId, opciones = {}) {
  if (opciones.esAdministrador !== true) {
    throw new Error("Solo un administrador puede eliminar un pago ejecutado");
  }
  const evento = await EventoPagoProgramado.findById(eventoId);
  if (!evento) throw new Error("Evento programado no encontrado");
  if (evento.estado !== "Ejecutado") {
    throw new Error("Solo se pueden eliminar pagos en estado Ejecutado");
  }
  const regla = await ReglaPagoNomina.findById(evento.reglaPagoId);
  const tipo = evento.tipoRegla || (regla && regla.tipoRegla);
  const esDesembolso = tipo === "D";
  if (esEventoMontoVariable(evento, regla)) {
    throw new Error("No se puede eliminar un pago dominical ya liquidado");
  }
  if (evento.facturaProveedorId || (regla && regla.asociarFacturaPendiente && regla.facturaProveedorId)) {
    throw new Error("No se puede eliminar un pago asociado a una factura de proveedor");
  }

  const transacciones = await transaccionesDelPagoEjecutado(evento);
  if (esDesembolso) {
    await validarEliminacionDesembolso(evento, regla, transacciones);
  }

  // No tocar cajas menores ya cerradas.
  for (const t of transacciones) {
    if (!t.fecha) continue;
    const { inicio, fin } = rangoDiaEcuador(t.fecha);
    // eslint-disable-next-line no-await-in-loop
    const cerrada = await CajaMenor.findOne({
      // cajaMenor.fecha se guarda como texto ISO ("2026-10-16T05:00:00.000Z").
      fecha: { $gte: inicio.toISOString(), $lt: fin.toISOString() },
      sucursal: t.sucursal || "matriz",
      estado: "Cerrada",
    }).lean();
    if (cerrada) {
      throw new Error(
        `La caja menor del ${formatoFechaCalendario(inicio)} (${t.sucursal || "matriz"}) está cerrada: ábrala antes de eliminar el pago`
      );
    }
  }

  // Revertir abonos a préstamos hechos con los descuentos de este pago.
  const { registrarBitacoraPrestamo } = require("../utils/bitacoraPrestamoNomina");
  const { recalcularPrestamosBeneficiario } = require("../utils/proyeccionPagosTipoD");
  const prestamos = await ReglaPagoNomina.find({
    tipoRegla: "D",
    "abonosPrestamo.eventoPagoId": evento._id,
  });
  const prestamosRevertidos = [];
  for (const reglaD of prestamos) {
    const abonos = (reglaD.abonosPrestamo || []).filter(
      (a) => String(a.eventoPagoId) === String(evento._id)
    );
    const monto = redondear2(abonos.reduce((s, a) => s + (Number(a.monto) || 0), 0));
    if (!(monto > 0.009)) continue;
    const saldoAntes = redondear2(Number(reglaD.saldoPendientePrestamo) || 0);
    reglaD.saldoPendientePrestamo = redondear2(saldoAntes + monto);
    reglaD.abonosPrestamo = (reglaD.abonosPrestamo || []).filter(
      (a) => String(a.eventoPagoId) !== String(evento._id)
    );
    if (reglaD.estadoRegla === "Finalizada" && reglaD.saldoPendientePrestamo > 0.009) {
      reglaD.estadoRegla = "Autorizada";
    }
    // eslint-disable-next-line no-await-in-loop
    await reglaD.save();
    // eslint-disable-next-line no-await-in-loop
    await registrarBitacoraPrestamo({
      regla: reglaD,
      tipoMovimiento: "Reverso descuento nomina",
      monto,
      saldoAntes,
      saldoDespues: reglaD.saldoPendientePrestamo,
      eventoPagoId: evento._id,
      ejecutadoPor: opciones.usuario || "",
      notas: `Pago eliminado: ${evento.transaccionNomina || "nómina"} cuota ${evento.numeroCuota}/${evento.totalCuotas}`,
    });
    prestamosRevertidos.push({
      codigo: reglaD.codigoPrestamo || String(reglaD._id),
      monto,
      saldo: reglaD.saldoPendientePrestamo,
    });
  }

  // Anular el comprobante de pago del pago eliminado.
  const comprobantesIds = (evento.pagosParciales || [])
    .map((p) => p.comprobantePagoId)
    .filter(Boolean);
  const comprobantesNumeros = (evento.pagosParciales || [])
    .map((p) => p.comprobantePagoNumero)
    .filter(Boolean);
  if (comprobantesIds.length) {
    const comps = await ComprobantePago.find({ _id: { $in: comprobantesIds } });
    for (const c of comps) {
      c.estadoComprobante = "Anulado";
      c.observaciones = `${c.observaciones || ""}.. Documento Anulado: pago de nómina eliminado por ${
        opciones.usuario || "administrador"
      }`;
      // eslint-disable-next-line no-await-in-loop
      await c.save();
    }
  }

  const resumenTransacciones = transacciones.map((t) => ({
    subCuenta: t.subCuenta,
    valor: t.valor,
    tipoTransaccion: t.tipoTransaccion,
  }));
  if (transacciones.length) {
    await TransaccionFinanciera.deleteMany({ _id: { $in: transacciones.map((t) => t._id) } });
  }
  if (esDesembolso) {
    // El desembolso es único por préstamo: el evento vuelve a Pendiente para poder
    // pagarse de nuevo. El préstamo (monto, saldo, cuotas) no se modifica.
    await EventoPagoProgramado.updateOne(
      { _id: evento._id },
      {
        $set: { estado: "Pendiente", montoPagado: 0, pagosParciales: [] },
        $unset: { transaccionFinancieraId: "", ejecutadoPor: "", fechaEjecucion: "" },
      }
    );
  } else {
    await EventoPagoProgramado.deleteOne({ _id: evento._id });
  }

  if (evento.cedulaBeneficiario && prestamosRevertidos.length) {
    await recalcularPrestamosBeneficiario(evento.cedulaBeneficiario);
  }

  console.log(
    `[Nómina] Pago eliminado por ${opciones.usuario || "?"}: evento ${evento._id} (${evento.nombreBeneficiario}, ${evento.transaccionNomina} ${evento.numeroCuota}/${evento.totalCuotas}), ${transacciones.length} transacción(es)`
  );

  return {
    eventoId: String(evento._id),
    beneficiario: evento.nombreBeneficiario,
    esDesembolso,
    eventoReabierto: esDesembolso,
    transaccionesEliminadas: resumenTransacciones,
    comprobantesAnulados: comprobantesNumeros,
    prestamosRevertidos,
  };
}

function etiquetaReglaDescuento(reglaC) {
  if (esDescuentosGenerales(reglaC.transaccionNomina)) {
    return reglaC.conceptoDescuento || reglaC.transaccionNomina || "Descuento";
  }
  return "Seguridad social (aporte personal)";
}

function montoDescuentoEvento(evento) {
  const descGuardado = redondear2(Number(evento.montoDescuento) || 0);
  const bruto =
    evento.montoBruto != null ? redondear2(Number(evento.montoBruto)) : 0;
  const neto = redondear2(Number(evento.monto) || 0);
  const descPorDiferencia = bruto > neto + 0.009 ? redondear2(bruto - neto) : 0;
  return Math.max(descGuardado, descPorDiferencia);
}

async function registrarTransaccionesDescuento(baseTx, lineas, cuentaPago, evento) {
  const creadas = [];
  for (const linea of lineas || []) {
    const monto = redondear2(linea.monto);
    if (!(monto > 0.009)) continue;
    const subCuentaDesc =
      linea.subCuenta ||
      subCuentaDescuentoNomina(linea.transaccionNomina, undefined, evento && evento.transaccionNomina) ||
      SUB_CUENTA_DESCUENTO;
    const cuentaDesc = await resolverCuentaDesdeSubCuenta(subCuentaDesc);
    const tipoCuentaDesc = esSubCuentaPrestamoNomina(subCuentaDesc)
      ? "Ingresos"
      : cuentaDesc.tipoCuenta || "Ingresos";
    // Descuento de préstamo/anticipo: la cuota es la del préstamo, no la del pago de nómina.
    const reglaPrestamo = linea.reglaDescuentoId
      ? await ReglaPagoNomina.findById(linea.reglaDescuentoId).lean()
      : null;
    const cuotaPrestamo =
      reglaPrestamo && reglaPrestamo.tipoRegla === "D"
        ? require("../utils/proyeccionPagosTipoD").textoCuotaPrestamoEvento(
            reglaPrestamo,
            evento
          )
        : "";
    const txDesc = new TransaccionFinanciera({
      ...baseTx,
      centroCosto: linea.centroCosto || baseTx.centroCosto,
      valor: monto,
      tipoPago: "Ingreso",
      cuenta: cuentaDesc.cuenta || cuentaPago,
      tipoCuenta: tipoCuentaDesc,
      subCuenta: subCuentaDesc,
      tipoTransaccion: linea.tipoTransaccion || TIPO_TRANSACCION_DESCUENTO,
      referenciaPrestamo: linea.reglaDescuentoId
        ? String(linea.reglaDescuentoId)
        : undefined,
      notas: construirNotasTransaccionNomina(evento, {
        prefijo: linea.tipoTransaccion === "DESCUENTO_PRESTAMO_NOMINA"
          ? "Abono préstamo nómina"
          : "Descuento nómina",
        cuota: cuotaPrestamo || undefined,
        detalle: textoNotas(linea.etiqueta || "Descuento", linea.notas),
      }),
    });
    await txDesc.save();
    creadas.push(txDesc);
  }
  return creadas;
}

// ===================== Balanceo en tiempo real (ANTICIPOS_NOMINAS_BALANCE) =====================

/** Identificador estable de una línea de descuento dentro de un pago. */
function claveLineaDescuento(linea) {
  if (linea.reglaCId) return `C:${linea.reglaCId}`;
  if (linea.reglaDescuentoId) return `D:${linea.reglaDescuentoId}`;
  return "G";
}

/** Descuento (multa, seguridad social...) | Prestamo (cuota) | Anticipo. */
function tipoLineaDescuento(linea) {
  if (linea.tipoTransaccion === "DESCUENTO_PRESTAMO_NOMINA" || linea.reglaDescuentoId) {
    return linea.conceptoDescuento === "Anticipo" ? "Anticipo" : "Prestamo";
  }
  return "Descuento";
}

/**
 * Líneas que solo se registran en caja al pagar la nómina (no antes):
 * - Anticipos: ya salieron de caja al entregarse.
 * - Seguridad social (1.3.3 Nominas_Seguridad Social): el descuento solo procede al pagar.
 */
function motivoSoloAlPagar(linea, tipo) {
  if (tipo === "Anticipo") {
    return "Los anticipos ya salieron de caja al entregarse: se descuentan del sueldo al pagar la nómina";
  }
  if (linea && linea.subCuenta === SUBCUENTAS_NOMINA.SEGURIDAD_SOCIAL) {
    return "El descuento de seguridad social se registra en caja solo al pagar la nómina";
  }
  return null;
}

function montoAplicadoClave(evento, clave) {
  return redondear2(
    (evento.descuentosAplicados || [])
      .filter((a) => a.clave === clave)
      .reduce((s, a) => s + (Number(a.monto) || 0), 0)
  );
}

/** Solo los pagos de nómina (tipo A) usan el balanceo en tiempo real. */
function usaBalanceoTiempoReal(evento, regla) {
  return (evento.tipoRegla || (regla && regla.tipoRegla)) === "A";
}

function notasDescuentoBalance(evento, linea, tipo) {
  return textoNotas(
    `${tipo === "Prestamo" ? "Cuota préstamo" : "Descuento nómina"} — ${evento.nombreBeneficiario || ""}`,
    linea.etiqueta,
    `Pago ${evento.transaccionNomina || "nómina"} cuota ${evento.numeroCuota}/${evento.totalCuotas}`,
    linea.notas
  );
}

/**
 * Registra en caja el par (Ingreso + espejo) de una línea y lo guarda en el evento
 * (sin guardar el evento: lo hace quien llama).
 */
async function registrarParLinea(evento, linea, monto, opciones = {}) {
  const tipo = tipoLineaDescuento(linea);
  const subCuentaIng =
    linea.subCuenta ||
    subCuentaDescuentoNomina(linea.transaccionNomina, undefined, evento.transaccionNomina) ||
    SUB_CUENTA_DESCUENTO;
  const cuentaIng = await resolverCuentaDesdeSubCuenta(subCuentaIng);
  const fechaContable = resolverFechaContable({
    fechaElegida: opciones.fechaContable,
    regla: null,
    porDefecto: new Date(),
  });
  const par = await balanceNomina.registrarParBalance({
    base: {
      // Día de caja menor: el del pago, o el de la fecha contable si se cambió al pagar.
      fecha: opciones.fechaCaja || new Date(),
      fechaContable,
      sucursal: opciones.sucursal || "matriz",
      nombre: evento.nombreBeneficiario,
      cedula: evento.cedulaBeneficiario,
      centroCosto: linea.centroCosto || evento.centroCosto,
      usuario: opciones.usuario || "",
    },
    ingreso: {
      valor: monto,
      cuenta: cuentaIng.cuenta,
      tipoCuenta: esSubCuentaPrestamoNomina(subCuentaIng) ? "Ingresos" : cuentaIng.tipoCuenta || "Ingresos",
      subCuenta: subCuentaIng,
      tipoTransaccion: linea.tipoTransaccion || TIPO_TRANSACCION_DESCUENTO,
      referenciaPrestamo: linea.reglaDescuentoId ? String(linea.reglaDescuentoId) : undefined,
    },
    tipoDocumento: tipo === "Prestamo" ? "Cuota préstamo" : "Descuento nómina",
    notas: notasDescuentoBalance(evento, linea, tipo),
    // Registrado antes del pago: solo el ingreso; el espejo se crea al pagar la nómina.
    sinEspejo: !opciones.alPagar,
  });
  const aplicado = {
    clave: claveLineaDescuento(linea),
    tipo,
    etiqueta: linea.etiqueta || "",
    monto,
    documento: par.codigo,
    reglaDescuentoId: linea.reglaDescuentoId || linea.reglaCId || undefined,
    transaccionIngresoId: par.ingreso._id,
    transaccionEspejoId: par.espejo ? par.espejo._id : undefined,
    fecha: new Date(),
    fechaContable,
    aplicadoPor: opciones.usuario || "",
    alPagar: !!opciones.alPagar,
  };
  evento.descuentosAplicados = evento.descuentosAplicados || [];
  evento.descuentosAplicados.push(aplicado);
  return { aplicado, par };
}

/** Deshace en el préstamo el abono que hizo una transacción (cuota cobrada en el acto). */
async function revertirAbonoPorTransaccion(reglaDId, transaccionId, evento, opciones = {}) {
  if (!reglaDId || !transaccionId) return null;
  const reglaD = await ReglaPagoNomina.findById(reglaDId);
  if (!reglaD) return null;
  const abonos = (reglaD.abonosPrestamo || []).filter(
    (a) => String(a.transaccionFinancieraId) === String(transaccionId)
  );
  const monto = redondear2(abonos.reduce((s, a) => s + (Number(a.monto) || 0), 0));
  if (!(monto > 0.009)) return null;
  const saldoAntes = redondear2(Number(reglaD.saldoPendientePrestamo) || 0);
  reglaD.saldoPendientePrestamo = redondear2(saldoAntes + monto);
  reglaD.abonosPrestamo = (reglaD.abonosPrestamo || []).filter(
    (a) => String(a.transaccionFinancieraId) !== String(transaccionId)
  );
  if (reglaD.estadoRegla === "Finalizada" && reglaD.saldoPendientePrestamo > 0.009) {
    reglaD.estadoRegla = "Autorizada";
  }
  await reglaD.save();
  const { registrarBitacoraPrestamo } = require("../utils/bitacoraPrestamoNomina");
  await registrarBitacoraPrestamo({
    regla: reglaD,
    tipoMovimiento: "Reverso descuento nomina",
    monto,
    saldoAntes,
    saldoDespues: reglaD.saldoPendientePrestamo,
    eventoPagoId: evento._id,
    ejecutadoPor: opciones.usuario || "",
    notas: opciones.notas || "Cuota cobrada revertida",
  });
  return { codigo: reglaD.codigoPrestamo || String(reglaD._id), monto, saldo: reglaD.saldoPendientePrestamo };
}

/**
 * Registro anticipado (botón Aplicar/Cobrar y descuento C de valor único al
 * autorizar) desactivado: el Ingreso y su espejo se crean al pagar la nómina.
 */
const REGISTRO_ANTICIPADO_DESCUENTOS = false;

/** Líneas de descuento de un pago con su estado (registrada en caja o pendiente). */
async function lineasDescuentoConEstado(eventoId) {
  const evento = await EventoPagoProgramado.findById(eventoId);
  if (!evento) throw new Error("Evento programado no encontrado");
  const regla = await ReglaPagoNomina.findById(evento.reglaPagoId);
  const variable = esEventoMontoVariable(evento, regla);
  const abierto = ["Pendiente", "Parcial"].includes(evento.estado);
  const lineas = abierto && !variable ? await obtenerLineasDescuentoEvento(evento, regla) : [];
  const vistos = new Set();
  const resultado = lineas.map((l) => {
    const clave = claveLineaDescuento(l);
    vistos.add(clave);
    const tipo = tipoLineaDescuento(l);
    const aplicados = (evento.descuentosAplicados || []).filter((a) => a.clave === clave);
    const montoAplicado = redondear2(aplicados.reduce((s, a) => s + (Number(a.monto) || 0), 0));
    const pendiente = redondear2(Math.max(0, (Number(l.monto) || 0) - montoAplicado));
    const soloAlPagar = motivoSoloAlPagar(l, tipo);
    return {
      clave,
      tipo,
      etiqueta: l.etiqueta || "Descuento",
      subCuenta: l.subCuenta || "",
      monto: redondear2(l.monto),
      montoAplicado,
      pendiente,
      aplicados,
      soloAlPagar,
      // Anticipos y seguridad social: solo se registran al pagar.
      // Todos los descuentos y cuotas se registran en caja solo al pagar la nómina
      // (Ingreso + espejo con la fecha contable del pago): no hay registro anticipado.
      puedeAplicar: false,
    };
  });
  // Registrados que ya no figuran como línea (p. ej. la regla cambió): se muestran igual.
  (evento.descuentosAplicados || []).forEach((a) => {
    if (vistos.has(a.clave)) return;
    vistos.add(a.clave);
    const aplicados = evento.descuentosAplicados.filter((x) => x.clave === a.clave);
    resultado.push({
      clave: a.clave,
      tipo: a.tipo,
      etiqueta: a.etiqueta,
      monto: redondear2(aplicados.reduce((s, x) => s + (Number(x.monto) || 0), 0)),
      montoAplicado: redondear2(aplicados.reduce((s, x) => s + (Number(x.monto) || 0), 0)),
      pendiente: 0,
      aplicados,
      puedeAplicar: false,
    });
  });
  return {
    eventoId: String(evento._id),
    estado: evento.estado,
    montoBruto: redondear2(evento.montoBruto != null ? evento.montoBruto : Number(evento.monto) || 0),
    netoAPagar: redondear2(Number(evento.monto) || 0),
    variable,
    usaBalanceo: usaBalanceoTiempoReal(evento, regla),
    lineas: resultado,
  };
}

/**
 * Registra en el acto un descuento o una cuota de préstamo de un pago de nómina
 * pendiente: Ingreso + Egreso espejo (ANT-XXXX). La cuota además abona el préstamo.
 */
async function aplicarDescuentoEvento(eventoId, clave, opciones = {}) {
  if (!REGISTRO_ANTICIPADO_DESCUENTOS) {
    throw new Error(
      "Los descuentos y cuotas se registran en caja al pagar la nómina, con la fecha contable de ese pago"
    );
  }
  const evento = await EventoPagoProgramado.findById(eventoId);
  if (!evento) throw new Error("Evento programado no encontrado");
  if (!["Pendiente", "Parcial"].includes(evento.estado)) {
    throw new Error("Solo se pueden registrar descuentos de pagos pendientes");
  }
  const regla = await ReglaPagoNomina.findById(evento.reglaPagoId);
  if (!usaBalanceoTiempoReal(evento, regla)) {
    throw new Error("El registro en el acto aplica solo a pagos de nómina (tipo A)");
  }
  if (esEventoMontoVariable(evento, regla)) {
    throw new Error("En pagos dominicales los descuentos se registran al liquidar el domingo");
  }
  if (opciones.fechaCaja) {
    // Va a la caja menor de otra fecha: no se puede si esa caja ya está cerrada.
    const sucursalCaja = opciones.sucursal || "matriz";
    const { inicio, fin } = rangoDiaEcuador(opciones.fechaCaja);
    const cajaCerrada = await CajaMenor.findOne({
      fecha: { $gte: inicio.toISOString(), $lt: fin.toISOString() },
      sucursal: sucursalCaja,
      estado: "Cerrada",
    }).lean();
    if (cajaCerrada) {
      throw new Error(
        `La caja menor del ${formatoFechaCalendario(inicio)} (${sucursalCaja}) está cerrada: el descuento se registrará al pagar la nómina`
      );
    }
  }
  const lineas = await obtenerLineasDescuentoEvento(evento, regla);
  const linea = lineas.find((l) => claveLineaDescuento(l) === clave);
  if (!linea) throw new Error("El descuento ya no existe en este pago");
  const tipo = tipoLineaDescuento(linea);
  const soloAlPagar = motivoSoloAlPagar(linea, tipo);
  if (soloAlPagar) throw new Error(soloAlPagar);
  const yaAplicado = montoAplicadoClave(evento, clave);
  const monto = redondear2((Number(linea.monto) || 0) - yaAplicado);
  if (!(monto > 0.009)) throw new Error("Este descuento ya está registrado en caja");

  // Tope: lo registrado no puede superar el sueldo de este pago.
  const bruto = redondear2(
    evento.montoBruto != null && Number(evento.montoBruto) > 0
      ? evento.montoBruto
      : (Number(evento.monto) || 0) + (Number(evento.montoDescuento) || 0)
  );
  const totalAplicado = redondear2(
    (evento.descuentosAplicados || []).reduce((s, a) => s + (Number(a.monto) || 0), 0)
  );
  if (bruto > 0.009 && totalAplicado + monto > bruto + 0.01) {
    throw new Error(
      `Las deducciones de esta semana (${(totalAplicado + monto).toFixed(2)}) superarían el sueldo (${bruto.toFixed(2)})`
    );
  }

  const { aplicado } = await registrarParLinea(evento, linea, monto, opciones);
  try {
    await evento.save();
    if (tipo === "Prestamo") {
      await registrarAbonosPrestamo(evento, [{ ...linea, monto }], {
        usuario: opciones.usuario || "",
        transaccionId: aplicado.transaccionIngresoId,
      });
    }
  } catch (e) {
    // Todo o nada: si falla el abono, se quita el registro y las transacciones.
    await balanceNomina.eliminarParBalance(aplicado);
    await EventoPagoProgramado.updateOne(
      { _id: evento._id },
      { $pull: { descuentosAplicados: { transaccionIngresoId: aplicado.transaccionIngresoId } } }
    );
    if (tipo === "Prestamo") {
      await revertirAbonoPorTransaccion(linea.reglaDescuentoId, aplicado.transaccionIngresoId, evento, opciones).catch(() => null);
    }
    throw e;
  }
  return { aplicado, documento: aplicado.documento, monto, tipo };
}

/** Deshace un descuento registrado en el acto (antes de pagar la nómina). */
async function revertirDescuentoEvento(eventoId, aplicadoId, opciones = {}) {
  const evento = await EventoPagoProgramado.findById(eventoId);
  if (!evento) throw new Error("Evento programado no encontrado");
  if (!["Pendiente", "Parcial"].includes(evento.estado)) {
    throw new Error("El pago ya fue ejecutado: use Eliminar pago");
  }
  const aplicado = (evento.descuentosAplicados || []).find((a) => String(a._id) === String(aplicadoId));
  if (!aplicado) throw new Error("Registro no encontrado");

  const tx = await TransaccionFinanciera.findById(aplicado.transaccionIngresoId).lean();
  if (tx && tx.fecha) {
    const { inicio, fin } = rangoDiaEcuador(tx.fecha);
    const cerrada = await CajaMenor.findOne({
      fecha: { $gte: inicio.toISOString(), $lt: fin.toISOString() },
      sucursal: tx.sucursal || "matriz",
      estado: "Cerrada",
    }).lean();
    if (cerrada) {
      throw new Error(`La caja menor del ${formatoFechaCalendario(inicio)} está cerrada: ábrala antes de revertir`);
    }
  }

  let prestamo = null;
  if (aplicado.tipo === "Prestamo") {
    prestamo = await revertirAbonoPorTransaccion(aplicado.reglaDescuentoId, aplicado.transaccionIngresoId, evento, {
      usuario: opciones.usuario,
      notas: `Cuota ${aplicado.documento} revertida antes del pago`,
    });
  }
  await balanceNomina.eliminarParBalance(aplicado);
  evento.descuentosAplicados = evento.descuentosAplicados.filter((a) => String(a._id) !== String(aplicadoId));
  await evento.save();
  if (prestamo && evento.cedulaBeneficiario) {
    const { recalcularPrestamosBeneficiario } = require("../utils/proyeccionPagosTipoD");
    await recalcularPrestamosBeneficiario(evento.cedulaBeneficiario);
  }
  return { documento: aplicado.documento, monto: aplicado.monto, prestamo };
}

/**
 * Al pagar la nómina (modelo nuevo): registra en caja lo que aún no se registró
 * (descuentos y cuotas, con su espejo) y devuelve el detalle de deducciones y las
 * líneas que deben abonar préstamos/anticipos. Los anticipos no generan caja.
 */
async function registrarDescuentosAlPagar(evento, lineas, opciones = {}) {
  const detalle = [];
  const abonos = []; // { linea, monto, transaccionId }
  const creados = [];
  const espejosCreados = []; // espejos de descuentos registrados antes del pago
  try {
    // Descuentos registrados antes del pago (solo ingreso): su espejo se crea
    // ahora, con la fecha contable y la caja de este pago de nómina.
    const fechaContableEspejo = resolverFechaContable({
      fechaElegida: opciones.fechaContable,
      regla: null,
      porDefecto: new Date(),
    });
    for (const a of evento.descuentosAplicados || []) {
      if (a.transaccionEspejoId || !(Number(a.monto) > 0.009)) continue;
      // eslint-disable-next-line no-await-in-loop
      const espejo = await balanceNomina.registrarEspejoBalance({
        base: {
          fecha: opciones.fechaCaja || new Date(),
          fechaContable: fechaContableEspejo,
          sucursal: opciones.sucursal || "matriz",
          nombre: evento.nombreBeneficiario,
          cedula: evento.cedulaBeneficiario,
          centroCosto: evento.centroCosto,
          usuario: opciones.usuario || "",
        },
        codigo: a.documento,
        valor: a.monto,
        tipoDocumento: a.tipo === "Prestamo" ? "Cuota préstamo" : "Descuento nómina",
        referenciaPrestamo: a.tipo === "Prestamo" && a.reglaDescuentoId ? String(a.reglaDescuentoId) : undefined,
      });
      if (espejo) {
        a.transaccionEspejoId = espejo._id;
        espejosCreados.push({ aplicado: a, id: espejo._id });
      }
    }

    for (const linea of lineas || []) {
      const monto = redondear2(linea.monto);
      if (!(monto > 0.009)) continue;
      const clave = claveLineaDescuento(linea);
      const tipo = tipoLineaDescuento(linea);
      if (tipo === "Anticipo") {
        detalle.push({ etiqueta: linea.etiqueta, monto, documento: "", tipo });
        abonos.push({ linea, monto, transaccionId: opciones.transaccionPagoId });
        continue;
      }
      const yaAplicado = montoAplicadoClave(evento, clave);
      (evento.descuentosAplicados || [])
        .filter((a) => a.clave === clave)
        .forEach((a) => detalle.push({ etiqueta: a.etiqueta || linea.etiqueta, monto: redondear2(a.monto), documento: a.documento, tipo }));
      const pendiente = redondear2(monto - yaAplicado);
      if (pendiente > 0.009) {
        // eslint-disable-next-line no-await-in-loop
        const { aplicado } = await registrarParLinea(evento, linea, pendiente, { ...opciones, alPagar: true });
        creados.push(aplicado);
        detalle.push({ etiqueta: linea.etiqueta, monto: pendiente, documento: aplicado.documento, tipo });
        if (tipo === "Prestamo") {
          abonos.push({ linea, monto: pendiente, transaccionId: aplicado.transaccionIngresoId });
        }
      }
    }
  } catch (e) {
    for (const { aplicado, id } of espejosCreados) {
      // eslint-disable-next-line no-await-in-loop
      await TransaccionFinanciera.deleteOne({ _id: id }).catch(() => null);
      aplicado.transaccionEspejoId = undefined;
    }
    for (const a of creados) {
      // eslint-disable-next-line no-await-in-loop
      await balanceNomina.eliminarParBalance(a).catch(() => null);
    }
    evento.descuentosAplicados = (evento.descuentosAplicados || []).filter(
      (a) => !creados.some((c) => String(c.transaccionIngresoId) === String(a.transaccionIngresoId))
    );
    throw e;
  }
  return { detalle, abonos, creados, espejosCreados };
}

async function obtenerLineasDescuentoEvento(evento, reglaA) {
  if (evento.tipoRegla === "D" || reglaA?.tipoRegla === "D") {
    return [];
  }
  const montoDescuento = montoDescuentoEvento(evento);
  const lineas = [];
  const filtroC = {
    tipoRegla: "C",
    estadoRegla: "Autorizada",
    $or: [{ "fuentesDescuentoPrestamo.eventoPagoId": evento._id }],
  };
  if (reglaA && reglaA.tipoRegla === "A") {
    filtroC.$or.push({ reglaPagoAsociadaId: reglaA._id });
  }

  const reglasC = await ReglaPagoNomina.find(filtroC).lean();
  const todosEventos =
    reglaA && reglaA.tipoRegla === "A"
      ? await EventoPagoProgramado.find({
          reglaPagoId: reglaA._id,
        }).sort({ fechaProgramada: 1 })
      : [evento];

  for (const reglaC of reglasC) {
    const monto = montoDescuentoReglaCEnEvento(reglaC, evento, todosEventos);
    if (monto > 0) {
      lineas.push({
        etiqueta: etiquetaReglaDescuento(reglaC),
        transaccionNomina: reglaC.transaccionNomina,
        subCuenta: subCuentaDescuentoNomina(
          reglaC.transaccionNomina,
          reglaC.tipoBeneficiario,
          evento.transaccionNomina
        ),
        monto: redondear2(monto),
        centroCosto: (reglaC.centroCosto || "").trim() || undefined,
        notas: String(reglaC.notas || "").trim() || undefined,
        reglaCId: reglaC._id,
      });
    }
  }

  const lineasPrestamo = await obtenerLineasPrestamoEvento(evento);
  for (const linea of lineasPrestamo) {
    lineas.push({
      etiqueta: linea.etiqueta,
      transaccionNomina: linea.transaccionNomina,
      subCuenta:
        linea.subCuenta ||
        subCuentaDescuentoNomina(linea.transaccionNomina, reglaA?.tipoBeneficiario, evento.transaccionNomina),
      monto: redondear2(linea.monto),
      centroCosto: linea.centroCosto,
      notas: linea.notas,
      reglaDescuentoId: linea.reglaDescuentoId,
      conceptoDescuento: linea.conceptoDescuento,
      tipoTransaccion: "DESCUENTO_PRESTAMO_NOMINA",
    });
  }

  const sumaLineas = redondear2(
    lineas.reduce((s, l) => s + (Number(l.monto) || 0), 0)
  );
  if (!lineas.length && montoDescuento > 0) {
    lineas.push({
      etiqueta: "Descuento",
      subCuenta: subCuentaDescuentosSegunPago(evento.transaccionNomina),
      monto: montoDescuento,
    });
  } else if (montoDescuento > sumaLineas + 0.009) {
    lineas.push({
      etiqueta: "Descuento",
      subCuenta: subCuentaDescuentosSegunPago(evento.transaccionNomina),
      monto: redondear2(montoDescuento - sumaLineas),
    });
  }

  return lineas;
}

function redondear2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Fecha calendario (se guarda a medianoche UTC) llevada al mediodía de Ecuador
 * (UTC-5), para que caiga dentro del rango de la caja menor de ese mismo día.
 */
function fechaCajaDelDia(valor) {
  const d = valor ? new Date(valor) : null;
  if (!d || isNaN(d.getTime())) return null;
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 17, 0, 0)
  );
}

/**
 * Anticipo a externo restado de su factura pendiente: al desembolsarlo queda
 * cubierto (no se descuenta de ningún pago), así que se salda y finaliza.
 */
async function saldarAnticipoAplicadoAFactura(regla, monto, transaccion, opciones = {}) {
  const reglaD = await ReglaPagoNomina.findById(regla._id);
  if (!reglaD) return;
  const { registrarBitacoraPrestamo } = require("../utils/bitacoraPrestamoNomina");
  const saldoAntes = redondear2(
    reglaD.saldoPendientePrestamo != null
      ? reglaD.saldoPendientePrestamo
      : reglaD.montoTotalDeuda || reglaD.monto
  );
  const aplicado = redondear2(Math.min(saldoAntes, monto));
  const saldoDespues = redondear2(Math.max(0, saldoAntes - aplicado));
  const notas = `Anticipo aplicado a la factura ${reglaD.nFacturaProveedor || ""}`.trim();
  reglaD.saldoPendientePrestamo = saldoDespues;
  reglaD.abonosPrestamo = reglaD.abonosPrestamo || [];
  reglaD.abonosPrestamo.push({
    fecha: new Date(),
    monto: aplicado,
    transaccionFinancieraId: transaccion ? transaccion._id : undefined,
    transaccionNominaOrigen: "Factura proveedor",
    tipoMovimiento: "Aplicado a factura",
    saldoAntes,
    saldoDespues,
    notas,
    ejecutadoPor: opciones.usuario || "",
  });
  if (saldoDespues <= 0.009) {
    reglaD.saldoPendientePrestamo = 0;
    reglaD.estadoRegla = "Finalizada";
  }
  reglaD.markModified("abonosPrestamo");
  await reglaD.save();
  await registrarBitacoraPrestamo({
    regla: reglaD,
    tipoMovimiento: "Aplicado a factura",
    monto: aplicado,
    saldoAntes,
    saldoDespues: reglaD.saldoPendientePrestamo,
    transaccionFinancieraId: transaccion ? transaccion._id : undefined,
    ejecutadoPor: opciones.usuario || "",
    notas,
  });
}

/**
 * Cuenta/subcuenta elegidas en la regla (tipo B o anticipo tipo D). Se leen de
 * la base por id para usar los nombres vigentes; si no, se usan los guardados.
 */
async function resolverCuentaContableElegida(regla) {
  if (!regla || !regla.subCuentaContableId) return null;
  const esId = (v) => /^[a-fA-F0-9]{24}$/.test(String(v || ""));
  const sub = esId(regla.subCuentaContableId)
    ? await SubCuenta.findById(regla.subCuentaContableId)
    : null;
  const idCuenta = (sub && sub.id_cuenta) || regla.cuentaContableId;
  const cuentaDoc = esId(idCuenta) ? await Cuenta.findById(idCuenta) : null;
  const subCuenta = (sub && sub.nombre) || regla.subCuentaContable || "";
  const cuenta = (cuentaDoc && cuentaDoc.nombre) || regla.cuentaContable || "";
  if (!subCuenta || !cuenta) return null;
  return {
    cuenta,
    subCuenta,
    tipoCuenta: (cuentaDoc && cuentaDoc.tipoCuenta) || "Salidas",
  };
}

async function resolverCuentaDesdeSubCuenta(subCuentaNombre) {
  const fallback = { cuenta: "", tipoCuenta: "Salidas" };
  const nombre = (subCuentaNombre || "").trim();
  if (!nombre) return fallback;

  const cuentaFijaPorSubcuenta = MAPA_CUENTA_POR_SUBCUENTA;

  if (cuentaFijaPorSubcuenta[nombre]) {
    const fija = cuentaFijaPorSubcuenta[nombre];
    const cuentaDoc = await Cuenta.findOne({
      nombre: { $regex: new RegExp(`^${fija.cuenta.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i") },
    });
    return {
      cuenta: cuentaDoc?.nombre || fija.cuenta,
      tipoCuenta: cuentaDoc?.tipoCuenta || fija.tipoCuenta,
    };
  }

  const sub = await SubCuenta.findOne({
    nombre: { $regex: new RegExp(`^${escapeRegexNombre(nombre)}$`, "i") },
  });
  if (sub?.id_cuenta) {
    const cuentaDoc = await Cuenta.findById(sub.id_cuenta);
    if (cuentaDoc?.nombre) {
      return {
        cuenta: cuentaDoc.nombre,
        tipoCuenta: cuentaDoc.tipoCuenta || "Salidas",
      };
    }
  }

  if (esSubCuentaAnticipoNomina(nombre)) {
    const cuentaAnticipos = await encontrarCuentaAnticipos();
    if (cuentaAnticipos?.nombre) {
      return {
        cuenta: cuentaAnticipos.nombre,
        tipoCuenta: cuentaAnticipos.tipoCuenta || "Salidas",
      };
    }
    const fija = MAPA_CUENTA_POR_SUBCUENTA[SUBCUENTAS_NOMINA.ANTICIPOS];
    return {
      cuenta: fija.cuenta,
      tipoCuenta: fija.tipoCuenta,
    };
  }

  const prefijoMatch = nombre.match(/^(\d+\.\d+)/);
  if (prefijoMatch) {
    const prefijo = prefijoMatch[1].replace(".", "\\.");
    const cuentaDoc = await Cuenta.findOne({
      nombre: { $regex: new RegExp(`^${prefijo}\\b`, "i") },
    });
    if (cuentaDoc?.nombre) {
      return {
        cuenta: cuentaDoc.nombre,
        tipoCuenta: cuentaDoc.tipoCuenta || "Salidas",
      };
    }
  }

  return fallback;
}

function escapeRegexNombre(valor) {
  return String(valor || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function encontrarCuentaAnticipos() {
  const subCanon = await SubCuenta.findOne({
    nombre: { $regex: /^(1\.5\.3\s*Anticipos|1\.7\.8\s*Anticipos)/i },
  });
  if (subCanon?.id_cuenta) {
    const cuenta = await Cuenta.findById(subCanon.id_cuenta);
    if (cuenta) return cuenta;
  }
  const porNombre = await Cuenta.findOne({
    nombre: { $regex: /anticipo/i },
  }).sort({ nombre: 1 });
  if (porNombre) return porNombre;
  const fija = MAPA_CUENTA_POR_SUBCUENTA[SUBCUENTAS_NOMINA.ANTICIPOS];
  return Cuenta.findOne({
    nombre: {
      $regex: new RegExp(
        `^${escapeRegexNombre(fija.cuenta)}`,
        "i"
      ),
    },
  });
}

async function asegurarSubCuentaAnticipo(nombreSub) {
  const nombre = (nombreSub || "").trim();
  if (!nombre) return null;
  const existente = await SubCuenta.findOne({
    nombre: { $regex: new RegExp(`^${escapeRegexNombre(nombre)}$`, "i") },
  });
  if (existente) return existente;
  const cuenta = await encontrarCuentaAnticipos();
  const doc = new SubCuenta({
    nombre,
    id_cuenta: cuenta?._id ? String(cuenta._id) : undefined,
    mcaCajaMenor: false,
  });
  await doc.save();
  return doc;
}

function parseFechaFiltro(valor, finDeDia = false) {
  if (!valor) return null;
  const texto = String(valor).trim().slice(0, 10);
  const partes = texto.split("-").map(Number);
  if (partes.length >= 3 && partes.every((n) => !Number.isNaN(n))) {
    const d = new Date(partes[0], partes[1] - 1, partes[2]);
    if (finDeDia) d.setHours(23, 59, 59, 999);
    else d.setHours(0, 0, 0, 0);
    return d;
  }
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  if (finDeDia) d.setHours(23, 59, 59, 999);
  else d.setHours(0, 0, 0, 0);
  return d;
}

function construirRangoFechas(desde, hasta) {
  const rango = {};
  if (desde) rango.$gte = desde;
  if (hasta) rango.$lte = hasta;
  return Object.keys(rango).length ? rango : null;
}

async function reporteEstadoEmpleado(filtros = {}) {
  const query = {};
  const cedula = (filtros.cedula || "").trim();
  const centroCosto = (filtros.centroCosto || "").trim();

  if (cedula) {
    query.cedulaBeneficiario = cedula;
  } else if (centroCosto) {
    query.centroCosto = new RegExp(
      centroCosto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i"
    );
  }

  const desde = parseFechaFiltro(filtros.desde, false);
  const hasta = parseFechaFiltro(filtros.hasta, true);
  const rangoFechas = construirRangoFechas(desde, hasta);

  let eventos;
  if (rangoFechas) {
    eventos = await EventoPagoProgramado.find({
      ...query,
      $or: [
        { fechaProgramada: rangoFechas },
        { fechaEjecucion: rangoFechas },
        { "pagosParciales.fecha": rangoFechas },
      ],
    })
      .populate(
        "reglaPagoId",
        "transaccionNomina frecuencia vigenciaRegla estadoRegla tipoRegla"
      )
      .sort({ fechaProgramada: 1, fechaEjecucion: 1 });
  } else {
    eventos = await EventoPagoProgramado.find(query)
      .populate(
        "reglaPagoId",
        "transaccionNomina frecuencia vigenciaRegla estadoRegla tipoRegla"
      )
      .sort({ fechaProgramada: 1, fechaEjecucion: 1 });
  }

  const resumen = {
    cedula: filtros.cedula || null,
    centroCosto: filtros.centroCosto || null,
    desde: filtros.desde || null,
    hasta: filtros.hasta || null,
    totalProgramado: 0,
    totalPagado: 0,
    totalPendiente: 0,
    porTransaccion: {},
    eventos: [],
  };

  for (const ev of eventos) {
    const doc = ev.toObject();
    const programado = Number(doc.monto) || 0;
    const pagado = Number(doc.montoPagado) || 0;
    const pendiente = redondear2(Math.max(0, programado - pagado));
    const montoBruto =
      doc.montoBruto != null ? redondear2(doc.montoBruto) : programado;
    const montoDescuento = redondear2(doc.montoDescuento || 0);

    resumen.totalProgramado += programado;
    resumen.totalPagado += pagado;
    resumen.totalPendiente += pendiente;

    const clave = doc.transaccionNomina || "Sin transacción";
    if (!resumen.porTransaccion[clave]) {
      resumen.porTransaccion[clave] = {
        transaccionNomina: clave,
        centroCosto: doc.centroCosto,
        programado: 0,
        pagado: 0,
        pendiente: 0,
        cuotas: 0,
      };
    }
    resumen.porTransaccion[clave].programado += programado;
    resumen.porTransaccion[clave].pagado += pagado;
    resumen.porTransaccion[clave].pendiente += pendiente;
    resumen.porTransaccion[clave].cuotas += 1;

    resumen.eventos.push({
      _id: doc._id,
      cedulaBeneficiario: doc.cedulaBeneficiario,
      nombreBeneficiario: doc.nombreBeneficiario,
      centroCosto: doc.centroCosto,
      transaccionNomina: doc.transaccionNomina,
      tipoRegla: doc.tipoRegla,
      numeroCuota: doc.numeroCuota,
      totalCuotas: doc.totalCuotas,
      fechaMin: doc.fechaMin,
      fechaMax: doc.fechaMax,
      fechaProgramada: doc.fechaProgramada,
      fechaEjecucion: doc.fechaEjecucion,
      monto: programado,
      montoBruto,
      montoDescuento,
      montoPagado: pagado,
      saldoPendiente: pendiente,
      estado: doc.estado,
      pagosParciales: doc.pagosParciales || [],
      regla: doc.reglaPagoId,
    });
  }

  resumen.totalProgramado = redondear2(resumen.totalProgramado);
  resumen.totalPagado = redondear2(resumen.totalPagado);
  resumen.totalPendiente = redondear2(resumen.totalPendiente);
  resumen.porTransaccion = Object.values(resumen.porTransaccion).map((t) => ({
    ...t,
    programado: redondear2(t.programado),
    pagado: redondear2(t.pagado),
    pendiente: redondear2(t.pendiente),
  }));

  return resumen;
}

/**
 * Pagos pendientes cuyo neto llegó a $0 porque los descuentos (anticipos,
 * préstamos, otros) cubren todo el bruto: se cierran automáticamente SIN
 * transacciones financieras (no hay egreso ni ingreso: no se entrega dinero).
 * Solo se marca el pago como Ejecutado y se cancelan los anticipos/préstamos
 * descontados (saldo y bitácora del préstamo).
 */
async function cerrarPagosCubiertosPorDescuentos(cedula, opciones = {}) {
  const doc = (cedula || "").trim();
  if (!doc) return [];
  const candidatos = await EventoPagoProgramado.find({
    cedulaBeneficiario: doc,
    estado: "Pendiente",
    tipoRegla: { $ne: "D" },
  });
  const cerrados = [];
  for (const evento of candidatos) {
    const bruto = redondear2(evento.montoBruto);
    const neto = redondear2(evento.monto);
    const descuento = redondear2(evento.montoDescuento);
    const yaPagado = redondear2(evento.montoPagado);
    if (!(bruto > 0.009) || neto > 0.009 || yaPagado > 0.009) continue;
    if (descuento < bruto - 0.01) continue;
    const regla = await ReglaPagoNomina.findById(evento.reglaPagoId).lean();
    if (!regla || regla.estadoRegla !== "Autorizada") continue;
    if (esEventoMontoVariable(evento, regla)) continue;
    try {
      // Se toman las líneas antes de cerrar: al cancelar los anticipos el
      // recálculo ya no las asignaría a este pago.
      const lineas = await obtenerLineasDescuentoEvento(evento, regla);
      const lineasPrestamo = lineas.filter((l) => {
        if (l.tipoTransaccion === "DESCUENTO_PRESTAMO_NOMINA") return true;
        const tx = (l.transaccionNomina || "").toLowerCase();
        const et = (l.etiqueta || "").toLowerCase();
        return ["prestamo", "préstamo", "anticipo"].some(
          (p) => tx.includes(p) || et.includes(p)
        );
      });
      const usuario = opciones.usuario || "Sistema";
      const conBalance = usaBalanceoTiempoReal(evento, regla);
      // Las transacciones van a la fecha del pago de esa nómina (la que se ve en
      // Pagos programados) y a la caja menor de ese día; no al día en que se cierra.
      const fechaPagoNomina =
        diaContable(evento.fechaMin || evento.fechaProgramada) || new Date();
      if (conBalance && lineas.some((l) => tipoLineaDescuento(l) !== "Anticipo")) {
        const sucursalCaja = opciones.sucursal || "matriz";
        const { inicio, fin } = rangoDiaEcuador(fechaPagoNomina);
        // eslint-disable-next-line no-await-in-loop
        const cajaCerrada = await CajaMenor.findOne({
          fecha: { $gte: inicio.toISOString(), $lt: fin.toISOString() },
          sucursal: sucursalCaja,
          estado: "Cerrada",
        }).lean();
        if (cajaCerrada) {
          // No se cierra solo: queda pendiente para pagarlo (neto $0) con el botón Pagar.
          console.warn(
            `Pago neto $0 ${evento._id} no se cerró automáticamente: la caja menor del ${formatoFechaCalendario(inicio)} está cerrada`
          );
          continue;
        }
      }
      // Nómina (tipo A): descuentos y cuotas se registran en caja con su espejo
      // (efecto $0); los anticipos solo se descuentan.
      const balance = conBalance
        ? await registrarDescuentosAlPagar(evento, lineas, {
            usuario,
            alPagar: true,
            sucursal: opciones.sucursal,
            fechaContable: fechaPagoNomina,
            fechaCaja: fechaPagoNomina,
          })
        : null;
      const nota = balance
        ? "Cerrado automáticamente: los descuentos cubren el total del pago (neto $0). Descuentos registrados en caja con su contrapartida en ANTICIPOS_NOMINAS_BALANCE."
        : "Cerrado automáticamente: los descuentos cubren el total del pago (neto $0). Sin transacciones financieras.";

      // 1) Cerrar el pago (sin transacciones financieras).
      evento.pagosParciales = evento.pagosParciales || [];
      evento.pagosParciales.push({
        monto: 0,
        fecha: new Date(),
        ejecutadoPor: usuario,
        notas: nota,
      });
      evento.montoPagado = 0;
      evento.estado = "Ejecutado";
      evento.ejecutadoPor = usuario;
      evento.fechaEjecucion = new Date();
      evento.notas = textoNotas(evento.notas, nota);
      await evento.save();

      // 2) Cancelar anticipos/préstamos descontados: saldo y bitácora del
      //    préstamo, sin transacción financiera asociada.
      if (balance) {
        for (const ab of balance.abonos) {
          // eslint-disable-next-line no-await-in-loop
          await registrarAbonosPrestamo(evento, [{ ...ab.linea, monto: ab.monto }], {
            usuario,
            transaccionId: ab.transaccionId,
          });
        }
      } else if (lineasPrestamo.length) {
        await registrarAbonosPrestamo(evento, lineasPrestamo, { usuario });
      }
      cerrados.push(evento._id);
    } catch (err) {
      console.error(
        `No se pudo cerrar el pago neto $0 ${evento._id}:`,
        err.message
      );
    }
  }
  return cerrados;
}

module.exports = {
  lineasDescuentoConEstado,
  registrarDescuentosAlPagar,
  aplicarDescuentoEvento,
  revertirDescuentoEvento,
  cerrarPagosCubiertosPorDescuentos,
  normalizarReglaTipoB,
  validarReglaTipoB,
  generarEventosProgramados,
  eliminarEventosNoPagadosRegla,
  ejecutarEventoProgramado,
  eliminarPagoEjecutado,
  transaccionesDelPagoEjecutado,
  validarEliminacionDesembolso,
  autorizarEventoFueraPlazo,
  autorizarPagoAdicional,
  reporteEstadoEmpleado,
  resolverCuentaDesdeSubCuenta,
  SUB_CUENTA_PAGO,
  TIPO_TRANSACCION,
};
