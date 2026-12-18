/**
 * Balanceo en tiempo real de descuentos y cuotas de préstamo de nómina.
 *
 * Cada descuento (multa, daño, seguridad social...) o cuota de préstamo de un
 * empleado se registra en el acto como un PAR de transacciones financieras con el
 * mismo documento ANT-XXXX:
 *   - Ingreso  en su subcuenta (1.3.4 Nominas_Descuentos, 1.3.3 Pago o Abono Préstamo...)
 *   - Egreso espejo en ANTICIPOS_NOMINAS_BALANCE (anticipo virtual del mismo valor)
 * Efecto en la caja menor: $0.00. El espejo NO es una deducción del sueldo: la
 * deducción es solo el ingreso. Al pagar la nómina sale únicamente el neto.
 *
 * Si el descuento se registra ANTES del pago (Aplicar/Cobrar), solo se crea el
 * ingreso con su fecha; el espejo se crea al pagar la nómina, con la fecha
 * contable y la caja de ese pago (registrarEspejoBalance), con el mismo ANT.
 */
const TransaccionFinanciera = require("../models/transaccionFinanciera");
const Cuenta = require("../models/cuentas");
const SubCuenta = require("../models/subCuentas");
const { SUBCUENTAS_NOMINA, CUENTA_GASTOS } = require("../utils/cuentasContablesNomina");
const { siguienteCodigoPrestamo } = require("../utils/codigoPrestamoNomina");

const TIPO_TRANSACCION_BALANCE = "BALANCE_ANTICIPO_NOMINA";

