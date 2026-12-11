function normalizarTexto(valor) {
  return (valor || "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const CUENTA_GASTOS = "1.7 GASTOS OPERACIONALES";
const CUENTA_INGRESOS = "1.3 INGRESOS";
const CUENTA_PRESTAMOS = "2.1 PRESTAMOS";

const SUBCUENTAS_NOMINA = {
  NOMINAS: "1.7.1 Nominas",
  DOMINICALES: "1.7.2 Nominas_Dominicales",
  COMPLEMENTARIOS: "1.7.3 Nominas_Complementarios",
  EXTRAS: "1.7.4 Nominas_Extras",
  ARRIENDOS: "1.7.2 Arriendos",
  SERVICIOS: "1.7.5 Servicios",
  SEGURIDAD_SOCIAL: "1.3.3 Nominas_Seguridad Social",
  DESCUENTOS: "1.3.4 Nominas_Descuentos",
  // Descuentos (p. ej. anticipos) aplicados al pagar un arriendo.
  ARRIENDOS_DESCUENTOS: "1.3.4 Arriendos_Descuentos",
  PRESTAMOS: "1.3.3 Pago o Abono Préstamo",
  PRESTAMOS_INTERNOS: "2.1.0 Internos",
  PRESTAMOS_EXTERNOS: "2.2.1 Externos",
  ANTICIPOS: "1.5.3 Anticipos nomina",
  // Egreso espejo (virtual) que balancea en caja menor cada descuento o cuota de
  // préstamo registrado en el acto. No es una deducción del sueldo.
  BALANCE: "ANTICIPOS_NOMINAS_BALANCE",
};

const CONCEPTOS_COMPLEMENTARIOS = [
  "comisiones por ventas",
  "decimo tercer sueldo",
  "decimo cuarto sueldo",
  "vacaciones",
];

const MAPA_CUENTA_POR_SUBCUENTA = {
  [SUBCUENTAS_NOMINA.NOMINAS]: {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.DOMINICALES]: {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.COMPLEMENTARIOS]: {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.EXTRAS]: {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.ARRIENDOS]: {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.SERVICIOS]: {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.SEGURIDAD_SOCIAL]: {
    cuenta: CUENTA_INGRESOS,
    tipoCuenta: "Ingresos",
  },
  [SUBCUENTAS_NOMINA.DESCUENTOS]: {
    cuenta: CUENTA_INGRESOS,
    tipoCuenta: "Ingresos",
  },
  [SUBCUENTAS_NOMINA.ARRIENDOS_DESCUENTOS]: {
    cuenta: CUENTA_INGRESOS,
    tipoCuenta: "Ingresos",
  },
  [SUBCUENTAS_NOMINA.PRESTAMOS]: {
    cuenta: CUENTA_INGRESOS,
    tipoCuenta: "Ingresos",
  },
  [SUBCUENTAS_NOMINA.PRESTAMOS_INTERNOS]: {
    cuenta: CUENTA_PRESTAMOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.PRESTAMOS_EXTERNOS]: {
    cuenta: CUENTA_PRESTAMOS,
    tipoCuenta: "Salidas",
  },
  [SUBCUENTAS_NOMINA.ANTICIPOS]: {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
  "1.7.4 Nominas - Descuentos": {
    cuenta: CUENTA_GASTOS,
    tipoCuenta: "Salidas",
  },
};

const SUBCUENTAS_CONSULTA_NOMINAS = [
  SUBCUENTAS_NOMINA.BALANCE,
  "1.5.2 Nominas",
  "1.5.3 Anticipos nomina",
  "1.5.4 Pagos extras",
  "1.5.5 Comisiones x Fletes",
  "1.5.6 Decimo cuarto",
  "1.5.7 Descuentos",
  "1.3.3 Pago o Abono Préstamo",
  "1.7.1 Nominas",
  "1.7.4 Nominas - Descuentos",
  SUBCUENTAS_NOMINA.DOMINICALES,
  SUBCUENTAS_NOMINA.COMPLEMENTARIOS,
  SUBCUENTAS_NOMINA.EXTRAS,
  SUBCUENTAS_NOMINA.ARRIENDOS,
  SUBCUENTAS_NOMINA.SERVICIOS,
  SUBCUENTAS_NOMINA.SEGURIDAD_SOCIAL,
  SUBCUENTAS_NOMINA.DESCUENTOS,
  SUBCUENTAS_NOMINA.ARRIENDOS_DESCUENTOS,
  SUBCUENTAS_NOMINA.PRESTAMOS_INTERNOS,
  SUBCUENTAS_NOMINA.PRESTAMOS_EXTERNOS,
];

function esArriendos(transaccionNomina) {
  return normalizarTexto(transaccionNomina) === "arriendos";
}

function esExterno(tipoBeneficiario) {
  return normalizarTexto(tipoBeneficiario) === "externo";
}

function esConceptoExtra(transaccionNomina) {
  const t = normalizarTexto(transaccionNomina);
  return t.includes("puntual") || t.includes("bono");
}

function esConceptoComplementario(transaccionNomina) {
  const t = normalizarTexto(transaccionNomina);
  return CONCEPTOS_COMPLEMENTARIOS.some(
    (concepto) => t === concepto || t.includes(concepto)
  );
}

const PREFIJO_SUBCUENTA_ANTICIPO = "1.7.8 Anticipos";

function esAnticipoNomina(transaccionNomina) {
  return normalizarTexto(transaccionNomina).includes("anticipo");
}

function capitalizarConceptoAnticipo(texto) {
  const s = (texto || "").toString().trim();
  if (!s) return "Salario";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function conceptoAnticipoDesdeEvento(transaccionEvento) {
  const crudo = (transaccionEvento || "").toString().trim();
  const t = normalizarTexto(crudo);
  if (
    !t ||
    t.includes("asignacion") ||
    t.includes("salario") ||
    (t.includes("nomina") &&
      !t.includes("dominical") &&
      !t.includes("descuento") &&
      !t.includes("anticipo"))
  ) {
    return "Salario";
  }
  const limpio = crudo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return capitalizarConceptoAnticipo(limpio);
}

function subCuentaAnticipoPorEvento(tipoBeneficiario, transaccionEvento) {
  if (esExterno(tipoBeneficiario)) {
    return `${PREFIJO_SUBCUENTA_ANTICIPO} a externos`;
  }
  const t = normalizarTexto(transaccionEvento);
  if (
    !t ||
    t.includes("anticipo") ||
    t.includes("prestamo") ||
    t.includes("préstamo")
  ) {
    return `${PREFIJO_SUBCUENTA_ANTICIPO} Salario`;
  }
  return `${PREFIJO_SUBCUENTA_ANTICIPO} ${conceptoAnticipoDesdeEvento(
    transaccionEvento
  )}`;
}

function esSubCuentaBalanceNomina(nombre) {
  return normalizarTexto(nombre) === normalizarTexto(SUBCUENTAS_NOMINA.BALANCE);
}

function esSubCuentaAnticipoNomina(nombre) {
  const n = normalizarTexto(nombre);
  return n.includes("anticipo") && !esSubCuentaBalanceNomina(nombre);
}

function subCuentaPrestamoNomina(tipoBeneficiario) {
  return esExterno(tipoBeneficiario)
    ? SUBCUENTAS_NOMINA.PRESTAMOS_EXTERNOS
    : SUBCUENTAS_NOMINA.PRESTAMOS_INTERNOS;
}

function subCuentaAbonoPrestamoNomina() {
  return SUBCUENTAS_NOMINA.PRESTAMOS;
}

function esSubCuentaPrestamoNomina(nombre) {
  const n = (nombre || "").toString().trim();
  return (
    n === SUBCUENTAS_NOMINA.PRESTAMOS ||
    n === SUBCUENTAS_NOMINA.PRESTAMOS_INTERNOS ||
    n === SUBCUENTAS_NOMINA.PRESTAMOS_EXTERNOS
  );
}

function subCuentaPagoNomina({
  tipoRegla,
  transaccionNomina,
  tipoBeneficiario,
  frecuencia,
  transaccionEventoAnticipo,
} = {}) {
  const t = normalizarTexto(transaccionNomina);
  const freq = normalizarTexto(frecuencia);

  if (esAnticipoNomina(transaccionNomina)) {
    if (tipoRegla === "D") {
      return subCuentaAnticipoPorEvento(
        tipoBeneficiario,
        transaccionEventoAnticipo || transaccionNomina
      );
    }
    return SUBCUENTAS_NOMINA.ANTICIPOS;
  }

  if (tipoRegla === "D" || t.includes("prestamo") || t.includes("préstamo")) {
    return subCuentaPrestamoNomina(tipoBeneficiario);
  }

  if (esArriendos(transaccionNomina)) {
    return SUBCUENTAS_NOMINA.ARRIENDOS;
  }

  if (esExterno(tipoBeneficiario)) {
    return SUBCUENTAS_NOMINA.SERVICIOS;
  }

  if (t.includes("anticipo")) {
    return "1.5.3 Anticipos nomina";
  }

  if (t.includes("dominical") || freq === "dominical") {
    return SUBCUENTAS_NOMINA.DOMINICALES;
  }

  if (tipoRegla === "B") {
    if (esConceptoExtra(transaccionNomina)) return SUBCUENTAS_NOMINA.EXTRAS;
    return SUBCUENTAS_NOMINA.COMPLEMENTARIOS;
  }

  if (esConceptoExtra(transaccionNomina)) return SUBCUENTAS_NOMINA.EXTRAS;
  if (esConceptoComplementario(transaccionNomina)) {
    return SUBCUENTAS_NOMINA.COMPLEMENTARIOS;
  }

  return SUBCUENTAS_NOMINA.NOMINAS;
}

/** Subcuenta "_Descuentos" según el pago al que se aplica el descuento (arriendo o nómina). */
function subCuentaDescuentosSegunPago(transaccionPago) {
  return normalizarTexto(transaccionPago).includes("arriendo")
    ? SUBCUENTAS_NOMINA.ARRIENDOS_DESCUENTOS
    : SUBCUENTAS_NOMINA.DESCUENTOS;
}

/**
 * @param transaccionNomina  transacción de la regla que descuenta (anticipo, préstamo, ...)
 * @param tipoBeneficiario   (no se usa; se mantiene por compatibilidad)
 * @param transaccionPago    transacción del pago donde se aplica (p. ej. "Arriendos")
 */
function subCuentaDescuentoNomina(transaccionNomina, tipoBeneficiario, transaccionPago) {
  const t = normalizarTexto(transaccionNomina);
  if (t.includes("seguridad social")) {
    return SUBCUENTAS_NOMINA.SEGURIDAD_SOCIAL;
  }
  if (t.includes("prestamo") || t.includes("préstamo")) {
    return subCuentaAbonoPrestamoNomina();
  }
  return subCuentaDescuentosSegunPago(transaccionPago);
}

module.exports = {
  CUENTA_GASTOS,
  CUENTA_INGRESOS,
  CUENTA_PRESTAMOS,
  SUBCUENTAS_NOMINA,
  MAPA_CUENTA_POR_SUBCUENTA,
  SUBCUENTAS_CONSULTA_NOMINAS,
  PREFIJO_SUBCUENTA_ANTICIPO,
  subCuentaPagoNomina,
  subCuentaDescuentoNomina,
  subCuentaDescuentosSegunPago,
  subCuentaPrestamoNomina,
  subCuentaAbonoPrestamoNomina,
  subCuentaAnticipoPorEvento,
  esSubCuentaPrestamoNomina,
  esSubCuentaAnticipoNomina,
  esSubCuentaBalanceNomina,
  esAnticipoNomina,
};
