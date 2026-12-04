/**
 * Fecha contable de las transacciones financieras de nómina.
 *
 * Prioridad al pagar un evento:
 *  1. la fecha contable elegida al pulsar "Pagar" (opciones.fechaContable),
 *  2. la fecha contable de la regla, solo si el usuario la cambió a mano
 *     (regla.fechaContableManual),
 *  3. la fecha por defecto del pago (la de siempre).
 *
 * Las fechas se guardan como día calendario de Ecuador a las 12:00 (17:00 UTC),
 * para que no cambien de día por la zona horaria.
 */
const OFFSET_ECUADOR_MS = 5 * 3600 * 1000;

/** Día calendario de Ecuador de un valor (Date, ISO o "yyyy-mm-dd"), a las 12:00 EC. */
function diaContable(valor) {
  if (!valor) return null;
  if (typeof valor === "string") {
    const m = valor.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 17, 0, 0));
  }
  const d = new Date(valor);
  if (isNaN(d.getTime())) return null;
  // "Solo día" en UTC (00:00:00.000Z): ese es el día; si no, se lleva a hora de Ecuador.
  const soloDia =
    d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  const ref = soloDia ? d : new Date(d.getTime() - OFFSET_ECUADOR_MS);
  return new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate(), 17, 0, 0));
}

/** Fecha contable a usar en las transacciones de un pago. */
function resolverFechaContable({ fechaElegida, regla, porDefecto } = {}) {
  return (
    diaContable(fechaElegida) ||
    (regla && regla.fechaContableManual ? diaContable(regla.fechaContable) : null) ||
    porDefecto ||
    new Date()
  );
}

module.exports = { diaContable, resolverFechaContable };