function redondear2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function escapeRegex(valor) {
  return String(valor || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

let cacheCuentaBalance = null;

/**
 * Cuenta/subcuenta del espejo. La subcuenta se crea (una sola vez) en la misma
 * cuenta que "1.5.3 Anticipos nomina", como Salida, para que se vea en caja menor.
 */
async function cuentaBalance() {
  if (cacheCuentaBalance) return cacheCuentaBalance;
  const nombreSub = SUBCUENTAS_NOMINA.BALANCE;
  let sub = await SubCuenta.findOne({
    nombre: { $regex: new RegExp(`^${escapeRegex(nombreSub)}$`, "i") },
  });

  let cuentaDoc = null;
  if (sub && sub.id_cuenta) cuentaDoc = await Cuenta.findById(sub.id_cuenta).catch(() => null);
  if (!cuentaDoc) {
    const subAnticipo = await SubCuenta.findOne({
      nombre: { $regex: /^(1\.5\.3\s*Anticipos|1\.7\.8\s*Anticipos)/i },
    });
    if (subAnticipo && subAnticipo.id_cuenta) {
      cuentaDoc = await Cuenta.findById(subAnticipo.id_cuenta).catch(() => null);
    }
  }
  if (!cuentaDoc) {
    cuentaDoc = await Cuenta.findOne({
      nombre: { $regex: new RegExp(`^${escapeRegex(CUENTA_GASTOS)}`, "i") },
    });
  }
  if (!sub) {
    sub = new SubCuenta({
      nombre: nombreSub,
      id_cuenta: cuentaDoc ? String(cuentaDoc._id) : undefined,
      mcaCajaMenor: true,
    });
    await sub.save();
  }

  cacheCuentaBalance = {
    cuenta: (cuentaDoc && cuentaDoc.nombre) || CUENTA_GASTOS,
    tipoCuenta: "Salidas",
    subCuenta: sub.nombre,
  };
  return cacheCuentaBalance;
}

/**
 * Registra el par Ingreso + Egreso espejo con un documento ANT único.
 * Si el espejo no se puede guardar, se borra el ingreso (todo o nada).
 *
 * @param {object} p.base     { fecha, fechaContable, sucursal, nombre, cedula, centroCosto, usuario }
 * @param {object} p.ingreso  { valor, cuenta, tipoCuenta, subCuenta, tipoTransaccion, referenciaPrestamo }
 * @param {string} p.tipoDocumento  "Descuento nómina" | "Cuota préstamo"
 * @param {string} p.notas    detalle del movimiento
 * @param {boolean} p.sinEspejo  true: solo el ingreso (el espejo se crea al pagar)
 * @returns {Promise<{codigo, ingreso, espejo}>}  espejo = null si sinEspejo
 */
async function registrarParBalance(p) {
  const { base, ingreso } = p;
  const valor = redondear2(ingreso.valor);
  if (!(valor > 0.009)) throw new Error("El valor del descuento debe ser mayor a cero");

  const espejoCuenta = await cuentaBalance();
  const codigo = await siguienteCodigoPrestamo(true); // misma secuencia ANT de los anticipos
  const nombre = (base.nombre || "").toString().trim();
  const numDocumento = [codigo, nombre.toUpperCase()].filter(Boolean).join(" ");
  const comunes = {
    fecha: base.fecha || new Date(),
    fechaContable: base.fechaContable || base.fecha || new Date(),
    sucursal: base.sucursal || "matriz",
    cliente: nombre,
    beneficiario: nombre,
    cedula: base.cedula,
    centroCosto: base.centroCosto || "",
    usuario: base.usuario || "",
    isContabilizada: true,
    numDocumento,
    referenciaPrestamo: ingreso.referenciaPrestamo || undefined,
  };

  const txIngreso = new TransaccionFinanciera({
    ...comunes,
    valor,
    tipoPago: "Ingreso",
    cuenta: ingreso.cuenta,
    tipoCuenta: ingreso.tipoCuenta || "Ingresos",
    subCuenta: ingreso.subCuenta,
    tipoTransaccion: ingreso.tipoTransaccion || "DESCUENTO_NOMINA",
    documentoVenta: p.tipoDocumento || "Descuento nómina",
    notas: [codigo, p.notas].filter(Boolean).join(". "),
  });
  await txIngreso.save();
  if (p.sinEspejo) return { codigo, ingreso: txIngreso, espejo: null };

  let txEspejo;
  try {
    txEspejo = await guardarEspejo({ comunes, valor, codigo, nombre, tipoDocumento: p.tipoDocumento, espejoCuenta });
  } catch (e) {
    await TransaccionFinanciera.deleteOne({ _id: txIngreso._id }).catch(() => {});
    throw e;
  }
  return { codigo, ingreso: txIngreso, espejo: txEspejo };
}

async function guardarEspejo({ comunes, valor, codigo, nombre, tipoDocumento, espejoCuenta }) {
  const txEspejo = new TransaccionFinanciera({
    ...comunes,
    valor,
    tipoPago: "Egreso",
    cuenta: espejoCuenta.cuenta,
    tipoCuenta: espejoCuenta.tipoCuenta,
    subCuenta: espejoCuenta.subCuenta,
    tipoTransaccion: TIPO_TRANSACCION_BALANCE,
    documentoVenta: "Anticipo espejo",
    notas: `${codigo}. Contrapartida (anticipo virtual) de: ${tipoDocumento || "descuento"} — ${nombre}`,
  });
  await txEspejo.save();
  return txEspejo;
}

/**
 * Crea el espejo (Egreso en ANTICIPOS_NOMINAS_BALANCE) de un descuento que se
 * registró antes del pago, con la fecha/caja del pago de la nómina y el mismo ANT.
 *
 * @param {object} p.base   { fecha, fechaContable, sucursal, nombre, cedula, centroCosto, usuario }
 * @param {string} p.codigo  ANT del ingreso ("ANT-0087")
 * @param {number} p.valor
 */
async function registrarEspejoBalance(p) {
  const { base } = p;
  const valor = redondear2(p.valor);
  if (!(valor > 0.009)) return null;
  const espejoCuenta = await cuentaBalance();
  const nombre = (base.nombre || "").toString().trim();
  const comunes = {
    fecha: base.fecha || new Date(),
    fechaContable: base.fechaContable || base.fecha || new Date(),
    sucursal: base.sucursal || "matriz",
    cliente: nombre,
    beneficiario: nombre,
    cedula: base.cedula,
    centroCosto: base.centroCosto || "",
    usuario: base.usuario || "",
    isContabilizada: true,
    numDocumento: [p.codigo, nombre.toUpperCase()].filter(Boolean).join(" "),
    referenciaPrestamo: p.referenciaPrestamo || undefined,
  };
  return guardarEspejo({ comunes, valor, codigo: p.codigo, nombre, tipoDocumento: p.tipoDocumento, espejoCuenta });
}

/** Borra las dos transacciones de un par ya registrado. */
async function eliminarParBalance(aplicado) {
  const ids = [aplicado && aplicado.transaccionIngresoId, aplicado && aplicado.transaccionEspejoId].filter(Boolean);
  if (!ids.length) return 0;
  const r = await TransaccionFinanciera.deleteMany({ _id: { $in: ids } });
  return r.deletedCount || 0;
}

module.exports = {
  TIPO_TRANSACCION_BALANCE,
  cuentaBalance,
  registrarParBalance,
  registrarEspejoBalance,
  eliminarParBalance,
};
