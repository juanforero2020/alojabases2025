const Factura = require("../models/factura");
const { resolverFechaContable } = require("../utils/fechaContableNomina");
const NotasVenta = require("../models/notasVenta");
const { registrarParBalance, eliminarParBalance } = require("./balanceNominaService");
const Devoluciones = require("../models/devoluciones");
const TablaMaestraSalarial = require("../models/tablaMaestraSalarial");
const NominaConfigGlobal = require("../models/nominaConfigGlobal");
const ReglaPagoNomina = require("../models/reglaPagoNomina");
const EventoPagoProgramado = require("../models/eventoPagoProgramado");
const EventoPagoDominical = require("../models/eventoPagoDominical");
const AjusteNominaPendiente = require("../models/ajusteNominaPendiente");
const TransaccionFinanciera = require("../models/transaccionFinanciera");
const Cuenta = require("../models/cuentas");

const {
  NOMINA_PRUEBA_PAGO_CUALQUIER_DIA,
  NOMINA_CALCULAR_DOMINICAL_POR_TRABAJADOR,
} = require("../utils/nominaPrueba");
const {
  CUENTA_GASTOS,
  CUENTA_INGRESOS,
  SUBCUENTAS_NOMINA,
} = require("../utils/cuentasContablesNomina");
const {
  calcularDescuentoPrestamoParaPago,
  registrarAbonosPrestamo,
} = require("../utils/proyeccionPagosTipoD");

const CONFIG_CLAVE = "principal";

const CUENTA_PAGO = CUENTA_GASTOS;
const SUB_CUENTA_PAGO = SUBCUENTAS_NOMINA.DOMINICALES;
const SUB_CUENTA_DESCUENTO = SUBCUENTAS_NOMINA.DESCUENTOS;
const TIPO_PAGO = "PAGO_DOMINICAL";
const TIPO_AJUSTE = "AJUSTE_DOMINICAL_ANULACION";

