const ReglaPagoNomina = require("../models/reglaPagoNomina");
const EventoPagoProgramado = require("../models/eventoPagoProgramado");
const {
  generarFechasPorRegla,
  etiquetaFechaCorta,
} = require("./proyeccionPagosNomina");

const CUOTAS_SEG_SOCIAL = 4;
const TRANSACCION_SEG_SOCIAL = "pago seguridad social";

function redondear2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function normalizarTexto(valor) {
  return (valor || "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function esTransaccionSeguridadSocial(transaccion) {
  return normalizarTexto(transaccion).includes("seguridad social");
}

function esDescuentosGenerales(transaccion) {
  const t = normalizarTexto(transaccion);
  return t === "descuentos" || (!esTransaccionSeguridadSocial(transaccion) && t.includes("descuento"));
}

function esBeneficiarioExterno(tipo) {
  return normalizarTexto(tipo) === "externo";
}

function esDescuentoExternoTipoC(regla) {
  return (
    !!regla &&
    esDescuentosGenerales(regla.transaccionNomina) &&
    esBeneficiarioExterno(regla.tipoBeneficiario)
  );
}

function idStr(valor) {
  if (!valor) return "";
  if (typeof valor === "object" && valor._id) return String(valor._id);
  return String(valor);
}

function fuentesDescuentoSeleccionadas(regla) {
  return (regla.fuentesDescuentoPrestamo || []).filter((f) => {
    if (!f || !f.eventoPagoId) return false;
    if (f.seleccionado === false) return false;
    return redondear2(f.monto) > 0;
  });
}

function tieneFuentesDescuentoEvento(regla) {
  return fuentesDescuentoSeleccionadas(regla).length > 0;
}

function montoDesdeFuentesEvento(reglaC, evento) {
  const fuente = fuentesDescuentoSeleccionadas(reglaC).find(
    (f) => idStr(f.eventoPagoId) === idStr(evento && evento._id)
  );
  return fuente ? redondear2(fuente.monto || 0) : 0;
}

function inicioSemanaLunes(fecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  const dia = d.getDay();
  const diff = dia === 0 ? -6 : 1 - dia;
  d.setDate(d.getDate() + diff);
  return d;
}

function mismaSemanaCalendario(fechaA, fechaB) {
  return (
    inicioSemanaLunes(fechaA).getTime() === inicioSemanaLunes(fechaB).getTime()
  );
}

function fechaReferenciaAplicacion(regla) {
  if (normalizarTexto(regla.semanaAplicacion) === "esta semana") {
    return new Date();
  }
  const f = regla.fechaAplicacionDescuento;
  return f ? new Date(f) : new Date();
}

function distribuirEnCuotas(total, n = CUOTAS_SEG_SOCIAL) {
  const t = redondear2(total);
  const cuotas = [];
  let acum = 0;
  for (let i = 0; i < n; i++) {
    const c =
      i === n - 1 ? redondear2(t - acum) : redondear2(t / n);
    cuotas.push(c);
    acum = redondear2(acum + c);
  }
  return cuotas;
}

function cuotaSegSocial(montoTotal) {
  const cuotas = distribuirEnCuotas(montoTotal);
  return cuotas[0] || 0;
}

/** Primeras 4 fechas semanales de cada mes calendario (índice 1–4). */
function mapaPrimerasCuatroSemanasDelMes(fechas) {
  const porMes = new Map();
  (fechas || []).forEach((f) => {
    const d = new Date(f);
    d.setHours(0, 0, 0, 0);
    const clave = `${d.getFullYear()}-${d.getMonth()}`;
    if (!porMes.has(clave)) porMes.set(clave, []);
    porMes.get(clave).push(d);
  });
  const indicePorFecha = new Map();
  porMes.forEach((lista) => {
    lista.sort((a, b) => a - b);
    lista.slice(0, CUOTAS_SEG_SOCIAL).forEach((f, i) => {
      indicePorFecha.set(f.getTime(), i + 1);
    });
  });
  return indicePorFecha;
}

function debeAplicarDescuentoEnFecha(fecha, indicePorFecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return indicePorFecha.has(d.getTime());
}

function indiceCuotaEnMes(fecha, indicePorFecha) {
  return indicePorFecha.get(new Date(fecha).setHours(0, 0, 0, 0)) || 0;
}

function generarTablaCuotasSegSocial(regla, opciones = {}) {
  const total = redondear2(regla.montoTotalDeuda || regla.monto || 0);
  const cuotasValores = distribuirEnCuotas(total);
  const reglaRef = opciones.reglaAsociada || regla;
  const fechas = generarFechasPorRegla(reglaRef, {
    mesesProyeccion: opciones.mesesProyeccion || 3,
    fechaDesde: opciones.fechaDesde || regla.fechaInicioPagos,
    fechaHasta: opciones.fechaHasta,
  });
  const indicePorFecha = mapaPrimerasCuatroSemanasDelMes(fechas);
  const filas = [];
  let n = 0;
  fechas.forEach((fecha) => {
    const idx = indiceCuotaEnMes(fecha, indicePorFecha);
    if (!idx) return;
    n += 1;
    const montoCuota = cuotasValores[Math.min(idx - 1, CUOTAS_SEG_SOCIAL - 1)];
    filas.push({
      numeroCuota: idx,
      fechaMin: new Date(fecha),
      fechaMax: new Date(fecha),
      monto: montoCuota,
      etiquetaMes: `${fecha.getMonth() + 1}/${fecha.getFullYear()}`,
    });
  });
  return { tabla: filas, cuotaEvento: cuotasValores[0], total, cuotasValores };
}

function generarTablaDescuentoGeneral(regla, opciones = {}) {
  const total = redondear2(regla.montoTotalDeuda || regla.monto || 0);
  const modalidad = regla.modalidadDescuento || "Valor unico";
  const nCuotas =
    modalidad === "Por cuota"
      ? Math.max(1, Number(regla.cuotas) || 1)
      : 1;
  const cuotasValores = distribuirEnCuotas(total, nCuotas);
  const reglaRef = opciones.reglaAsociada || regla;
  const fechaRef = fechaReferenciaAplicacion(regla);
  const inicioRef = inicioSemanaLunes(fechaRef);

  const fechas = generarFechasPorRegla(reglaRef, {
    mesesProyeccion: opciones.mesesProyeccion || 6,
    fechaDesde: inicioRef,
  });

  let fechasObjetivo = [];
  if (nCuotas === 1) {
    fechasObjetivo = fechas.filter((f) => mismaSemanaCalendario(f, fechaRef));
    if (!fechasObjetivo.length) {
      fechasObjetivo = fechas.slice(0, 1);
    } else {
      fechasObjetivo = fechasObjetivo.slice(0, 1);
    }
  } else {
    fechasObjetivo = fechas.slice(0, nCuotas);
  }

  const filas = fechasObjetivo.map((fecha, i) => ({
    numeroCuota: i + 1,
    fechaMin: new Date(fecha),
    fechaMax: new Date(fecha),
    monto: cuotasValores[Math.min(i, cuotasValores.length - 1)],
    etiquetaMes: `${fecha.getMonth() + 1}/${fecha.getFullYear()}`,
  }));

  return {
    tabla: filas,
    cuotaEvento: cuotasValores[0],
    total,
    cuotasValores,
    nCuotas,
  };
}

function seleccionarEventosDescuentoGeneral(reglaC, eventos) {
  const modalidad = reglaC.modalidadDescuento || "Valor unico";
  const nCuotas =
    modalidad === "Por cuota"
      ? Math.max(1, Number(reglaC.cuotas) || 1)
      : 1;
  const cuotasValores = distribuirEnCuotas(
    redondear2(reglaC.montoTotalDeuda || reglaC.monto || 0),
    nCuotas
  );
  const fechaRef = fechaReferenciaAplicacion(reglaC);
  const inicioRef = inicioSemanaLunes(fechaRef);
  const lista = [...eventos].sort(
    (a, b) => new Date(a.fechaProgramada) - new Date(b.fechaProgramada)
  );

  let candidatos = [];
  if (nCuotas === 1) {
    candidatos = lista.filter((e) =>
      mismaSemanaCalendario(e.fechaProgramada, fechaRef)
    );
    if (!candidatos.length) {
      candidatos = lista
        .filter((e) => new Date(e.fechaProgramada) >= inicioRef)
        .slice(0, 1);
    } else {
      candidatos = candidatos.slice(0, 1);
    }
  } else {
    candidatos = lista
      .filter((e) => new Date(e.fechaProgramada) >= inicioRef)
      .slice(0, nCuotas);
  }

  return candidatos.map((ev, i) => ({
    evento: ev,
    montoDescuento: cuotasValores[Math.min(i, cuotasValores.length - 1)],
  }));
}

function montoDescuentoSegSocialEnEvento(reglaC, evento, todosEventos) {
  const cuotaDesc = cuotaSegSocial(reglaC.montoTotalDeuda || reglaC.monto || 0);
  const inicio = reglaC.fechaInicioPagos
    ? new Date(reglaC.fechaInicioPagos)
    : null;
  if (inicio) {
    inicio.setHours(0, 0, 0, 0);
    const fechaEvento = new Date(evento.fechaProgramada);
    fechaEvento.setHours(0, 0, 0, 0);
    if (fechaEvento < inicio) return 0;
  }
  const fechas = (todosEventos || [])
    .map((e) => e.fechaProgramada)
    .filter((fecha) => !inicio || new Date(fecha) >= inicio);
  const indicePorFecha = mapaPrimerasCuatroSemanasDelMes(fechas);
  return debeAplicarDescuentoEnFecha(evento.fechaProgramada, indicePorFecha)
    ? cuotaDesc
    : 0;
}

function montoDescuentoGeneralEnEvento(reglaC, evento, todosEventos) {
  const aplicaciones = seleccionarEventosDescuentoGeneral(reglaC, todosEventos);
  const item = aplicaciones.find(
    (a) => String(a.evento._id) === String(evento._id)
  );
  return item ? redondear2(item.montoDescuento) : 0;
}

function montoDescuentoReglaCEnEvento(reglaC, evento, todosEventos) {
  if (tieneFuentesDescuentoEvento(reglaC)) {
    return montoDesdeFuentesEvento(reglaC, evento);
  }
  if (esDescuentosGenerales(reglaC.transaccionNomina)) {
    return montoDescuentoGeneralEnEvento(reglaC, evento, todosEventos);
  }
  return montoDescuentoSegSocialEnEvento(reglaC, evento, todosEventos);
}

function reglaCPlain(regla) {
  if (!regla) return null;
  return typeof regla.toObject === "function" ? regla.toObject() : { ...regla };
}

function incluirReglaCAdicional(reglasC, reglaCAdicional) {
  if (!reglaCAdicional) return reglasC;
  const idExtra = reglaCAdicional._id ? String(reglaCAdicional._id) : null;
  if (idExtra && reglasC.some((r) => String(r._id) === idExtra)) {
    return reglasC;
  }
  return [...reglasC, reglaCAdicional];
}

/** Suma todos los descuentos tipo C autorizados sobre los eventos de la regla A. */
async function recalcularDescuentosEnEventos(reglaA, opciones = {}) {
  const reglaCAdicional = reglaCPlain(opciones.reglaCAdicional);
  const reglasC = incluirReglaCAdicional(
    await ReglaPagoNomina.find({
      reglaPagoAsociadaId: reglaA._id,
      tipoRegla: "C",
      estadoRegla: "Autorizada",
    }).lean(),
    reglaCAdicional
  );

  const eventos = await EventoPagoProgramado.find({
    reglaPagoId: reglaA._id,
    estado: { $in: ["Pendiente", "Parcial"] },
  }).sort({ fechaProgramada: 1 });
  // Para repartir los descuentos ya autorizados se usan TODOS los pagos de la
  // nómina (como al calcular el pago): un descuento cuyo pago ya se ejecutó se
  // cobró ahí y no debe pasar al siguiente pago pendiente.
  const todosEventos = await EventoPagoProgramado.find({
    reglaPagoId: reglaA._id,
    estado: { $ne: "Anulado" },
  }).sort({ fechaProgramada: 1 });

  const montoBrutoNomina = redondear2(reglaA.monto || 0);
  let actualizados = 0;
  let eventosConDescuento = 0;
  let eventosConDescuentoRegla = 0;
  let cuotaDescReferencia = 0;
  let cuotaDescRegla = 0;

  for (const evento of eventos) {
    const bruto =
      evento.montoBruto != null
        ? redondear2(evento.montoBruto)
        : montoBrutoNomina > 0
        ? montoBrutoNomina
        : redondear2(evento.monto);

    let descTotal = 0;
    const reglasQueAplican = [];

    const notasAplicadas = [];

    for (const reglaC of reglasC) {
      const desc = montoDescuentoReglaCEnEvento(
        reglaC,
        evento,
        reglaCAdicional && idStr(reglaC._id) === idStr(reglaCAdicional._id) ? eventos : todosEventos
      );
      if (desc > 0) {
        descTotal = redondear2(descTotal + desc);
        reglasQueAplican.push(reglaC._id);
        const notaC = String(reglaC.notas || "").trim();
        if (notaC) notasAplicadas.push(notaC);
        if (!cuotaDescReferencia) {
          cuotaDescReferencia = desc;
        }
      }
    }

    if (reglaCAdicional) {
      const descRegla = montoDescuentoReglaCEnEvento(
        reglaCAdicional,
        evento,
        eventos
      );
      if (descRegla > 0) {
        eventosConDescuentoRegla += 1;
        if (!cuotaDescRegla) cuotaDescRegla = descRegla;
        const notaExtra = String(reglaCAdicional.notas || "").trim();
        if (
          notaExtra &&
          !notasAplicadas.includes(notaExtra)
        ) {
          notasAplicadas.push(notaExtra);
        }
      }
    }

    evento.montoBruto = bruto;
    evento.montoDescuento = descTotal;
    evento.monto = redondear2(Math.max(0, bruto - descTotal));
    evento.reglaDescuentoId = reglasQueAplican[0] || null;
    evento.notas = [...new Set(notasAplicadas)].join(" | ") || "";

    if (descTotal === 0) {
      evento.monto = bruto;
      evento.montoBruto = null;
      evento.reglaDescuentoId = null;
      evento.notas = "";
    } else {
      eventosConDescuento += 1;
    }

    await evento.save();
    actualizados += 1;
  }

  if (reglaA?.cedulaBeneficiario) {
    const {
      recalcularPrestamosBeneficiario,
    } = require("./proyeccionPagosTipoD");
    await recalcularPrestamosBeneficiario(reglaA.cedulaBeneficiario);
  }

  return {
    actualizados,
    eventosConDescuento,
    eventosConDescuentoRegla,
    cuotaDesc: cuotaDescRegla || cuotaDescReferencia,
  };
}

function construirProyeccionTipoC(regla, opciones = {}) {
  const MESES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  if (esDescuentoExternoTipoC(regla)) {
    const total = redondear2(regla.montoTotalDeuda || regla.monto || 0);
    const fuentes = fuentesDescuentoSeleccionadas(regla);
    const fuente = fuentes[0];
    const fecha = fuente && fuente.fechaEvento
      ? new Date(fuente.fechaEvento)
      : new Date();
    const factura = (regla.nFacturaProveedor || "").toString().trim();
    const concepto = (regla.conceptoDescuento || "Descuento").toString().trim();
    const etiquetaPago = fuente
      ? `${concepto} — ${fuente.transaccionNomina || "Pago programado"}`
      : factura
        ? `${concepto} — Factura ${factura}`
        : concepto;
    return {
      etiquetaFila: fuente
        ? `Descuento en ${fuente.transaccionNomina || "pago programado"}`
        : factura
          ? `Descuento factura ${factura}`
          : "Descuento sobre factura pendiente",
      meses: [
        {
          mes: MESES[fecha.getMonth()],
          anio: fecha.getFullYear(),
          ocurrencias: [
            {
              fecha,
              etiqueta: etiquetaPago,
              monto: total,
              montoDescuento: total,
              montoNeto: total,
            },
          ],
        },
      ],
      tipoRegla: "C",
      montoTotalDescuento: total,
    };
  }

  const reglaAsociada = opciones.reglaAsociada;
  if (!reglaAsociada) {
    return {
      etiquetaFila: regla.transaccionNomina || "Descuento",
      meses: [],
      tipoRegla: "C",
      advertencia: "Seleccione la regla de pago asociada",
    };
  }

  const montoBrutoPago = redondear2(reglaAsociada.monto || 0);
  const esGeneral = esDescuentosGenerales(regla.transaccionNomina);
  const cuotaDesc = esGeneral
    ? redondear2(
        (regla.montoTotalDeuda || regla.monto || 0) /
          (regla.modalidadDescuento === "Por cuota"
            ? Math.max(1, Number(regla.cuotas) || 1)
            : 1)
      )
    : cuotaSegSocial(regla.montoTotalDeuda || regla.monto || 0);
  const fechas = generarFechasPorRegla(reglaAsociada, {
    ...opciones,
    fechaDesde:
      opciones.fechaDesde ||
      (!esGeneral ? regla.fechaInicioPagos : undefined),
  });
  const indicePorFecha = esGeneral
    ? null
    : mapaPrimerasCuatroSemanasDelMes(fechas);
  const tablaGeneral = esGeneral
    ? generarTablaDescuentoGeneral(regla, {
        reglaAsociada: reglaAsociada,
        mesesProyeccion: opciones.mesesProyeccion || 3,
      }).tabla
    : [];
  const mapa = new Map();

  fechas.forEach((fecha) => {
    const claveMes = `${fecha.getFullYear()}-${fecha.getMonth()}`;
    if (!mapa.has(claveMes)) {
      mapa.set(claveMes, {
        mes: MESES[fecha.getMonth()],
        anio: fecha.getFullYear(),
        ocurrencias: [],
      });
    }
    let aplica = false;
    let desc = 0;
    if (esGeneral) {
      const t = new Date(fecha).setHours(0, 0, 0, 0);
      const fila = tablaGeneral.find(
        (f) => new Date(f.fechaMin).setHours(0, 0, 0, 0) === t
      );
      if (fila) {
        aplica = true;
        desc = fila.monto;
      }
    } else {
      aplica = debeAplicarDescuentoEnFecha(fecha, indicePorFecha);
      desc = aplica ? cuotaDesc : 0;
    }
    const neto = redondear2(montoBrutoPago - desc);
    mapa.get(claveMes).ocurrencias.push({
      fecha,
      etiqueta: etiquetaFechaCorta(fecha),
      monto: neto,
      montoBruto: montoBrutoPago,
      montoDescuento: desc,
      montoNeto: neto,
    });
  });

  const etiquetaConcepto = regla.conceptoDescuento
    ? ` — ${regla.conceptoDescuento}`
    : "";
  return {
    etiquetaFila: `${regla.transaccionNomina || "Descuento"}${etiquetaConcepto} (neto a liquidar)`,
    meses: Array.from(mapa.values()).sort(
      (a, b) =>
        a.anio - b.anio || MESES.indexOf(a.mes) - MESES.indexOf(b.mes)
    ),
    tipoRegla: "C",
    cuotaDescuento: cuotaDesc,
    montoTotalDescuento: redondear2(regla.montoTotalDeuda || regla.monto || 0),
  };
}

async function cargarReglaAsociada(reglaC) {
  if (!reglaC.reglaPagoAsociadaId) return null;
  const regla = await ReglaPagoNomina.findById(reglaC.reglaPagoAsociadaId);
  if (!regla || regla.tipoRegla !== "A" || regla.estadoRegla !== "Autorizada") {
    return null;
  }
  return regla;
}

async function aplicarDescuentosEnEventos(reglaC, reglaA) {
  const resultado = await recalcularDescuentosEnEventos(reglaA, {
    reglaCAdicional: reglaC,
  });
  const actualizados =
    reglaC != null
      ? resultado.eventosConDescuentoRegla
      : resultado.eventosConDescuento;
  return {
    actualizados,
    cuotaDesc: resultado.cuotaDesc,
  };
}

async function quitarDescuentosRegla(reglaCId) {
  const reglaC = await ReglaPagoNomina.findById(reglaCId).lean();
  if (!reglaC) return 0;
  if (tieneFuentesDescuentoEvento(reglaC) && reglaC.cedulaBeneficiario) {
    const {
      recalcularPrestamosBeneficiario,
    } = require("./proyeccionPagosTipoD");
    return recalcularPrestamosBeneficiario(reglaC.cedulaBeneficiario);
  }
  if (!reglaC.reglaPagoAsociadaId) return 0;
  const reglaA = await ReglaPagoNomina.findById(reglaC.reglaPagoAsociadaId);
  if (!reglaA) return 0;
  const { actualizados } = await recalcularDescuentosEnEventos(reglaA);
  return actualizados;
}

function mismaFechaCalendario(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  da.setHours(0, 0, 0, 0);
  db.setHours(0, 0, 0, 0);
  return da.getTime() === db.getTime();
}

async function evaluarDescuentoTipoCVsEventos(reglaC, opciones = {}) {
  const reglaA = opciones.reglaA;
  if (!reglaA || !reglaA._id) {
    return { ok: true, filas: [], mensaje: null };
  }

  const reglaNorm = opciones.reglaNormalizada || reglaC;
  const excluirReglaCId = opciones.excluirReglaCId || reglaC._id || null;
  const brutoNomina = redondear2(reglaA.monto || 0);

  const eventos = await EventoPagoProgramado.find({
    reglaPagoId: reglaA._id,
    estado: { $in: ["Pendiente", "Parcial"] },
  }).sort({ fechaProgramada: 1 });
  // Descuentos ya autorizados: se reparten sobre TODOS los pagos (como al calcular
  // el pago), para no volver a contar los que ya se cobraron en pagos ejecutados.
  const todosEventos = await EventoPagoProgramado.find({
    reglaPagoId: reglaA._id,
    estado: { $ne: "Anulado" },
  }).sort({ fechaProgramada: 1 });

  const filtroReglas = {
    reglaPagoAsociadaId: reglaA._id,
    tipoRegla: "C",
    estadoRegla: "Autorizada",
  };
  if (excluirReglaCId) {
    filtroReglas._id = { $ne: excluirReglaCId };
  }
  const reglasCExistentes = await ReglaPagoNomina.find(filtroReglas).lean();

  const conflictos = [];
  const filas = [];

  const procesarFecha = (fechaRef, descNuevo) => {
    const descNuevoR = redondear2(descNuevo);
    if (descNuevoR <= 0) return;

    const evento = eventos.find((e) =>
      mismaFechaCalendario(e.fechaProgramada, fechaRef)
    );

    const bruto = evento
      ? evento.montoBruto != null
        ? redondear2(evento.montoBruto)
        : brutoNomina
      : brutoNomina;

    if (!bruto) return;

    let descExistente = 0;
    if (evento) {
      for (const reglaEx of reglasCExistentes) {
        descExistente = redondear2(
          descExistente +
            montoDescuentoReglaCEnEvento(reglaEx, evento, todosEventos)
        );
      }
      // Anticipos y cuotas de préstamo ya asignados a este pago.
      descExistente = redondear2(descExistente + (Number(evento.montoDescuentoPrestamo) || 0));
    }

    const totalDesc = redondear2(descExistente + descNuevoR);
    const netoProyectado = redondear2(bruto - totalDesc);
    const fila = {
      fechaMin: new Date(fechaRef),
      bruto,
      descuentoExistente: descExistente,
      descuentoNuevo: descNuevoR,
      totalDescuento: totalDesc,
      netoProyectado,
      descuentoValido: totalDesc <= bruto + 0.009,
    };
    filas.push(fila);
    if (!fila.descuentoValido) conflictos.push(fila);
  };

  if (opciones.tabla && opciones.tabla.length) {
    for (const filaTabla of opciones.tabla) {
      procesarFecha(filaTabla.fechaMin, filaTabla.monto);
    }
  } else {
    for (const evento of eventos) {
      const descNuevo = montoDescuentoReglaCEnEvento(
        reglaNorm,
        evento,
        eventos
      );
      if (descNuevo > 0) {
        procesarFecha(evento.fechaProgramada, descNuevo);
      }
    }
  }

  if (!conflictos.length) {
    return { ok: true, filas, mensaje: null };
  }

  const detalle = conflictos
    .slice(0, 3)
    .map((c) => {
      const f = new Date(c.fechaMin).toLocaleDateString("es-EC");
      return `${f}: pago $${c.bruto.toFixed(2)}, ya descontado $${c.descuentoExistente.toFixed(2)} + nuevo $${c.descuentoNuevo.toFixed(2)}`;
    })
    .join("; ");

  return {
    ok: false,
    filas,
    mensaje: `En ${conflictos.length} fecha(s) el descuento supera lo disponible. ${detalle}${
      conflictos.length > 3 ? "…" : ""
    }. Reduzca el monto, use más cuotas o revise descuentos ya autorizados.`,
    conflictos,
  };
}

function enriquecerTablaDescuentoEvaluacion(tabla, evaluacion, montoBrutoFallback) {
  const brutoFb = redondear2(montoBrutoFallback || 0);

  return (tabla || []).map((fila) => {
    const match = (evaluacion.filas || []).find((e) =>
      mismaFechaCalendario(e.fechaMin, fila.fechaMin)
    );
    if (match) {
      return {
        ...fila,
        montoBrutoPago: match.bruto,
        descuentoExistente: match.descuentoExistente,
        descuentoNuevo: match.descuentoNuevo,
        netoProyectado: match.netoProyectado,
        descuentoValido: match.descuentoValido,
      };
    }
    const bruto = brutoFb;
    const nuevo = redondear2(fila.monto);
    const netoProyectado = redondear2(bruto - nuevo);
    return {
      ...fila,
      montoBrutoPago: bruto,
      descuentoExistente: 0,
      descuentoNuevo: nuevo,
      netoProyectado,
      descuentoValido: netoProyectado >= -0.009,
    };
  });
}

module.exports = {
  CUOTAS_SEG_SOCIAL,
  esTransaccionSeguridadSocial,
  esDescuentosGenerales,
  esDescuentoExternoTipoC,
  fuentesDescuentoSeleccionadas,
  tieneFuentesDescuentoEvento,
  distribuirEnCuotas,
  cuotaSegSocial,
  generarTablaCuotasSegSocial,
  generarTablaDescuentoGeneral,
  construirProyeccionTipoC,
  aplicarDescuentosEnEventos,
  recalcularDescuentosEnEventos,
  montoDescuentoReglaCEnEvento,
  quitarDescuentosRegla,
  cargarReglaAsociada,
  mapaPrimerasCuatroSemanasDelMes,
  fechaReferenciaAplicacion,
  evaluarDescuentoTipoCVsEventos,
  enriquecerTablaDescuentoEvaluacion,
};
