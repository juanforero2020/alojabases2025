/**
 * Comprobante de pago para los pagos de nómina (botón "Pagar" de pagos programados):
 * pagos de nómina (A/B), desembolsos de préstamos y anticipos (D).
 *
 * Se arma igual que en el módulo Comprobante de pago:
 *  - documento ComprobantePago con su lista de operaciones (cuenta / subcuenta / valor),
 *  - consecutivo tomado de Contadores.comprobantePago_Ndocumento,
 *  - las transacciones financieras del pago quedan enlazadas con
 *    rCajaId = "CP" + número e id_documento = número.
 *
 * Las transacciones conservan su tipoTransaccion de nómina (PAGO_NOMINA_*, DESEMBOLSO_*,
 * DESCUENTO_*), así los reportes de nómina siguen funcionando igual.
 */
const ComprobantePago = require("../models/comprobantePago");
const Contadores = require("../models/contadoresIncrementables");
const TransaccionFinanciera = require("../models/transaccionFinanciera");
const SubCuenta = require("../models/subCuentas");
const Cuenta = require("../models/cuentas");

function redondear2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function escapeRegex(valor) {
  return String(valor || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Siguiente consecutivo libre de comprobante de pago (mismo criterio que el módulo). */
async function siguienteIdComprobante() {
  const contador = await Contadores.findOne();
  let id = (Number(contador && contador.comprobantePago_Ndocumento) || 0) + 1;
  // Saltar números ya usados (p. ej. si el contador quedó atrasado).
  // eslint-disable-next-line no-await-in-loop
  while (await ComprobantePago.exists({ idDocumento: id })) id++;
  return { id, contadorId: contador ? contador._id : null };
}

/** Operación comercial (formato del módulo Comprobante de pago) desde una transacción. */
async function operacionDesdeTransaccion(tx) {
  const sub = tx.subCuenta
    ? await SubCuenta.findOne({
        nombre: { $regex: new RegExp(`^${escapeRegex(tx.subCuenta.trim())}$`, "i") },
      }).lean()
    : null;
  let cuentaDoc = null;
  if (sub && sub.id_cuenta && /^[a-fA-F0-9]{24}$/.test(String(sub.id_cuenta))) {
    cuentaDoc = await Cuenta.findById(sub.id_cuenta).lean();
  }
  if (!cuentaDoc && tx.cuenta) {
    cuentaDoc = await Cuenta.findOne({ nombre: tx.cuenta }).lean();
  }
  // Por número de cuenta ("2.1 PRESTAMOS" vs "2.1 PRÉSTAMOS").
  const prefijo = String(tx.cuenta || tx.subCuenta || "").match(/^(\d+\.\d+)/);
  if (!cuentaDoc && prefijo) {
    cuentaDoc = await Cuenta.findOne({
      nombre: { $regex: new RegExp(`^${escapeRegex(prefijo[1])}\\s`, "i") },
    }).lean();
  }
  return {
    tipoCuenta: tx.tipoCuenta || (cuentaDoc && cuentaDoc.tipoCuenta) || "",
    nombreCuenta: tx.cuenta || (cuentaDoc && cuentaDoc.nombre) || "",
    idCuenta: cuentaDoc ? String(cuentaDoc._id) : sub && sub.id_cuenta ? String(sub.id_cuenta) : "",
    nombreSubcuenta: tx.subCuenta || "",
    idSubCuenta: sub ? String(sub._id) : "",
    nOrden: tx.ordenCompra || undefined,
    numFactura: tx.numFactura || "",
    mcaCajaMenor: tx.isContabilizada !== false,
    valor: redondear2(tx.valor),
  };
}

/**
 * Crea el comprobante de pago de un pago de nómina y enlaza sus transacciones.
 * @param {object} p
 * @param {object} p.evento        EventoPagoProgramado pagado
 * @param {object} p.regla         ReglaPagoNomina del evento
 * @param {object|null} p.transaccion            egreso principal (bruto o neto)
 * @param {object[]} p.transaccionesDescuento    descuentos aplicados en el pago
 * @param {number} p.montoPagado   valor entregado al beneficiario (neto)
 * @param {string} p.concepto      "Pago nómina", "Desembolso anticipo", ...
 * @param {object} p.opciones      { usuario, sucursal }
 * @returns {Promise<{_id, idDocumento, numero, total}|null>}
 */
async function crearComprobantePagoNomina(p) {
  const { evento, regla, transaccion, opciones = {} } = p;
  const descuentos = p.transaccionesDescuento || [];
  // Sin egreso no hay pago que comprobar (p. ej. neto $0 cubierto por descuentos).
  if (!transaccion || !(Number(transaccion.valor) > 0.009)) return null;
  const transacciones = [transaccion, ...descuentos].filter(Boolean);

  const operaciones = [];
  for (const tx of transacciones) {
    // eslint-disable-next-line no-await-in-loop
    operaciones.push(await operacionDesdeTransaccion(tx));
  }

  const valorEgreso = redondear2(transaccion ? transaccion.valor : 0);
  // Modelo de balanceo en tiempo real: el egreso ya es el neto y las deducciones
  // (descuentos, cuotas y anticipos) vienen aparte con su documento ANT.
  const deducciones = (p.deducciones || []).filter((d) => Number(d.monto) > 0.009);
  const totalDescuentos = deducciones.length
    ? redondear2(deducciones.reduce((s, d) => s + (Number(d.monto) || 0), 0))
    : redondear2(descuentos.reduce((s, t) => s + (Number(t.valor) || 0), 0));
  const neto = redondear2(
    p.montoPagado != null
      ? p.montoPagado
      : deducciones.length
      ? valorEgreso
      : valorEgreso - totalDescuentos
  );
  const brutoMostrado = deducciones.length ? redondear2(neto + totalDescuentos) : valorEgreso;
  const base = transaccion || transacciones[0];

  const codigo = (regla && regla.codigoPrestamo) || evento.codigoPrestamo || "";
  const documento = [
    codigo,
    evento.nFacturaProveedor || (regla && regla.nFacturaProveedor)
      ? `Factura ${evento.nFacturaProveedor || regla.nFacturaProveedor}`
      : "",
    `Cuota ${evento.numeroCuota}/${evento.totalCuotas}`,
  ]
    .filter(Boolean)
    .join(" - ");

  const detalleDeducciones = deducciones.length
    ? ` Deducciones: ${deducciones
        .map((d) => `${d.documento ? d.documento + " " : ""}${d.etiqueta || d.tipo || "Descuento"} $${Number(d.monto).toFixed(2)}`)
        .join("; ")}.`
    : "";
  const detalleValores = totalDescuentos > 0.009
    ? `Bruto: $${brutoMostrado.toFixed(2)} - Descuentos: $${totalDescuentos.toFixed(2)} = Neto pagado: $${neto.toFixed(2)}.${detalleDeducciones}`
    : `Valor pagado: $${neto.toFixed(2)}.`;
  const observaciones = [
    `${p.concepto || "Pago nómina"} (${evento.transaccionNomina || (regla && regla.transaccionNomina) || ""}).`,
    detalleValores,
    base.notas || "",
    "Generado desde Nómina - Pagos programados.",
  ]
    .filter(Boolean)
    .join(" ");

  const esExterno = regla && regla.tipoBeneficiario === "Externo";
  let comprobante = null;
  // Reintento por si otro usuario tomó el mismo número al mismo tiempo.
  for (let intento = 0; intento < 3 && !comprobante; intento++) {
    // eslint-disable-next-line no-await-in-loop
    const { id, contadorId } = await siguienteIdComprobante();
    const doc = new ComprobantePago({
      idDocumento: id,
      fecha: base.fecha || new Date(),
      fechaContable: base.fechaContable || base.fecha || new Date(),
      documento,
      centroCosto: evento.centroCosto || "",
      usuario: opciones.usuario || "",
      sucursal: opciones.sucursal || base.sucursal || "matriz",
      beneficiario: evento.nombreBeneficiario || "",
      proveedor: esExterno ? evento.nombreBeneficiario || "" : "",
      ruc: evento.cedulaBeneficiario || "",
      telefono: "",
      total: neto,
      estadoComprobante: "Activo",
      observaciones,
      operacionesComercialesList: operaciones,
    });
    // eslint-disable-next-line no-await-in-loop
    await doc.save();
    // eslint-disable-next-line no-await-in-loop
    const duplicados = await ComprobantePago.countDocuments({ idDocumento: id });
    if (duplicados > 1) {
      // eslint-disable-next-line no-await-in-loop
      await ComprobantePago.deleteOne({ _id: doc._id });
      continue;
    }
    comprobante = doc;
    if (contadorId) {
      // eslint-disable-next-line no-await-in-loop
      await Contadores.updateOne(
        { _id: contadorId },
        { $max: { comprobantePago_Ndocumento: id } }
      );
    }
  }
  if (!comprobante) throw new Error("No se pudo obtener un número de comprobante de pago");

  const numero = "CP" + comprobante.idDocumento;
  await TransaccionFinanciera.updateMany(
    { _id: { $in: transacciones.map((t) => t._id) } },
    { $set: { rCajaId: numero, id_documento: comprobante.idDocumento } }
  );
  transacciones.forEach((t) => {
    t.rCajaId = numero;
    t.id_documento = comprobante.idDocumento;
  });

  return {
    _id: comprobante._id,
    idDocumento: comprobante.idDocumento,
    numero,
    total: neto,
  };
}

module.exports = { crearComprobantePagoNomina, operacionDesdeTransaccion, siguienteIdComprobante };