function normalizarTexto(valor) {
  return (valor || "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizarCargoDominical(cargo) {
  const c = normalizarTexto(cargo);
  if (c.includes("bodeguero")) return "BODEGUERO";
  if (
    c.includes("vendedor") ||
    c.includes("distribuidor") ||
    c.includes("usuario")
  ) {
    return "VENDEDOR";
  }
  return (cargo || "").toString().trim().toUpperCase();
}

/** Bodeguero: siempre umbral de la tienda. Demás cargos: tienda, salvo bandera por trabajador. */
function usaFacturacionTiendaPorCargo(cargo) {
  if (normalizarCargoDominical(cargo) === "BODEGUERO") return true;
  return !NOMINA_CALCULAR_DOMINICAL_POR_TRABAJADOR;
}

function grupoCargoUsuario(cargo) {
  const g = normalizarCargoDominical(cargo);
  if (g === "BODEGUERO") return "BODEGUERO";
  if (g === "VENDEDOR") return "VENDEDOR";
  return "OTRO";
}

function anotarCuposUsuario(liquidaciones) {
  const grupos = { VENDEDOR: [], BODEGUERO: [], OTRO: [] };
  for (const item of liquidaciones || []) {
    const grupo = grupoCargoUsuario(item.cargo);
    item.cargoGrupo = grupo;
    grupos[grupo].push(item);
  }

  for (const clave of Object.keys(grupos)) {
    const items = grupos[clave];
    const yaPagados = items.filter((i) => i.yaLiquidado).length;
    const esPermitido = clave === "VENDEDOR" || clave === "BODEGUERO";

    for (const item of items) {
      const autorizado = !!item.pagoAdicionalAutorizado;
      item.cargoPermitidoUsuario = esPermitido;

      if (item.yaLiquidado) {
        item.cupoUsuario = false;
        item.requiereAutorizacionAdmin = false;
        continue;
      }

      if (!esPermitido) {
        item.cupoUsuario = false;
        item.requiereAutorizacionAdmin = true;
        continue;
      }

      if (yaPagados === 0) {
        item.cupoUsuario = true;
        item.requiereAutorizacionAdmin = false;
      } else {
        item.cupoUsuario = false;
        item.requiereAutorizacionAdmin = !autorizado;
      }
    }
  }

  return liquidaciones;
}

function esRolUsuario(opciones = {}) {
  if (opciones.esAdministrador === true) return false;
  const rol = (opciones.rol || "").toString().trim();
  return rol === "Usuario" || opciones.esUsuario === true;
}

function hoyCalendarioLocal() {
  const n = new Date();
  n.setHours(0, 0, 0, 0);
  return n;
}

function resolverFacturacionNetaCalculoDominical(
  cargo,
  facturacionNetaTienda,
  facturacionTrab = {}
) {
  if (usaFacturacionTiendaPorCargo(cargo)) {
    return Number(facturacionNetaTienda) || 0;
  }
  return Number(facturacionTrab.facturacionNetaTrabajador) || 0;
}

function claveFechaCalendario(valor) {
  if (valor == null || valor === "") return null;

  if (valor instanceof Date && !isNaN(valor.getTime())) {
    const iso = valor.toISOString().slice(0, 10);
    return iso;
  }

  const texto = String(valor).trim();
  const isoMatch = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const dmyMatch = texto.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (dmyMatch) {
    let dia = parseInt(dmyMatch[1], 10);
    let mes = parseInt(dmyMatch[2], 10);
    let anio = parseInt(dmyMatch[3], 10);
    if (anio < 100) anio += 2000;
    if (mes > 12 && dia <= 12) {
      const tmp = dia;
      dia = mes;
      mes = tmp;
    }
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
    return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  }

  const d = new Date(texto);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function fechaDesdeClave(clave) {
  if (!clave) return null;
  const [anio, mes, dia] = clave.split("-").map(Number);
  return new Date(anio, mes - 1, dia, 0, 0, 0, 0);
}

function parseFechaEntrada(fecha) {
  const clave = claveFechaCalendario(fecha);
  if (clave) return fechaDesdeClave(clave);
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return d;
}

function rangoDiaCalendario(fecha) {
  const inicio = parseFechaEntrada(fecha);
  const fin = new Date(inicio);
  fin.setHours(23, 59, 59, 999);
  return { inicio, fin };
}

function patronesTextoFecha(fecha) {
  const clave = claveFechaCalendario(fecha);
  if (!clave) return [];
  const [anio, mes, dia] = clave.split("-");
  const diaNum = String(Number(dia));
  const mesNum = String(Number(mes));
  return Array.from(
    new Set([
      clave,
      `${dia}/${mes}/${anio}`,
      `${diaNum}/${mesNum}/${anio}`,
      `${mes}/${dia}/${anio}`,
      `${mesNum}/${diaNum}/${anio}`,
    ])
  );
}

function esTransaccionDominical(transaccion) {
  const t = normalizarTexto(transaccion);
  return t === "dominical" || t.includes("pago dominical");
}

function filtroReglasDominicalAutorizadas(extra = {}) {
  return {
    estadoRegla: "Autorizada",
    tipoRegla: "A",
    tipoBeneficiario: "Interno",
    empleadoActivo: { $ne: false },
    $or: [
      { frecuencia: "Dominical" },
      { transaccionNomina: /^dominical$/i },
      { transaccionNomina: /pago dominical/i },
    ],
    ...extra,
  };
}

function rangoFechaProgramada(fecha) {
  return rangoDiaCalendario(fecha);
}

async function buscarEventoProgramadoPendiente(reglaId, fechaDom) {
  if (!reglaId) return null;
  const clave = claveFechaCalendario(fechaDom);
  const { inicio, fin } = rangoFechaProgramada(fechaDom);

  const eventos = await EventoPagoProgramado.find({
    reglaPagoId: reglaId,
    estado: { $in: ["Pendiente", "Parcial"] },
    $or: [
      { fechaProgramada: { $gte: inicio, $lte: fin } },
      { fechaMin: { $gte: inicio, $lte: fin } },
      { fechaMax: { $gte: inicio, $lte: fin } },
    ],
  });

  const delDia = eventos.filter((ev) => eventoCoincideDomingo(ev, clave));
  const lista = delDia.length ? delDia : eventos;
  return (
    lista.find((ev) => ev.pagoAdicionalAutorizado) || lista[0] || null
  );
}

function eventoCoincideDomingo(ev, claveDomingo) {
  if (!claveDomingo) return false;
  const claves = [
    claveFechaCalendario(ev.fechaProgramada),
    claveFechaCalendario(ev.fechaMin),
    claveFechaCalendario(ev.fechaMax),
  ].filter(Boolean);
  return claves.includes(claveDomingo);
}

async function cedulasAutorizadasAdicional(fechaDom) {
  const clave = claveFechaCalendario(fechaDom);
  const eventos = await EventoPagoProgramado.find({
    pagoAdicionalAutorizado: true,
    estado: { $in: ["Pendiente", "Parcial"] },
  }).lean();
  const porFecha = new Set();
  const todas = new Set();
  for (const ev of eventos) {
    const cedula = String(ev.cedulaBeneficiario || "").trim();
    if (!cedula) continue;
    todas.add(cedula);
    if (eventoCoincideDomingo(ev, clave)) {
      porFecha.add(cedula);
    }
  }
  return porFecha.size ? porFecha : todas;
}

async function marcarEventoProgramadoDominicalLiquidado(
  item,
  fechaDom,
  opciones,
  itemResult
) {
  const evento = await buscarEventoProgramadoPendiente(item.reglaId, fechaDom);
  if (!evento) return null;

  const montoBruto = Number(item.montoBruto) || 0;
  const montoNeto = Number(itemResult.montoNeto) || 0;
  const montoDescPrestamo = Number(itemResult.montoDescuentoPrestamo) || 0;
  const txId = itemResult.transaccion?._id;

  evento.montoBruto = montoBruto;
  evento.monto = montoBruto;
  evento.montoPagado = montoNeto;
  evento.montoDescuento = montoDescPrestamo;
  evento.estado = "Ejecutado";
  evento.transaccionFinancieraId = txId || evento.transaccionFinancieraId;
  evento.ejecutadoPor = opciones.usuario || "";
  evento.fechaEjecucion = new Date();

  if (txId) {
    evento.pagosParciales = evento.pagosParciales || [];
    evento.pagosParciales.push({
      monto: montoNeto,
      fecha: new Date(),
      transaccionFinancieraId: txId,
      ejecutadoPor: opciones.usuario || "",
      notas: [
        construirNotasPagoDominical(item, fechaDom, "Liquidación dominical masiva"),
        String(evento.notas || "").trim(),
      ]
        .filter(Boolean)
        .join(" | "),
    });
  }

  await evento.save();
  return evento;
}

function inicioSemanaDomingo(fecha) {
  const d = parseFechaEntrada(fecha);
  const dia = d.getDay();
  d.setDate(d.getDate() - dia);
  d.setHours(0, 0, 0, 0);
  return d;
}

function esDomingo(fecha) {
  return parseFechaEntrada(fecha).getDay() === 0;
}

async function contarLiquidadosGrupo(fechaDom, cargoGrupo) {
  const { inicio, fin } = rangoDiaCalendario(fechaDom);
  const eventos = await EventoPagoDominical.find({
    fechaDominical: { $gte: inicio, $lte: fin },
    estado: "Pagado",
  }).lean();
  return eventos.filter((e) => grupoCargoUsuario(e.cargo) === cargoGrupo)
    .length;
}

async function assertUsuarioPuedeLiquidar(item, fechaDom, opciones) {
  if (!esRolUsuario(opciones)) return;

  const hoy = hoyCalendarioLocal();
  if (!NOMINA_PRUEBA_PAGO_CUALQUIER_DIA) {
    if (!esDomingo(hoy)) {
      throw new Error(
        "El pago dominical solo se habilita el domingo correspondiente"
      );
    }
    if (claveFechaCalendario(hoy) !== claveFechaCalendario(fechaDom)) {
      throw new Error(
        "El pago dominical solo se habilita ese mismo domingo, no en fechas antiguas o posteriores"
      );
    }
  }

  const grupo = grupoCargoUsuario(item.cargo);
  if (grupo !== "VENDEDOR" && grupo !== "BODEGUERO") {
    throw new Error(
      "El rol Usuario solo puede liquidar a un vendedor y un bodeguero. Este cargo requiere un administrador."
    );
  }

  if (item.pagoAdicionalAutorizado) return;

  const liquidadosGrupo = await contarLiquidadosGrupo(fechaDom, grupo);
  if (liquidadosGrupo >= 1) {
    throw new Error(
      "Ya se liquidó a un trabajador de este cargo. El administrador debe autorizar el pago adicional."
    );
  }
}

async function obtenerConfigGlobal() {
  let config = await NominaConfigGlobal.findOne({ clave: CONFIG_CLAVE });
  if (!config) {
    config = await NominaConfigGlobal.create({ clave: CONFIG_CLAVE });
  }
  return config.toObject ? config.toObject() : config;
}

function calcularMontoPorCargo(cargo, facturacionNeta, calculoDominical) {
  const limite = Number(calculoDominical?.limiteFacturacion) || 1000;
  const cargoNorm = normalizarCargoDominical(cargo);
  const fila = (calculoDominical?.filas || []).find(
    (f) =>
      f.activo !== false &&
      normalizarCargoDominical(f.cargo) === cargoNorm
  );
  if (!fila) {
    throw new Error(
      `No hay tarifa de cálculo dominical para el cargo: ${cargo}`
    );
  }
  const superior = facturacionNeta >= limite;
  return {
    monto: superior ? fila.valorRangoSuperior : fila.valorRangoInferior,
    rangoAplicado: superior ? "superior" : "inferior",
    limiteFacturacion: limite,
    valorRangoInferior: fila.valorRangoInferior,
    valorRangoSuperior: fila.valorRangoSuperior,
    cargoNorm,
  };
}

function parseFechaDocumento(valor) {
  const clave = claveFechaCalendario(valor);
  return clave ? fechaDesdeClave(clave) : null;
}

function esFechaEnDia(valorFecha, fechaReferencia) {
  const doc = claveFechaCalendario(valorFecha);
  const ref = claveFechaCalendario(fechaReferencia);
  return !!doc && !!ref && doc === ref;
}

function formatoFechaCorresponde(fecha) {
  const clave = claveFechaCalendario(fecha);
  if (!clave) return "sin fecha";
  const [anio, mes, dia] = clave.split("-");
  return `${dia}/${mes}/${anio}`;
}

function construirNotasPagoDominical(item, fechaDom, detalle = "", prefijo = "Pago dominical") {
  const nombre = (item?.nombre || item?.nombreBeneficiario || "").trim() || "Sin nombre";
  const usuario = (item?.usuarioSistemaUsername || "").trim();
  const quien = usuario ? `${nombre} (${usuario})` : nombre;
  const fechaCorresponde = formatoFechaCorresponde(fechaDom);
  let notas = `${prefijo} — ${quien} — fecha corresponde ${fechaCorresponde}`;
  if (detalle) {
    notas += `. ${detalle}`;
  }
  return notas;
}

function documentoVigente(doc) {
  const estado = (doc?.estado || "").toString().trim().toUpperCase();
  return estado !== "ANULADA";
}

/** Username del vendedor en el documento (campo nuevo; si no hay, se usa username legado). */
function usernameVendedorDocumento(documento) {
  const vendedor = (documento?.usernameVendedor || "").toString().trim();
  if (vendedor) return vendedor;
  return (documento?.username || "").toString().trim();
}

/** Match: usernameVendedor del documento = usuarioSistemaUsername del TMS */
function coincideUsernameTrabajador(documento, tms) {
  if (!tms?.usuarioSistemaUsername) return false;
  const usernameDoc = usernameVendedorDocumento(documento);
  if (!usernameDoc) return false;
  return (
    normalizarTexto(usernameDoc) ===
    normalizarTexto(tms.usuarioSistemaUsername)
  );
}

function coincideDevolucionConTrabajador(devolucion, tms) {
  if (!tms?.usuarioSistemaUsername) return false;
  const usuarioDev = devolucion?.usuario || "";
  return (
    normalizarTexto(usuarioDev) ===
    normalizarTexto(tms.usuarioSistemaUsername)
  );
}

function filtroDocumentosPorFecha(fecha) {
  const { inicio, fin } = rangoDiaCalendario(fecha);
  const margenInicio = new Date(inicio);
  margenInicio.setDate(margenInicio.getDate() - 15);
  const margenFin = new Date(fin);
  margenFin.setDate(margenFin.getDate() + 15);
  const patrones = patronesTextoFecha(inicio);
  const filtroFecha = patrones.map((p) => ({
    fecha: { $regex: p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") },
  }));
  return {
    $or: [
      ...filtroFecha,
      { createdAt: { $gte: margenInicio, $lte: margenFin } },
    ],
  };
}

async function cargarDocumentosVentasDia(fecha, sucursal) {
  const { inicio } = rangoDiaCalendario(fecha);
  const filtroBase = filtroDocumentosPorFecha(inicio);

  const filtroFactura = sucursal
    ? { $and: [filtroBase, { sucursal }] }
    : filtroBase;
  const filtroNota = sucursal
    ? { $and: [filtroBase, { sucursal }] }
    : filtroBase;

  const [facturasRaw, notasRaw, devolucionesRaw] = await Promise.all([
    Factura.find(filtroFactura).lean(),
    NotasVenta.find(filtroNota).lean(),
    Devoluciones.find(filtroBase).lean(),
  ]);

  const facturas = facturasRaw.filter(
    (f) => documentoVigente(f) && esFechaEnDia(f.fecha, inicio)
  );
  const notas = notasRaw.filter(
    (n) => documentoVigente(n) && esFechaEnDia(n.fecha, inicio)
  );
  let devoluciones = devolucionesRaw.filter((d) =>
    esFechaEnDia(d.fecha || d.fecha_transaccion, inicio)
  );
  if (sucursal) {
    devoluciones = devoluciones.filter(
      (d) => !d.sucursal?.nombre || d.sucursal.nombre === sucursal
    );
  }

  return { inicio, facturas, notas, devoluciones };
}

function sumarTotalesVentas(facturas, notas) {
  const totalFacturas = facturas.reduce(
    (s, f) => s + (Number(f.total) || 0),
    0
  );
  const totalNotas = notas.reduce((s, n) => s + (Number(n.total) || 0), 0);
  return totalFacturas + totalNotas;
}

async function calcularFacturacionNetaDia(fecha, sucursal, docsPrecargados) {
  const { inicio, facturas, notas, devoluciones } =
    docsPrecargados || (await cargarDocumentosVentasDia(fecha, sucursal));

  const facturacionBruta = sumarTotalesVentas(facturas, notas);
  const totalDevoluciones = devoluciones.reduce(
    (s, d) => s + (Number(d.totalDevolucion) || 0),
    0
  );

  return {
    fecha: inicio,
    facturacionBruta,
    devoluciones: totalDevoluciones,
    facturacionNeta: facturacionBruta - totalDevoluciones,
    cantidadFacturas: facturas.length,
    cantidadNotas: notas.length,
    cantidadDevoluciones: devoluciones.length,
    facturas,
    notas,
    devolucionesLista: devoluciones,
  };
}

async function calcularFacturacionTrabajadorDia(fecha, tms, sucursal, docsPrecargados) {
  const { inicio, facturas, notas, devoluciones } =
    docsPrecargados || (await cargarDocumentosVentasDia(fecha, sucursal));

  if (!tms?.usuarioSistemaUsername) {
    return {
      fecha: inicio,
      facturacionBrutaTrabajador: 0,
      devolucionesTrabajador: 0,
      facturacionNetaTrabajador: 0,
      cantidadFacturasTrabajador: 0,
      cantidadNotasTrabajador: 0,
      vinculadoUsuario: false,
    };
  }

  const facturasTrab = facturas.filter((f) =>
    coincideUsernameTrabajador(f, tms)
  );
  const notasTrab = notas.filter((n) => coincideUsernameTrabajador(n, tms));
  const devsTrab = devoluciones.filter((d) =>
    coincideDevolucionConTrabajador(d, tms)
  );

  const facturacionBrutaTrabajador =
    sumarTotalesVentas(facturasTrab, notasTrab);
  const devolucionesTrabajador = devsTrab.reduce(
    (s, d) => s + (Number(d.totalDevolucion) || 0),
    0
  );

  return {
    fecha: inicio,
    facturacionBrutaTrabajador,
    devolucionesTrabajador,
    facturacionNetaTrabajador:
      facturacionBrutaTrabajador - devolucionesTrabajador,
    cantidadFacturasTrabajador: facturasTrab.length,
    cantidadNotasTrabajador: notasTrab.length,
    vinculadoUsuario: true,
    usuarioSistemaUsername: tms.usuarioSistemaUsername,
  };
}

async function simularLiquidacionDominical(fecha, opciones = {}) {
  const fechaDom = inicioSemanaDomingo(fecha);
  const config = await obtenerConfigGlobal();
  const documentosDia = await cargarDocumentosVentasDia(
    fechaDom,
    opciones.sucursal
  );
  const facturacion = await calcularFacturacionNetaDia(
    fechaDom,
    opciones.sucursal,
    documentosDia
  );
  const reglas = await ReglaPagoNomina.find(
    filtroReglasDominicalAutorizadas()
  ).lean();
  const cedulasAutorizadas = await cedulasAutorizadasAdicional(fechaDom);

  const liquidaciones = [];
  for (const regla of reglas) {
    if (opciones.cedula && regla.cedulaBeneficiario !== opciones.cedula) {
      continue;
    }
    const tms = await TablaMaestraSalarial.findOne({
      cedula: regla.cedulaBeneficiario,
    }).lean();
    const cargo = tms?.cargo || regla.cargoNomina || "VENDEDOR";
    try {
      const facturacionTrab = await calcularFacturacionTrabajadorDia(
        fechaDom,
        tms,
        opciones.sucursal,
        documentosDia
      );
      const facturacionParaCalculo = resolverFacturacionNetaCalculoDominical(
        cargo,
        facturacion.facturacionNeta,
        facturacionTrab
      );
      const tarifa = calcularMontoPorCargo(
        cargo,
        facturacionParaCalculo,
        config.calculoDominical
      );
      const ajustesPendientes = await sumarAjustesPendientes(
        regla.cedulaBeneficiario
      );
      const eventoProgramado = await buscarEventoProgramadoPendiente(
        regla._id,
        fechaDom
      );
      const yaLiquidado = !!(await EventoPagoDominical.findOne({
        fechaDominical: facturacion.fecha,
        cedulaBeneficiario: regla.cedulaBeneficiario,
        estado: "Pagado",
      }));
      liquidaciones.push({
        reglaId: regla._id,
        cedula: regla.cedulaBeneficiario,
        nombre: regla.nombreBeneficiario,
        cargo,
        centroCosto: regla.centroCosto || "",
        usuarioSistemaNombre: tms?.usuarioSistemaNombre || "",
        usuarioSistemaUsername: tms?.usuarioSistemaUsername || "",
        facturacionNetaTienda: facturacion.facturacionNeta,
        facturacionNetaTrabajador: facturacionTrab.facturacionNetaTrabajador,
        facturacionNetaCalculo: facturacionParaCalculo,
        baseCalculo: usaFacturacionTiendaPorCargo(cargo) ? "tienda" : "trabajador",
        vinculadoUsuario: facturacionTrab.vinculadoUsuario,
        ...tarifa,
        montoBruto: tarifa.monto,
        ajustesPendientes,
        montoNeto: Math.max(0, tarifa.monto - ajustesPendientes),
        yaLiquidado,
        eventoProgramadoPendiente: !!eventoProgramado,
        eventoProgramadoId: eventoProgramado?._id
          ? String(eventoProgramado._id)
          : undefined,
        pagoAdicionalAutorizado:
          !!eventoProgramado?.pagoAdicionalAutorizado ||
          cedulasAutorizadas.has(String(regla.cedulaBeneficiario || "").trim()),
        sinEventoProgramado: !eventoProgramado && !yaLiquidado,
      });
    } catch (err) {
      liquidaciones.push({
        reglaId: regla._id,
        cedula: regla.cedulaBeneficiario,
        nombre: regla.nombreBeneficiario,
        cargo,
        error: err.message,
      });
    }
  }

  anotarCuposUsuario(liquidaciones);

  const facturacionResumen = { ...facturacion };
  delete facturacionResumen.facturas;
  delete facturacionResumen.notas;
  delete facturacionResumen.devolucionesLista;

  const pendientesLiquidar = liquidaciones.filter(
    (l) => !l.error && !l.yaLiquidado
  ).length;
  const conEventoProgramado = liquidaciones.filter(
    (l) => l.eventoProgramadoPendiente
  ).length;

  return {
    facturacion: facturacionResumen,
    limiteFacturacion: config.calculoDominical?.limiteFacturacion,
    liquidaciones,
    reglasActivas: reglas.length,
    pendientesLiquidar,
    conEventoProgramado,
    esDomingo: esDomingo(fecha),
    fechaDomingoUsada: fechaDom,
  };
}

async function sumarAjustesPendientes(cedula) {
  const ajustes = await AjusteNominaPendiente.find({
    cedulaBeneficiario: cedula,
    estado: "Pendiente",
  });
  return ajustes.reduce((s, a) => s + (Number(a.montoAjuste) || 0), 0);
}

async function crearTransaccionFinanciera(datos) {
  const tx = new TransaccionFinanciera(datos);
  await tx.save();
  return tx;
}

async function resolverCuentaPagoDominical() {
  const cuentaDoc = await Cuenta.findOne({
    nombre: { $regex: /^1\.7\s+GASTOS OPERACIONALES/i },
  });
  return {
    cuenta: cuentaDoc?.nombre || CUENTA_PAGO,
    tipoCuenta: cuentaDoc?.tipoCuenta || "Salidas",
    subCuenta: SUB_CUENTA_PAGO,
  };
}

async function resolverCuentaDescuentoDominical() {
  const cuentaDoc = await Cuenta.findOne({
    nombre: { $regex: /^1\.3\s+INGRESOS/i },
  });
  return {
    cuenta: cuentaDoc?.nombre || CUENTA_INGRESOS,
    tipoCuenta: cuentaDoc?.tipoCuenta || "Ingresos",
    subCuenta: SUB_CUENTA_DESCUENTO,
  };
}

async function resolverCuentaPrestamoDominical() {
  const cuentaDoc = await Cuenta.findOne({
    nombre: { $regex: /^1\.3\s+INGRESOS/i },
  });
  return {
    cuenta: cuentaDoc?.nombre || CUENTA_INGRESOS,
    tipoCuenta: cuentaDoc?.tipoCuenta || "Ingresos",
    subCuenta: SUBCUENTAS_NOMINA.PRESTAMOS,
  };
}

async function liquidarDominical(fecha, opciones = {}) {
  const fechaNormalizada = inicioSemanaDomingo(fecha);
  const simulacionCompleta = await simularLiquidacionDominical(
    fechaNormalizada,
    { sucursal: opciones.sucursal }
  );
  const fechaDom = simulacionCompleta.facturacion.fecha;
  const destino = simulacionCompleta.liquidaciones.filter((item) => {
    if (opciones.cedula) return item.cedula === opciones.cedula;
    return true;
  });

  if (esRolUsuario(opciones)) {
    if (!opciones.cedula) {
      throw new Error("El rol Usuario debe liquidar de forma individual");
    }
    const item = destino[0];
    if (!item) {
      throw new Error("No se encontró el trabajador a liquidar");
    }
    await assertUsuarioPuedeLiquidar(item, fechaDom, opciones);
  }

  const simulacion = opciones.cedula
    ? {
        ...simulacionCompleta,
        liquidaciones: destino,
      }
    : simulacionCompleta;
  const resultados = [];

  for (const item of simulacion.liquidaciones) {
    if (item.error || item.yaLiquidado) {
      resultados.push(item);
      continue;
    }
    const montoBruto = item.montoBruto;
    // Fecha contable: la elegida al pagar, la de la regla si se cambió a mano, o el domingo.
    const reglaContable = item.reglaId
      ? await ReglaPagoNomina.findById(item.reglaId)
          .select("fechaContable fechaContableManual notas")
          .lean()
      : null;
    const fechaContableItem = resolverFechaContable({
      fechaElegida: opciones.fechaContable,
      regla: reglaContable,
      porDefecto: fechaDom,
    });
    let ajustesAplicados = 0;
    if (opciones.aplicarAjustes !== false) {
      ajustesAplicados = await aplicarAjustesPendientes(
        item.cedula,
        fechaDom,
        opciones.usuario || ""
      );
    }
    const montoNetoBase = Math.max(0, montoBruto - ajustesAplicados);
    const eventoProgPendiente = await buscarEventoProgramadoPendiente(
      item.reglaId,
      fechaDom
    );
    let descPrestamo = { monto: 0, lineas: [] };
    if (eventoProgPendiente) {
      descPrestamo = await calcularDescuentoPrestamoParaPago(
        eventoProgPendiente,
        montoNetoBase
      );
    } else if (item.reglaId) {
      descPrestamo = await calcularDescuentoPrestamoParaPago(
        {
          cedulaBeneficiario: item.cedula,
          reglaPagoId: item.reglaId,
          transaccionNomina: "Dominical",
          nombreBeneficiario: item.nombre,
          numeroCuota: 1,
          totalCuotas: 1,
        },
        montoNetoBase
      );
    }
    const montoDescPrestamo = Number(descPrestamo.monto) || 0;
    const montoNeto = Math.max(0, montoNetoBase - montoDescPrestamo);

    let txPago = null;
    if (montoNeto > 0 || montoDescPrestamo > 0) {
      const cuentaPago = await resolverCuentaPagoDominical();
      if (montoNeto > 0) {
        txPago = await crearTransaccionFinanciera({
          fecha: new Date(),
          fechaContable: fechaContableItem,
          sucursal: opciones.sucursal || "matriz",
          cliente: item.nombre,
          beneficiario: item.nombre,
          cedula: item.cedula,
          centroCosto: item.centroCosto || "",
          valor: montoNeto,
          tipoPago: "Egreso",
          cuenta: cuentaPago.cuenta,
          tipoCuenta: cuentaPago.tipoCuenta,
          subCuenta: cuentaPago.subCuenta,
          tipoTransaccion: TIPO_PAGO,
          notas: construirNotasPagoDominical(
            item,
            fechaDom,
            `Facturación base cálculo $${item.facturacionNetaCalculo ?? simulacion.facturacion.facturacionNeta}. Rango ${item.rangoAplicado}.${
              montoDescPrestamo > 0
                ? ` Descuento préstamo $${montoDescPrestamo.toFixed(2)}.`
                : ""
            }${
              String(reglaContable?.notas || "").trim()
                ? ` Nota: ${String(reglaContable.notas).trim()}.`
                : ""
            }`
          ),
          isContabilizada: true,
          usuario: opciones.usuario || "",
        });
      }
    }

    // Cuotas de préstamo: par Ingreso + espejo en ANTICIPOS_NOMINAS_BALANCE (efecto
    // en caja $0; el pago ya sale neto). Anticipos: ya salieron de caja al
    // entregarse, solo se descuentan del sueldo (sin transacción).
    const transaccionesPrestamo = [];
    const paresPrestamo = []; // { linea, par }
    if (montoDescPrestamo > 0.009) {
      const cuentaPrestamo = await resolverCuentaPrestamoDominical();
      try {
        for (const linea of descPrestamo.lineas || []) {
          if (linea.conceptoDescuento === "Anticipo") continue;
          const par = await registrarParBalance({
            base: {
              fecha: new Date(),
              fechaContable: fechaContableItem,
              sucursal: opciones.sucursal || "matriz",
              nombre: item.nombre,
              cedula: item.cedula,
              centroCosto: linea.centroCosto || item.centroCosto || "",
              usuario: opciones.usuario || "",
            },
            ingreso: {
              valor: linea.monto,
              cuenta: cuentaPrestamo.cuenta,
              tipoCuenta: cuentaPrestamo.tipoCuenta,
              subCuenta: cuentaPrestamo.subCuenta,
              tipoTransaccion: "DESCUENTO_PRESTAMO_NOMINA",
              referenciaPrestamo: linea.reglaDescuentoId ? String(linea.reglaDescuentoId) : undefined,
            },
            tipoDocumento: "Cuota préstamo",
            notas: construirNotasPagoDominical(
              item,
              fechaDom,
              linea.etiqueta || "Abono préstamo",
              "Abono préstamo nómina"
            ),
          });
          transaccionesPrestamo.push(par.ingreso);
          paresPrestamo.push({ linea, par });
        }
      } catch (e) {
        for (const { par } of paresPrestamo) {
          await eliminarParBalance({
            transaccionIngresoId: par.ingreso._id,
            transaccionEspejoId: par.espejo._id,
          }).catch(() => null);
        }
        if (txPago) await TransaccionFinanciera.deleteOne({ _id: txPago._id }).catch(() => null);
        throw e;
      }
    }

    const evento = new EventoPagoDominical({
      fechaDominical: fechaDom,
      cedulaBeneficiario: item.cedula,
      nombreBeneficiario: item.nombre,
      cargo: item.cargo,
      reglaPagoId: item.reglaId,
      facturacionBruta: simulacion.facturacion.facturacionBruta,
      devolucionesDia: simulacion.facturacion.devoluciones,
      facturacionNeta:
        item.facturacionNetaCalculo ?? simulacion.facturacion.facturacionNeta,
      limiteFacturacion: item.limiteFacturacion,
      valorRangoAplicado:
        item.rangoAplicado === "superior"
          ? item.valorRangoSuperior
          : item.valorRangoInferior,
      rangoAplicado: item.rangoAplicado,
      montoPagado: montoBruto,
      montoAjustesAplicados: ajustesAplicados,
      montoNetoPagado: montoNeto,
      transaccionPagoId: txPago?._id,
      estado: "Pagado",
      sucursal: opciones.sucursal || "",
      liquidadoPor: opciones.usuario || "",
    });
    await evento.save();
    const eventoProgramado = await marcarEventoProgramadoDominicalLiquidado(
      item,
      fechaDom,
      opciones,
      {
        ...item,
        evento,
        transaccion: txPago,
        montoNeto,
        montoDescuentoPrestamo: montoDescPrestamo,
      }
    );
    if (eventoProgramado && paresPrestamo.length) {
      eventoProgramado.descuentosAplicados = eventoProgramado.descuentosAplicados || [];
      for (const { linea, par } of paresPrestamo) {
        eventoProgramado.descuentosAplicados.push({
          clave: linea.reglaDescuentoId ? `D:${linea.reglaDescuentoId}` : "G",
          tipo: "Prestamo",
          etiqueta: linea.etiqueta || "Cuota préstamo",
          monto: Number(linea.monto) || 0,
          documento: par.codigo,
          reglaDescuentoId: linea.reglaDescuentoId || undefined,
          transaccionIngresoId: par.ingreso._id,
          transaccionEspejoId: par.espejo._id,
          fecha: new Date(),
          fechaContable: fechaContableItem,
          aplicadoPor: opciones.usuario || "",
          alPagar: true,
        });
      }
      await eventoProgramado.save();
    }
    if (eventoProgramado && montoDescPrestamo > 0.009) {
      for (const linea of descPrestamo.lineas || []) {
        const par = (paresPrestamo.find((x) => x.linea === linea) || {}).par;
        await registrarAbonosPrestamo(eventoProgramado, [linea], {
          usuario: opciones.usuario || "",
          transaccionId: par ? par.ingreso._id : txPago?._id,
        });
      }
    }
    resultados.push({
      ...item,
      evento,
      transaccion: txPago,
      montoNeto,
      eventoProgramado,
    });
  }

  const liquidados = resultados.filter((r) => r.evento && !r.error).length;
  const omitidos = resultados.filter(
    (r) => r.error || r.yaLiquidado
  ).length;

  return { simulacion, resultados, liquidados, omitidos };
}

async function aplicarAjustesPendientes(cedula, fechaAplicacion, usuario) {
  const ajustes = await AjusteNominaPendiente.find({
    cedulaBeneficiario: cedula,
    estado: "Pendiente",
  });
  let total = 0;
  for (const aj of ajustes) {
    total += Number(aj.montoAjuste) || 0;
    const cuentaDesc = await resolverCuentaDescuentoDominical();
    const tx = await crearTransaccionFinanciera({
      fecha: new Date(),
      fechaContable: fechaAplicacion,
      cliente: aj.nombreBeneficiario,
      beneficiario: aj.nombreBeneficiario,
      cedula: aj.cedulaBeneficiario,
      valor: aj.montoAjuste,
      tipoPago: "Egreso",
      cuenta: cuentaDesc.cuenta,
      tipoCuenta: cuentaDesc.tipoCuenta,
      subCuenta: cuentaDesc.subCuenta,
      tipoTransaccion: TIPO_AJUSTE,
      notas: construirNotasPagoDominical(
        aj,
        aj.fechaDominical || fechaAplicacion,
        aj.motivo || "Ajuste dominical por anulación",
        "Ajuste dominical"
      ),
      isContabilizada: false,
      usuario,
    });
    aj.estado = "Aplicado";
    aj.transaccionAjusteId = tx._id;
    aj.aplicadoPor = usuario;
    await aj.save();
  }
  return total;
}

async function procesarAjustesPorAnulacionFactura(factura, usuario) {
  if (!factura) return { procesado: false };
  const fechaVenta =
    parseFechaDocumento(factura.fecha) ||
    (factura.createdAt ? new Date(factura.createdAt) : new Date());
  const fechaDom = inicioSemanaDomingo(fechaVenta);

  const eventos = await EventoPagoDominical.find({
    fechaDominical: fechaDom,
    estado: "Pagado",
  });

  if (!eventos.length) {
    return { procesado: false, motivo: "Sin pagos dominicales ese domingo" };
  }

  const config = await obtenerConfigGlobal();
  const facturacion = await calcularFacturacionNetaDia(fechaDom);
  const ajustesGenerados = [];

  for (const evento of eventos) {
    const tms = await TablaMaestraSalarial.findOne({
      cedula: evento.cedulaBeneficiario,
    }).lean();
    const facturacionTrab = await calcularFacturacionTrabajadorDia(
      fechaDom,
      tms
    );
    const facturacionParaCalculo = resolverFacturacionNetaCalculoDominical(
      evento.cargo,
      facturacion.facturacionNeta,
      facturacionTrab
    );
    const tarifa = calcularMontoPorCargo(
      evento.cargo,
      facturacionParaCalculo,
      config.calculoDominical
    );
    const montoCorrecto = tarifa.monto;
    const montoPagado = Number(evento.montoPagado) || 0;
    const diferencia = montoPagado - montoCorrecto;

    if (diferencia > 0.009) {
      const existe = await AjusteNominaPendiente.findOne({
        eventoPagoDominicalId: evento._id,
        facturaAnuladaId: factura._id,
        estado: { $ne: "Cancelado" },
      });
      if (existe) continue;

      const ajuste = new AjusteNominaPendiente({
        cedulaBeneficiario: evento.cedulaBeneficiario,
        nombreBeneficiario: evento.nombreBeneficiario,
        fechaDominical: fechaDom,
        eventoPagoDominicalId: evento._id,
        facturaAnuladaId: factura._id,
        facturacionAnterior: evento.facturacionNeta,
        facturacionNueva: facturacionParaCalculo,
        montoPagadoAnterior: montoPagado,
        montoCorrecto,
        montoAjuste: diferencia,
        motivo: `Anulación factura ${factura.documento_n || factura._id}. Facturación para cálculo bajó de $${evento.facturacionNeta} a $${facturacionParaCalculo}. Se debitará $${diferencia} en el próximo pago.`,
      });
      await ajuste.save();
      ajustesGenerados.push(ajuste);
    }
  }

  return {
    procesado: true,
    fechaDominical: fechaDom,
    facturacionNueva: facturacion.facturacionNeta,
    ajustesGenerados,
  };
}

module.exports = {
  calcularFacturacionNetaDia,
  calcularFacturacionTrabajadorDia,
  coincideUsernameTrabajador,
  parseFechaDocumento,
  esFechaEnDia,
  calcularMontoPorCargo,
  resolverFacturacionNetaCalculoDominical,
  usaFacturacionTiendaPorCargo,
  simularLiquidacionDominical,
  liquidarDominical,
  procesarAjustesPorAnulacionFactura,
  sumarAjustesPendientes,
  esDomingo,
  normalizarCargoDominical,
};
