const mongoose = require("mongoose");
const { Schema } = mongoose;

const PagoParcialSchema = new Schema(
  {
    monto: { type: Number, required: true },
    fecha: { type: Date, default: Date.now },
    transaccionFinancieraId: {
      type: Schema.Types.ObjectId,
      ref: "TransaccionesFinancieras",
    },
    ejecutadoPor: { type: String, required: false },
    notas: { type: String, required: false },
    // Comprobante de pago generado para este pago (módulo Comprobante de pago).
    comprobantePagoId: {
      type: Schema.Types.ObjectId,
      ref: "ComprobantePago",
      required: false,
    },
    comprobantePagoNumero: { type: String, required: false },
  },
  { _id: true }
);

/**
 * Descuento o cuota de préstamo de este pago ya registrado en caja "en el acto"
 * (Ingreso + Egreso espejo en ANTICIPOS_NOMINAS_BALANCE). Al pagar la nómina
 * estos ya no se vuelven a registrar: solo sale el neto.
 */
const DescuentoAplicadoSchema = new Schema(
  {
    clave: { type: String, required: true }, // "C:<reglaId>", "D:<reglaId>", "G"
    tipo: { type: String, required: false }, // Descuento | Prestamo | Anticipo
    etiqueta: { type: String, required: false },
    monto: { type: Number, required: true },
    documento: { type: String, required: false }, // ANT-0087
    reglaDescuentoId: { type: Schema.Types.ObjectId, ref: "ReglaPagoNomina", required: false },
    transaccionIngresoId: { type: Schema.Types.ObjectId, ref: "TransaccionesFinancieras", required: false },
    transaccionEspejoId: { type: Schema.Types.ObjectId, ref: "TransaccionesFinancieras", required: false },
    fecha: { type: Date, default: Date.now },
    fechaContable: { type: Date, required: false },
    aplicadoPor: { type: String, required: false },
    // true = se registró al pagar la nómina (no antes).
    alPagar: { type: Boolean, default: false },
  },
  { _id: true }
);

const EventoPagoProgramadoSchema = new Schema(
  {
    reglaPagoId: {
      type: Schema.Types.ObjectId,
      ref: "ReglaPagoNomina",
      required: true,
    },
    tipoRegla: { type: String, default: "B" },
    numeroCuota: { type: Number, required: true },
    totalCuotas: { type: Number, required: true },
    fechaProgramada: { type: Date, required: true },
    fechaMin: { type: Date, required: false },
    fechaMax: { type: Date, required: false },
    monto: { type: Number, required: true, default: 0 },
    montoBruto: { type: Number, required: false },
    montoDescuento: { type: Number, default: 0 },
    reglaDescuentoId: {
      type: Schema.Types.ObjectId,
      ref: "ReglaPagoNomina",
      required: false,
    },
    montoPagado: { type: Number, default: 0 },
    centroCosto: { type: String, required: false },
    transaccionNomina: { type: String, required: false },
    codigoPrestamo: { type: String, required: false, trim: true },
    cedulaBeneficiario: { type: String, required: false },
    nombreBeneficiario: { type: String, required: false },
    modalidadMonto: { type: String, default: "Periodico" },
    estado: {
      type: String,
      enum: ["Pendiente", "Parcial", "Ejecutado", "Anulado"],
      default: "Pendiente",
    },
    pagosParciales: { type: [PagoParcialSchema], default: [] },
    transaccionFinancieraId: {
      type: Schema.Types.ObjectId,
      ref: "TransaccionesFinancieras",
      required: false,
    },
    ejecutadoPor: { type: String, required: false },
    fechaEjecucion: { type: Date, required: false },
    pagoFueraPlazoAutorizado: { type: Boolean, default: false },
    autorizadoFueraPlazoPor: { type: String, required: false },
    fechaAutorizacionFueraPlazo: { type: Date, required: false },
    pagoAdicionalAutorizado: { type: Boolean, default: false },
    autorizadoAdicionalPor: { type: String, required: false },
    fechaAutorizacionAdicional: { type: Date, required: false },
    notas: { type: String, required: false },
    facturaProveedorId: {
      type: Schema.Types.ObjectId,
      ref: "FacturaProveedor",
      required: false,
    },
    nFacturaProveedor: { type: String, required: false },
    nSolicitudFactura: { type: Number, required: false },
    omitirDescuentoPrestamo: { type: Boolean, default: false },
    omitirDescuentoPrestamoPor: { type: String, required: false },
    fechaOmitirDescuentoPrestamo: { type: Date, required: false },
    montoPrestamoOmitido: { type: Number, default: 0 },
    /** Cuotas de préstamo movidas a otro pago al omitir; se usan para revertir. */
    prestamosMovidosOmision: { type: [Schema.Types.Mixed], default: [] },
    montoDescuentoPrestamo: { type: Number, default: 0 },
    descuentosAplicados: { type: [DescuentoAplicadoSchema], default: undefined },
  },
  { timestamps: true }
);

EventoPagoProgramadoSchema.index(
  { reglaPagoId: 1, numeroCuota: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  "EventoPagoProgramado",
  EventoPagoProgramadoSchema
);
