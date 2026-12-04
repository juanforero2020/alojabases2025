import { Component, OnInit } from '@angular/core';
import { factura, venta, contadoresDocumentos } from '../ventas/venta';
import pdfMake from 'pdfmake/build/pdfmake';
import { parametrizacionsuc } from '../parametrizacion/parametrizacion';
import { ParametrizacionesService } from 'src/app/servicios/parametrizaciones.service';
import { FacturasService } from 'src/app/servicios/facturas.service';
import { ProformasService } from 'src/app/servicios/proformas.service';
import { NotasVentasService } from 'src/app/servicios/notas-ventas.service';
import Swal from 'sweetalert2';
import { user } from '../user/user';
import { AuthenService } from 'src/app/servicios/authen.service';
import { objDate } from '../transacciones/transacciones';
import { AuthService } from 'src/app/shared/services';
import { DatosConfiguracionService } from 'src/app/servicios/datosConfiguracion.service';
import { ApiVeronicaService } from 'src/app/servicios/api_veronica.service';
import { ServicioWebVeronicaService } from 'src/app/servicios/servicioWebVeronica.service';
import { CampoAdicionalModel, ComprobanteDetalle, ConsecutivoDto, FacturaModel, ImpuestoModel, PagosModel, ReceptorModel, ResponseVeronicaDto, ServicioWebVeronica, ServicioWebVeronicaLectura, VeronicaHttpErrorResponse } from '../api-veronica/api-veronica';
import { catchError, tap } from 'rxjs/operators';
import { UserService } from 'src/app/servicios/user.service';
import { ReciboCajaService } from 'src/app/servicios/reciboCaja.service';
import { ContadoresDocumentosService } from 'src/app/servicios/contadores-documentos.service';
import { TransaccionesFinancierasService } from 'src/app/servicios/transaccionesFinancieras.service';
import { CuentasPorCobrarService } from 'src/app/servicios/cuentasPorCobrar.service';
import { OperacionComercial, ReciboCaja } from '../reciboCaja/recibo-caja';
import { TransaccionesFinancieras } from '../transaccionesFinancieras/transaccionesFinancieras';
import { CuentaPorCobrar } from '../cuentasPorCobrar/cuentasPorCobrar';

@Component({
  selector: 'app-registros-ventas',
  templateUrl: './registros-ventas.component.html',
  styleUrls: ['./registros-ventas.component.scss']
})
export class RegistrosVentasComponent implements OnInit {
  facturas:factura[]=[]
  facturasGlobales:factura[]=[]
  facturasTraidas:factura[]=[]
  notasVenta:factura[]=[]
  notasVentaGlobales:factura[]=[]
  cotizaciones:factura[]=[]
  cotizacionesGlobales:factura[]=[]
  factura:factura
  productosVendidos:venta[]=[]
  productosVendidos2:venta[]=[]
  tDocumento:string
  parametrizaciones:parametrizacionsuc[]=[]
  logsVeronica:ServicioWebVeronica[]=[]
  parametrizacionSucu:parametrizacionsuc
  correo:string
  nowdesde: Date = new Date();
  nowhasta: Date = new Date();
  tituloBusqueda  = "Facturas Generadas"
  mostrarSeccionFacturas = true;
  mostrarSeccionNotasVenta = false;
  mostrarSeccionCotizacion = false;
  tipoBusqueda = "Factura"
  isPopupVisible = false;
  dataLog: ServicioWebVeronicaLectura
  msgDefault = "Factura NO Enviada"
  usuarios: user[] = []

  menu2: string[] = [
    "Facturas",
    "Notas de Venta",
    "Cotizaciones"
  ];

  obj:objDate
  subtotal1:number=0
  Sdescuento:number=0
  subtotal2:number=0
  sIva0:number=0
  sIva12:number=0
  iva:number=0
  mostrarLoading:boolean=true;
  usuarioLogueado:user
  numeroFactura:string=""
  imagenLogotipo= ''
  mensajeLoading = "Cargando"
  facturaVeronica : FacturaModel
  ivaPorcentaje=0;
  secuencialFactura = "";
  idsReprocesoVeronica: string[] = [];

  // Recibo de caja: match facturas/notas con recibos
  listadoRecibosCaja: ReciboCaja[] = [];
  contadores: contadoresDocumentos[] = [];
  recibosEncontrados: ReciboCaja[] = [];
  newRecibo = new ReciboCaja();
  generandoReciboParaFactura = false;

  constructor(public parametrizacionService:ParametrizacionesService,
    public authService: AuthService, 
    public notasventaService:NotasVentasService, 
    public facturasService:FacturasService,
    public authenService:AuthenService,
    public _configuracionService : DatosConfiguracionService,
    public _logApiVeronicaService : ServicioWebVeronicaService,
    public _apiVeronicaService : ApiVeronicaService,
    public _userService : UserService,
    public proformasService:ProformasService,
    private _reciboCajaService: ReciboCajaService,
    private contadoresService: ContadoresDocumentosService,
    private _transaccionFinancieraService: TransaccionesFinancierasService,
    private _cuentaPorCobrar: CuentasPorCobrarService) { 
    this.factura = new factura()
    this.obj = new objDate()
    this.facturaVeronica  = new FacturaModel();
  }

  ngOnInit() {
    this.cargarUsuarioLogueado()
    this.setearFechaMensual()
    this.traerParametrizaciones()
    this.traerDatosConfiguracion()
    this.traerIva()
    this.traerUsuarios()
    this.contadoresService.getContadores().subscribe(res => {
      this.contadores = res as contadoresDocumentos[];
    }, err => {});
  }

  traerUsuarios(){
    this._userService.getUsers().subscribe(res => {
      this.usuarios= res as user[];
    },err => {})
  }

  traerIva(){
    this.parametrizacionService.getParametrizacionPorNombre("iva").subscribe(res => {
      this.ivaPorcentaje = res["value"] as number;
    })
  }

   traerDatosConfiguracion() {
    this._configuracionService.getDatosConfiguracion().subscribe((res) => {
      this.imagenLogotipo = res[0].urlImage;
    });
  }

  traerParametrizaciones(){
    this.parametrizacionService.getParametrizacion().subscribe(res => {
      this.parametrizaciones = res as parametrizacionsuc[];
   })
  }

  traerFacturas(){
    this.facturasGlobales=[]
    this.mostrarLoading=true;
    this.facturasService.getFacturas().subscribe(res => {
      this.facturasGlobales = res as factura[];
      this.separarRegistrosFacturas()
   })
  }

  traerProformas(){
    this.cotizacionesGlobales=[]
    this.mostrarLoading = true;
    this.proformasService.getProformas().subscribe(res => {
      this.cotizacionesGlobales = res as factura[];
      this.separarRegistrosCotizaciones()
   })
  }

  traerNotasVenta(){
    this.notasVentaGlobales=[]
    this.mostrarLoading = true;
    this.notasventaService.getNotasVentas().subscribe(res => {
      this.notasVentaGlobales = res as factura[];
      this.separarRegistrosNotasVenta()
   })
  }

  //Transacciones realizadas en el mes----->
  traerFacturasMensuales(){
    this.facturasGlobales=[]
    this.mostrarLoading=true;
    this.facturasService.getFacturasMensuales(this.obj).subscribe(res => {
      this.facturasGlobales = res as factura[];
      this.separarRegistrosFacturas()
   })
  }

  traerProformasMensuales(){
    this.cotizacionesGlobales=[]
    this.mostrarLoading = true;
    this.proformasService.getProformasMensuales(this.obj).subscribe(res => {
      this.cotizacionesGlobales = res as factura[];
      this.separarRegistrosCotizaciones()
   })
  }

  traerNotasVentaMensuales(){
    this.notasVentaGlobales=[]
    this.mostrarLoading=true;
    this.notasventaService.getNotasVentasMensuales(this.obj).subscribe(res => {
      this.notasVentaGlobales = res as factura[];
      this.separarRegistrosNotasVenta()
   })
  }


  setearFechaMensual(){
    var fechaHoy = new Date();
    var fechaAnterior = new Date();
    fechaHoy.setDate(fechaHoy.getDate() + 1);
    fechaAnterior.setDate(fechaHoy.getDate() - 30);
    this.obj = new objDate();
    this.obj.fechaActual = fechaHoy;
    this.obj.fechaAnterior = fechaAnterior;
    this.nowdesde = fechaAnterior;
  }


  cargarUsuarioLogueado() {
    new Promise((res, err) => {
      if (localStorage.getItem("maily") != '')
        this.correo = localStorage.getItem("maily");

      this.authenService.getUserLogueado(this.correo)
        .subscribe(
          res => {
            this.usuarioLogueado = res as user;
            if(this.usuarioLogueado[0].status == "Inactivo")
              this.authService.logOut();

            this.traerFacturasMensuales()
          },
          err => {}
        )
    });
  }

  separarRegistrosFacturas(){
    if(this.usuarioLogueado[0].rol!="Administrador"){
      switch (this.usuarioLogueado[0].sucursal) {
        case "matriz":
          this.facturasGlobales.forEach(element=>{
            if(element.sucursal == "matriz"){
              this.facturas.push(element)
            }
          })
          break;
        case "sucursal1":
          this.facturasGlobales.forEach(element=>{
            if(element.sucursal == "sucursal1"){
              this.facturas.push(element)
            }
          })
          break;
        case "sucursal2":
          this.facturasGlobales.forEach(element=>{
            if(element.sucursal == "sucursal2"){
              this.facturas.push(element)
            }
          })
            break;
        default:
          break;
      }
    }else{
      this.facturas=this.facturasGlobales
    }
    this.mostrarLoading=false;
    this.obtenerLogsVeronica();    
  }

  obtenerLogsVeronica(){
    this._logApiVeronicaService.getLogsVeronica(this.obj).subscribe(res => {
      this.logsVeronica = res as ServicioWebVeronica[];
      this.actualizarEstadoFacturaVeronica();
      this.traerRecibosCajaYMarcarFacturas();
    }) 
  }
  

  actualizarEstadoFacturaVeronica(){
    this.facturas.forEach(factura => {
      // Buscar en logsVeronica el registro cuyo nroDocumento coincida con documento_n
      // Buscar todos los logs que coincidan con el nroDocumento de la factura
      const logs = this.logsVeronica.filter(logItem => logItem.nroDocumento === factura.documento_n.toString());
      let log: ServicioWebVeronica | undefined;

      if (logs.length > 1) {
        // Si hay más de uno, priorizar el de resultado "OK"
        log = logs.find(item => item.resultado === "OK") || logs[0];
      } else {
        log = logs[0];
      }
      if (log) {
        // El log es de tipo ServicioWebVeronica y log.objetoResponse es un string (JSON).
        // Necesitamos convertir ese string en un objeto de tipo VeronicaHttpErrorResponse.
        factura.logVeronica = log as any;

        try {
          // Parsear el string a un objeto normal
          const parsedResponse = JSON.parse(log.objetoResponse);

          // Crear una instancia del tipo esperado e inyectar los valores parseados
          const responseObj = new VeronicaHttpErrorResponse();
          Object.assign(responseObj, parsedResponse);

          factura.logVeronica.dataResponse = responseObj;
        } catch (e) {
          // Si hay un error al hacer el parseo, asignamos null o un objeto por defecto
          factura.logVeronica.dataResponse = new VeronicaHttpErrorResponse();
        }

        if (log.resultado === 'OK') {
          factura.estadoFacturaVeronica = 'ENVIADA';
        } else if (log.resultado === 'NOK') {
          factura.estadoFacturaVeronica = 'ERROR';
        } else {
          factura.estadoFacturaVeronica = 'ERROR';
        }
      } else {
        // No existe log para esta factura
        factura.estadoFacturaVeronica = 'ERROR';
      }
    });   
  }


  traerRegistrosPorRango() {
    this.facturas = [];
    this.notasVenta = [];
    this.cotizaciones = [];
    this.mostrarLoading = true;
    this.obj = new objDate();
    this.obj.fechaActual = this.nowhasta;
    this.obj.fechaAnterior = this.nowdesde;
    this.obj.fechaAnterior.setHours(0, 0, 0, 0);
    switch (this.tipoBusqueda) {
      case "Factura":
        this.facturasService.getFacturasPorRango(this.obj).subscribe(res => {
          this.facturasGlobales = res as factura[];
          this.separarRegistrosFacturas();
        })
        break;
      case "Nota de Venta":
        this.notasventaService.getNotasVentaPorRango(this.obj).subscribe(res => {
          this.notasVentaGlobales = res as factura[];
          this.separarRegistrosNotasVenta();
        })
        break;
      case "Cotizacion":
        this.proformasService.getProformasPorRango(this.obj).subscribe(res => {
          this.cotizacionesGlobales = res as factura[];
          this.separarRegistrosCotizaciones();
        })
        break;
    
      default:
        break;
    }
  }



  traerValoresGlobales(){
    switch (this.tipoBusqueda) {
      case "Factura":
        this.traerFacturas();
        break;
      case "Nota de Venta":
        this.traerNotasVenta();
        break;
      case "Cotizacion":
        this.traerProformas();
        break;
      default:
        break;
    }
  }



  separarRegistrosNotasVenta(){
    if(this.usuarioLogueado[0].rol!="Administrador"){
      switch (this.usuarioLogueado[0].sucursal) {
        case "matriz":
          this.notasVentaGlobales.forEach(element=>{
            if(element.sucursal == "matriz"){
              this.notasVenta.push(element)
            }
          })
          break;
        case "sucursal1":
          this.notasVentaGlobales.forEach(element=>{
            if(element.sucursal == "sucursal1"){
              this.notasVenta.push(element)
            }
          })
          break;
        case "sucursal2":
          this.notasVentaGlobales.forEach(element=>{
            if(element.sucursal == "sucursal2"){
              this.notasVenta.push(element)
            }
          })
            break;
        default:
          break;
      }
    }else{
      this.notasVenta=this.notasVentaGlobales
    }
    this.mostrarLoading = false;
    this.traerRecibosCajaYMarcarNotasVenta();
  }

  /**
   * Carga recibos de caja del rango actual y marca cada factura con tieneReciboCaja.
   */
  traerRecibosCajaYMarcarFacturas() {
    this._reciboCajaService.getReciboCajaPorRango(this.obj).subscribe(
      (res: any) => {
        this.listadoRecibosCaja = res as ReciboCaja[];
        this.actualizarEstadoReciboCajaEnLista(this.facturas, 'Factura');
      },
      err => {}
    );
  }

  /**
   * Carga recibos de caja del rango actual y marca cada nota de venta con tieneReciboCaja.
   */
  traerRecibosCajaYMarcarNotasVenta() {
    this._reciboCajaService.getReciboCajaPorRango(this.obj).subscribe(
      (res: any) => {
        this.listadoRecibosCaja = res as ReciboCaja[];
        this.actualizarEstadoReciboCajaEnLista(this.notasVenta, 'Nota de Venta');
      },
      err => {}
    );
  }

  /**
   * Marca cada ítem de la lista con tieneReciboCaja según match por docVenta y numDocumento.
   */
  actualizarEstadoReciboCajaEnLista(lista: factura[], docVenta: string) {
    if (!lista) return;
    const rCajaIds: string[] = [];
    lista.forEach(f => {
      const recibosDoc = this.listadoRecibosCaja.filter(
        rc => rc.docVenta === docVenta && String(rc.numDocumento) === String(f.documento_n)
      );
      // Solo cuenta un recibo en estado válido (Activo); los anulados no.
      const recibo = recibosDoc
        .filter(rc => this.esReciboCajaValido(rc))
        .sort((a, b) => (Number(b.idDocumento) || 0) - (Number(a.idDocumento) || 0))[0];
      const noValidos = recibosDoc.filter(rc => !this.esReciboCajaValido(rc));
      f['recibosCajaNoValidos'] = recibo ? '' : noValidos
        .map(rc => `RC${rc.idDocumento} (${rc.estadoRecibo || 'sin estado'})`)
        .join(', ');
      f['tieneReciboCaja'] = !!recibo;
      f['reciboCajaAsociado'] = recibo || null;
      f['tieneTransaccionFinanciera'] = undefined;
      f['estadoReciboCaja'] = recibo ? 'VERIFICANDO' : 'SIN_RECIBO';
      if (recibo) rCajaIds.push('RC' + recibo.idDocumento);
    });
    this.verificarTransaccionesRecibos(lista, rCajaIds);
  }

  /** Un recibo de caja solo es válido si está Activo (no Anulado ni otro estado). */
  esReciboCajaValido(rc: ReciboCaja): boolean {
    return String(rc?.estadoRecibo || '').trim().toLowerCase() === 'activo';
  }

  /** Tooltip del botón cuando no hay recibo válido. */
  tituloSinReciboValido(data: any): string {
    return data?.recibosCajaNoValidos
      ? `Recibo(s) no válido(s): ${data.recibosCajaNoValidos}. Generar un nuevo recibo y transacción financiera`
      : 'Sin recibo de caja: generar recibo y transacción financiera';
  }

  /**
   * Valida que cada recibo de caja tenga su transacción financiera
   * (rCajaId = "RC" + número de recibo). Estados:
   * COMPLETO, SIN_TRANSACCION (recibo sin transacción) o SIN_RECIBO.
   */
  verificarTransaccionesRecibos(lista: factura[], rCajaIds: string[]) {
    if (!rCajaIds.length) return;
    this._transaccionFinancieraService.obtenerTransaccionesPorRecibosCaja(rCajaIds).subscribe(
      (res: any) => {
        const conTransaccion = new Set(((res || []) as any[]).map(t => String(t.rCajaId)));
        lista.forEach(f => {
          const recibo = f['reciboCajaAsociado'];
          if (!recibo) return;
          const tiene = conTransaccion.has('RC' + recibo.idDocumento);
          f['tieneTransaccionFinanciera'] = tiene;
          f['estadoReciboCaja'] = tiene ? 'COMPLETO' : 'SIN_TRANSACCION';
        });
      },
      () => {
        // Si no se pudo verificar, no se ofrece crear nada para no duplicar.
        lista.forEach(f => {
          if (f['reciboCajaAsociado']) f['estadoReciboCaja'] = 'NO_VERIFICADO';
        });
      }
    );
  }

  /**
   * Handler del botón "Generar recibo" en la grilla. Obtiene ID y genera recibo + transacciones.
   */
  generarReciboCajaParaFactura = (e) => {
    const dataFactura = e.row.data as factura;
    const tDocumento = this.mostrarSeccionFacturas ? 'Factura' : 'Nota de Venta';
    if (this.generandoReciboParaFactura) return;
    if (dataFactura['estadoReciboCaja'] === 'SIN_TRANSACCION') {
      this.generarSoloTransaccionParaRecibo(dataFactura, tDocumento);
      return;
    }
    if (dataFactura['tieneReciboCaja']) return;
    Swal.fire({
      title: 'Generar recibo de caja',
      text: `¿Generar recibo de caja y transacciones para ${tDocumento} #${dataFactura.documento_n}?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí',
      cancelButtonText: 'No'
    }).then((result) => {
      if (result.value) {
        this.obtenerIdReciboParaFactura(dataFactura, tDocumento);
      }
    });
  };

  /**
   * Obtiene un ID libre para recibo y luego genera el recibo desde la factura/nota.
   */
  async obtenerIdReciboParaFactura(facturaSeleccionada: factura, tDocumento: string) {
    if (!this.contadores || !this.contadores.length) {
      Swal.fire('Error', 'No se pudo cargar contadores. Intente de nuevo.', 'error');
      return;
    }
    this.generandoReciboParaFactura = true;
    this.newRecibo = new ReciboCaja();
    this.newRecibo.idDocumento = this.contadores[0].reciboCaja_Ndocumento + 1;

    const getFreeReciboId = async (): Promise<number> => {
      while (true) {
        try {
          const res: any = await this._reciboCajaService.getReciboCajaPorIdConsecutivo(this.newRecibo).toPromise();
          this.recibosEncontrados = res as ReciboCaja[];
          if (!this.recibosEncontrados || this.recibosEncontrados.length === 0) {
            return this.newRecibo.idDocumento;
          }
          this.newRecibo.idDocumento = this.newRecibo.idDocumento + 1;
        } catch (error) {
          continue;
        }
      }
    };

    try {
      const idRecibo = await getFreeReciboId();
      this.generarReciboCajaDesdeRegistro(facturaSeleccionada, idRecibo, tDocumento);
    } catch (e) {
      Swal.fire('Error', 'No se pudo obtener un ID de recibo disponible.', 'error');
    } finally {
      this.generandoReciboParaFactura = false;
    }
  }

  /**
   * Genera el recibo de caja y las transacciones financieras a partir de una factura/nota (desde registro ventas).
   */
  generarReciboCajaDesdeRegistro(facturaItem: factura, idRecibo: number, tDocumento: string) {
    const formaPago = 'Cancelado';
    const recibo = new ReciboCaja();
    recibo.idDocumento = idRecibo;
    recibo.fecha = facturaItem.fecha;
    recibo.docVenta = tDocumento;
    recibo.cliente = facturaItem.cliente?.nombreContacto || facturaItem.cliente?.cliente_nombre || '';
    recibo.ruc = facturaItem.cliente?.ruc || '';
    recibo.sucursal = facturaItem.sucursal;
    recibo.numDocumento = String(facturaItem.documento_n);
    recibo.banco = '';
    recibo.valorFactura = facturaItem.total;
    recibo.valorRecargo = 0;
    recibo.observaciones = 'Generado desde Registro de Ventas';
    recibo.estadoRecibo = 'Activo';

    if (formaPago === 'Cancelado') {
      recibo.tipoPago = 'Contado';
      recibo.valorPagoEfectivo = facturaItem.total;
      recibo.valorSaldos = 0;
    } else {
      recibo.tipoPago = 'Pendiente de Pago';
      recibo.valorPagoEfectivo = 0;
      recibo.valorSaldos = facturaItem.total;
    }

    const listaOperaciones: OperacionComercial[] = [];
    listaOperaciones.push(this.generarOperacionPrincipalDesdeRegistro(facturaItem, tDocumento));
    /* if (formaPago === 'Pendiente de Pago') {
      listaOperaciones.push(this.generarOperacionSaldoDesdeRegistro(facturaItem));
    } */
    recibo.operacionesComercialesList = listaOperaciones;

    this._reciboCajaService.newReciboCaja(recibo).subscribe(
      async (res) => {
        this.generarCuentaPorCobrarDesdeRegistro(facturaItem, recibo.idDocumento, formaPago);
        this.actualizarContadorRecibo(recibo);
        facturaItem['tieneReciboCaja'] = true;
        facturaItem['reciboCajaAsociado'] = recibo;
        this.listadoRecibosCaja = [...this.listadoRecibosCaja, recibo];
        try {
          await this.generarTransaccionesFinancierasDesdeRegistro(recibo, facturaItem);
          facturaItem['tieneTransaccionFinanciera'] = true;
          facturaItem['estadoReciboCaja'] = 'COMPLETO';
          Swal.fire('Éxito', 'Recibo de caja y transacciones generados correctamente.', 'success');
        } catch (e) {
          facturaItem['tieneTransaccionFinanciera'] = false;
          facturaItem['estadoReciboCaja'] = 'SIN_TRANSACCION';
          Swal.fire('Atención', 'Se guardó el recibo de caja, pero no su transacción financiera. Use el botón de la fila para generarla.', 'warning');
        }
      },
      (err) => {
        Swal.fire('Error', 'No se pudo guardar el recibo de caja.', 'error');
      }
    );
  }

  generarOperacionPrincipalDesdeRegistro(facturaItem: factura, tDocumento: string): OperacionComercial {
    const operacionCC = new OperacionComercial();
    operacionCC.valor = facturaItem.total;
    operacionCC.tipoCuenta = 'Ingresos';
    operacionCC.nombreCuenta = '1.3 INGRESOS';
    operacionCC.idCuenta = '61bcef301a0afd3ac9084cce';
    if (tDocumento === 'Factura') {
      operacionCC.nombreSubcuenta = '1.3.0 Facturacion';
      operacionCC.idSubCuenta = '61bcef4e1a0afd3ac9084ccf';
    } else {
      operacionCC.nombreSubcuenta = '1.3.1 Nota_Venta';
      operacionCC.idSubCuenta = '61bcef301a0afd3ac9084cce';
    }
    return operacionCC;
  }

  generarOperacionSaldoDesdeRegistro(facturaItem: factura): OperacionComercial {
    const operacionCC = new OperacionComercial();
    operacionCC.valor = facturaItem.total;
    operacionCC.tipoCuenta = 'Reales y Transitorias';
    operacionCC.nombreCuenta = '2.0 SALDOS';
    operacionCC.idCuenta = '6195b036f75a418e9c2eba06';
    operacionCC.nombreSubcuenta = '2.0.0 Cuentas x Cobrar';
    operacionCC.idSubCuenta = '61c50005270abc667ec3f8f7';
    return operacionCC;
  }

  /** Recibo ya existe pero sin transacción financiera: crea solo la transacción. */
  generarSoloTransaccionParaRecibo(facturaItem: factura, tDocumento: string) {
    const recibo: ReciboCaja = facturaItem['reciboCajaAsociado'];
    if (!recibo) return;
    Swal.fire({
      title: 'Generar transacción financiera',
      text: `${tDocumento} #${facturaItem.documento_n} tiene el recibo de caja RC${recibo.idDocumento} pero no su transacción financiera. ¿Generarla?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí',
      cancelButtonText: 'No'
    }).then(async (result) => {
      if (!result.value) return;
      if (!recibo.operacionesComercialesList || !recibo.operacionesComercialesList.length) {
        recibo.operacionesComercialesList = [this.generarOperacionPrincipalDesdeRegistro(facturaItem, tDocumento)];
      }
      this.generandoReciboParaFactura = true;
      try {
        await this.generarTransaccionesFinancierasDesdeRegistro(recibo, facturaItem);
        facturaItem['tieneTransaccionFinanciera'] = true;
        facturaItem['estadoReciboCaja'] = 'COMPLETO';
        Swal.fire('Éxito', 'Transacción financiera generada correctamente.', 'success');
      } catch (e) {
        Swal.fire('Error', 'No se pudo guardar la transacción financiera.', 'error');
      } finally {
        this.generandoReciboParaFactura = false;
      }
    });
  }

  /** Crea las transacciones del recibo y espera a que todas se guarden. */
  generarTransaccionesFinancierasDesdeRegistro(recibo: ReciboCaja, facturaItem: factura): Promise<any[]> {
    const pendientes: Promise<any>[] = [];
    (recibo.operacionesComercialesList || []).forEach(element => {
      const transaccion = new TransaccionesFinancieras();
      transaccion.fecha = facturaItem.fecha;
      transaccion.sucursal = recibo.sucursal;
      transaccion.cliente = recibo.cliente;
      transaccion.isContabilizada = true;
      transaccion.rCajaId = 'RC' + recibo.idDocumento.toString();
      transaccion.tipoTransaccion = 'recibo-caja';
      transaccion.id_documento = recibo.idDocumento;
      transaccion.documentoVenta = recibo.docVenta;
      transaccion.cedula = facturaItem.cliente?.ruc || '';
      transaccion.numDocumento = recibo.numDocumento;
      transaccion.valor = element.valor;
      transaccion.tipoPago = '';
      transaccion.soporte = '';
      transaccion.dias = 0;
      transaccion.cuenta = element.nombreCuenta;
      transaccion.subCuenta = element.nombreSubcuenta;
      transaccion.notas = recibo.observaciones;
      transaccion.tipoCuenta = element.tipoCuenta;
      pendientes.push(this._transaccionFinancieraService.newTransaccionFinanciera(transaccion).toPromise());
    });
    return Promise.all(pendientes);
  }

  generarCuentaPorCobrarDesdeRegistro(facturaItem: factura, idRecibo: number, formaPago: string) {
    if (formaPago !== 'Pendiente de Pago') return;
    let cliente = facturaItem.cliente?.cliente_nombre || '';
    if (cliente && cliente.slice(-1) === ' ') cliente = cliente.substring(0, cliente.length - 1);
    const cuentaPorCobrar = new CuentaPorCobrar();
    cuentaPorCobrar.fecha = new Date();
    cuentaPorCobrar.sucursal = facturaItem.sucursal;
    cuentaPorCobrar.cliente = cliente;
    cuentaPorCobrar.rucCliente = facturaItem.cliente?.ruc || '';
    cuentaPorCobrar.rCajaId = 'RC' + idRecibo;
    cuentaPorCobrar.documentoVenta = String(facturaItem.documento_n);
    cuentaPorCobrar.numDocumento = '';
    cuentaPorCobrar.valor = facturaItem.total;
    cuentaPorCobrar.valorFactura = facturaItem.total;
    cuentaPorCobrar.tipo_doc = facturaItem.tipoDocumento || '';
    cuentaPorCobrar.fecha_deuda = facturaItem.fecha;
    cuentaPorCobrar.notas = 'Generado desde Registro de Ventas';
    this._cuentaPorCobrar.newCuentaPorCobrar(cuentaPorCobrar).subscribe(() => {}, () => {});
  }

  actualizarContadorRecibo(recibo: ReciboCaja) {
    if (this.contadores && this.contadores[0]) {
      this.contadores[0].reciboCaja_Ndocumento = recibo.idDocumento;
      this.contadoresService.updateContadoresIDRegistroCaja(this.contadores[0]).subscribe(() => {}, () => {});
    }
  }

  separarRegistrosCotizaciones(){
    if(this.usuarioLogueado[0].rol!="Administrador"){
      switch (this.usuarioLogueado[0].sucursal) {
        case "matriz":
          this.cotizacionesGlobales.forEach(element=>{
            if(element.sucursal == "matriz"){
              this.cotizaciones.push(element)
            }
          })
          break;
        case "sucursal1":
          this.cotizacionesGlobales.forEach(element=>{
            if(element.sucursal == "sucursal1"){
              this.cotizaciones.push(element)
            }
          })
          break;
        case "sucursal2":
          this.cotizacionesGlobales.forEach(element=>{
            if(element.sucursal == "sucursal2"){
              this.cotizaciones.push(element)
            }
          })
            break;
        default:
          break;
      }
    }
    else
      this.cotizaciones=this.cotizacionesGlobales
    
    this.mostrarLoading=false;
  }


  getViewLog = (e) => {  
    this.isPopupVisible = true;
    this.dataLog = e.row.data.logVeronica
  }

  claveReprocesoVeronica(factura: factura): string {
    return String(factura?._id || factura?.documento_n || "");
  }

  estaReprocesandoVeronica(factura: factura): boolean {
    const id = this.claveReprocesoVeronica(factura);
    return !!id && this.idsReprocesoVeronica.includes(id);
  }

  private marcarReprocesoVeronica(factura: factura, activo: boolean) {
    const id = this.claveReprocesoVeronica(factura);
    if (!id) return;
    if (activo) {
      if (!this.idsReprocesoVeronica.includes(id)) {
        this.idsReprocesoVeronica = [...this.idsReprocesoVeronica, id];
      }
    } else {
      this.idsReprocesoVeronica = this.idsReprocesoVeronica.filter((x) => x !== id);
    }
  }

  reprocesarFacturaVeronica = (e) => {
    const dataFactura = e.row.data as factura;
    if (this.estaReprocesandoVeronica(dataFactura)) {
      return;
    }
    this.marcarReprocesoVeronica(dataFactura, true);

    Swal.fire({
      title: 'Alerta',
      text: 'Esta seguro de volver a procesar la factura?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'SI',
      cancelButtonText : 'NO'
    }).then((result) => {
      if (result.value) {
        this.validarReprocesamiento(dataFactura)
        
      } else {
        this.marcarReprocesoVeronica(dataFactura, false);
        if (result.dismiss === Swal.DismissReason.cancel) {
          Swal.fire(
            'Cancelado!',
            'Se ha cancelado su proceso.',
            'error'
          )
        }
      }
    })
    
  }

  reprocesarFacturaDirecta = (e) => {  
    Swal.fire({
      title: 'Alerta',
      text: 'Estimado usuario recuerde que este proceso deja marcada la factura como enviada, desea continuar?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'SI',
      cancelButtonText : 'NO'
    }).then((result) => {
      if (result.value) {
        Swal.fire({
          title: 'Ingrese código autorización',
          allowOutsideClick: false,
          showCancelButton: false,
          allowEscapeKey : false,
          input: 'text',
          inputAttributes: {
            autocapitalize: 'off',
            autocomplete: 'off', // <-- importante para que no autocompleten
            autocorrect: 'off',
            spellcheck: 'false'
          },
          confirmButtonText: 'Ingresar',
        }).then((result) => {
          var usuarioLogueado = sessionStorage.getItem("user");
          var dataUsuarioLogueado = this.usuarios.find(el => el.username == usuarioLogueado);
          var usuarioClave = this.usuarios.find(el => el.codigo == result.value);
          if(dataUsuarioLogueado.codigo == result.value){
            var dataFactura = e.row.data as factura;
            this.cambiarEstadoLogValidacion(dataFactura)
          }else{
            Swal.fire({
              title: 'Error',
              text: 'El código ingresado no corresponde a ningun usuario',
              icon: 'error',
              confirmButtonText: 'Ok'
            })
          }
        })
      } else if (result.dismiss === Swal.DismissReason.cancel) {
        Swal.fire(
          'Cancelado!',
          'Se ha cancelado su proceso.',
          'error'
        )
      }
    })

    
  }

  validandoFacturasVeronica = false;

  private fechaVeronica(fecha: Date): string {
    const d = new Date(fecha);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
  }

  private claveComprobanteVeronica(identificacion: any, secuencial: any): string {
    const ident = String(identificacion || '').trim();
    const sec = String(secuencial || '').trim().replace(/^0+/, '');
    return ident && sec ? `${ident}|${sec}` : '';
  }

  /** Todas las páginas de facturas emitidas en Veronica para un RUC y rango. */
  private async consultarTodasFacturasVeronica(ruc: string, desde: string, hasta: string): Promise<any[]> {
    const todas: any[] = [];
    for (let page = 0; page < 100; page++) {
      const resp = await this._apiVeronicaService
        .consultarFacturasEmitidas(ruc, desde, hasta, page, 200)
        .toPromise();
      const result = (resp && resp.result) || {};
      const contenido = result.content || [];
      todas.push(...contenido);
      if (result.last !== false || !contenido.length) break;
    }
    return todas;
  }

  /**
   * Cruza las facturas en ERROR con las emitidas en Veronica (mismo rango de
   * fechas), por identificación del receptor y secuencial enviados en el log:
   * AUTORIZADO -> log en OK (ENVIADA); CREADO -> botón en azul.
   */
  async validarFacturasVeronica() {
    // Solo la empresa de matriz.
    const esMatriz = (sucursal: any) => String(sucursal || '').trim().toLowerCase() === 'matriz';
    const enError = (this.facturas || []).filter(
      f => f.estadoFacturaVeronica === 'ERROR' && esMatriz(f.sucursal)
    );
    if (!enError.length) {
      Swal.fire('Sin pendientes', 'No hay facturas de matriz en estado ERROR en la consulta actual.', 'info');
      return;
    }
    const rucs = Array.from(new Set((this.parametrizaciones || [])
      .filter((p: any) => esMatriz(p.sucursal))
      .map((p: any) => String(p.ruc || '').trim())
      .filter(Boolean)));
    if (!rucs.length) {
      Swal.fire('Validación', 'No hay RUC configurado en la parametrización de matriz.', 'warning');
      return;
    }
    const desde = this.fechaVeronica(this.nowdesde);
    const hasta = this.fechaVeronica(this.nowhasta);

    this.validandoFacturasVeronica = true;
    this.mensajeLoading = 'Validando facturas con Veronica';
    this.mostrarLoading = true;
    try {
      // identificación|secuencial -> estatus (AUTORIZADO tiene prioridad)
      const estados = new Map<string, string>();
      for (const ruc of rucs) {
        const emitidas = await this.consultarTodasFacturasVeronica(ruc, desde, hasta);
        for (const c of emitidas) {
          const clave = this.claveComprobanteVeronica(c.identificacionReceptor, c.secuencial);
          if (!clave) continue;
          const estatus = String(c.estatus || '').toUpperCase();
          if (estados.get(clave) !== 'AUTORIZADO') estados.set(clave, estatus);
        }
      }

      let autorizadas = 0;
      let creadas = 0;
      for (const f of enError) {
        f.estadoVeronicaSri = undefined;
        const logs = (this.logsVeronica || []).filter(l => l.nroDocumento === String(f.documento_n));
        for (const log of logs) {
          let enviado: any = null;
          try { enviado = JSON.parse(log.objetoRequest || '{}'); } catch (e) { enviado = null; }
          const clave = this.claveComprobanteVeronica(
            (enviado && enviado.receptor && enviado.receptor.identificacion) || (f.cliente && f.cliente.ruc),
            enviado && enviado.secuencial
          );
          const estatus = clave ? estados.get(clave) : undefined;
          if (estatus === 'AUTORIZADO') {
            await this._logApiVeronicaService.updateEstadoLog(log, 'OK').toPromise();
            autorizadas++;
            break;
          }
          if (estatus === 'CREADO' && f.estadoVeronicaSri !== 'CREADO') {
            f.estadoVeronicaSri = 'CREADO';
            creadas++;
          }
        }
      }

      this.mostrarLoading = false;
      Swal.fire(
        'Validación con Veronica',
        `Facturas en ERROR revisadas: ${enError.length}.<br>` +
        `Autorizadas (pasan a ENVIADA): <strong>${autorizadas}</strong>.<br>` +
        `En estado CREADO (botón azul): <strong>${creadas}</strong>.`,
        'success'
      );
      if (autorizadas) this.obtenerLogsVeronica();
    } catch (err) {
      this.mostrarLoading = false;
      Swal.fire('Error', 'No se pudo consultar Veronica. Intente nuevamente.', 'error');
    } finally {
      this.validandoFacturasVeronica = false;
    }
  }

  cambiarEstadoLogValidacion(dataFactura: factura){
    var dataLog = this.logsVeronica.find(log => log.nroDocumento === dataFactura.documento_n.toString());
    this._logApiVeronicaService.updateEstadoLog(dataLog, "OK").subscribe(res => {
      Swal.fire(
        'Correcto!',
        'Se ha realizado su actualización con éxito.',
        'success'
      )
      this.obtenerLogsVeronica();
    }) 
  }

  validarReprocesamiento(dataFactura: factura){
    this._logApiVeronicaService.getLogsVeronicaPorFactura(this.obj, dataFactura?.documento_n).subscribe(res => {
      this.logsVeronica = res as ServicioWebVeronica[];
      const logOk = this.logsVeronica.some(log => log.resultado === "OK");
      if (logOk) {
        this.marcarReprocesoVeronica(dataFactura, false);
        Swal.fire(
          'Aviso',
          'La factura ya ha sido actualizada.',
          'info'
        );
        this.obtenerLogsVeronica();
      } else {
        this.continuarProcesoFactura(dataFactura);
      }
      //this.continuarProcesoFactura(dataFactura)
    }, () => {
      this.marcarReprocesoVeronica(dataFactura, false);
      Swal.fire({
        title: 'Error',
        text: 'No se pudo validar el estado de la factura',
        icon: 'error'
      });
    }) 
  }

  continuarProcesoFactura(dataFactura: factura){
    this.facturaVeronica = new FacturaModel();
    this.facturaVeronica.pagos = [];
    this.facturaVeronica.detalles = [];

    this.parametrizaciones.forEach(element=>{
      if(element.sucursal == dataFactura.sucursal)
        this.parametrizacionSucu= element
    })
    this.mensajeLoading = "Enviando Factura SRI"
    this.mostrarLoading = true;

    this._apiVeronicaService.obtenerSecuencia(dataFactura.rucFactura).subscribe(res => {
        var consecutivoVeronica = res as ConsecutivoDto;
        this.secuencialFactura = consecutivoVeronica.result[0].establecimiento.puntosEmision[0].secuencialFactura;

        
        //--------------INICIO LLENADO DE OBJETO SRI VERONICA--------------------
        // Asegura que dataFactura.fecha sea un Date válido y lo formatea a "dd/MM/yyyy"
        this.facturaVeronica.fechaEmision = dataFactura?.fecha
          ? (typeof dataFactura.fecha === 'string'
              ? new Date(dataFactura.fecha)
              : dataFactura.fecha
            ).toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' })
          : '';

        this.facturaVeronica.ruc = this.parametrizacionSucu.ruc
        this.facturaVeronica.secuencial = this.secuencialFactura
        //this.facturaVeronica.estab = this.factura.sucursal == "matriz" ? "002":"001"
        this.facturaVeronica.estab = this.parametrizacionSucu.nroEstablecimiento

        //******DATOS DEL RECEPTOR********** */
        this.facturaVeronica.receptor = new ReceptorModel()
        this.facturaVeronica.receptor.tipoIdentificacion = dataFactura.cliente.ruc.length == 13 ? "04" : "05"
        this.facturaVeronica.receptor.razonSocial = dataFactura.cliente.cliente_nombre
        this.facturaVeronica.receptor.identificacion = dataFactura.cliente.ruc
        this.facturaVeronica.receptor.direccion = dataFactura.cliente.direccion

        //*********DETALLE FACTURA********** */
        dataFactura.productosVendidos.forEach(element => {
          var detalle = new ComprobanteDetalle()
            detalle.codigoPrincipal = "000000"
            detalle.codigoAuxiliar = "000000"
            detalle.descripcion = element.producto.PRODUCTO
            detalle.cantidad = element.cantidad
            detalle.precioUnitario = element.precio_venta/((element.producto.ivaExcepcion || this.ivaPorcentaje)/100+1)
            detalle.descuento = 0
          var impuesto = new ImpuestoModel();
            if(element.producto.ivaExcepcion) impuesto.codigoPorcentaje = '5'
            impuesto.tarifa = element.producto.ivaExcepcion || this.ivaPorcentaje
            impuesto.baseImponible = Number(element.subtP1.toFixed(2))
            impuesto.valor = impuesto.baseImponible * ((element.producto.ivaExcepcion || this.ivaPorcentaje)/100)
            detalle.impuesto.push(impuesto)
          this.facturaVeronica.detalles.push(detalle);
        });
        

        //*************FORMA DE PAGO*********** */
        var pago = new PagosModel();
        pago.total = Number(dataFactura.total.toFixed(2))
        this.facturaVeronica.pagos.push(pago);


        //************CAMPOS ADICIONALES*********** */
        var campoAdicional = new CampoAdicionalModel();
        campoAdicional.nombre = "email"
        campoAdicional.value = dataFactura.cliente?.correo //cambiar*********
        this.facturaVeronica.campoAdicional.push(campoAdicional)
        var campoAdicional2 = new CampoAdicionalModel();
        campoAdicional2.nombre = "Documento Interno"
        campoAdicional2.value = dataFactura.documento_n.toString() //cambiar*********
        this.facturaVeronica.campoAdicional.push(campoAdicional2)
        if (dataFactura.cliente?.celular != undefined) {
          var campoAdicional3 = new CampoAdicionalModel();
          campoAdicional3.nombre = "Teléfono Cliente";
          campoAdicional3.value = dataFactura?.cliente?.celular?.toString(); //cambiar*********
          this.facturaVeronica.campoAdicional.push(campoAdicional3);
        }
        if (dataFactura?.observaciones != undefined ) {
          if (dataFactura?.observaciones != " " ) {
            this.facturaVeronica.campoAdicional.push(campoAdicional3)
            var campoAdicional4 = new CampoAdicionalModel();
            campoAdicional4.nombre = "Nota" 
            campoAdicional4.value = dataFactura?.observaciones //cambiar*********
            this.facturaVeronica.campoAdicional.push(campoAdicional4)
          }
        }
        //****************LOG SERVICIO WEB VERONICA**********/
        var logApiVeronica = new ServicioWebVeronica()
        logApiVeronica.objetoRequest = JSON.stringify(this.facturaVeronica)
        logApiVeronica.nroDocumento = dataFactura.documento_n.toString()
        logApiVeronica.fecha = dataFactura.fecha
        logApiVeronica.sucursal = dataFactura.sucursal

        console.log(this.facturaVeronica)
        console.log(logApiVeronica)
        this.mostrarLoading = false;
        //this.marcarReprocesoVeronica(dataFactura, false);
                   
        //TO-DO, DESCOMENTAR LUEGO DE PRUEBAS
        /* this._apiVeronicaService.newFactura(this.facturaVeronica).subscribe(
          res => {  var resultado = res as ResponseVeronicaDto;
                    logApiVeronica.objetoResponse = JSON.stringify(res)
                    logApiVeronica.claveAcceso = resultado.result.claveAccesoConsultada
                    logApiVeronica.resultado = "OK"
                    this._logApiVeronicaService.newLog(logApiVeronica).subscribe(
                      res =>{   this.mostrarLoading = false;
                                this.marcarReprocesoVeronica(dataFactura, false);
                                Swal.fire({
                                  title: 'Correcto',
                                  text: 'Factura registrada con éxito',
                                  icon: 'success'
                                })
                                this.traerFacturasMensuales();
                            },
                      err => { this.marcarReprocesoVeronica(dataFactura, false); });
                },
          err => {  
                  
                    logApiVeronica.objetoResponse = JSON.stringify(err);
                    logApiVeronica.claveAcceso = "";
                    logApiVeronica.resultado = "NOK"
                    this._logApiVeronicaService.newLog(logApiVeronica).subscribe(
                      res =>{   this.mostrarLoading = false;
                                this.marcarReprocesoVeronica(dataFactura, false);
                                Swal.fire({
                                  title: 'Error',
                                  text: 'Error al establecer coneccion con el SRI',
                                  icon: 'error',
                                  confirmButtonText: 'Ok'
                                })
                            },
                      err => { this.marcarReprocesoVeronica(dataFactura, false); });              
                  }); */

      },
      err => {
        this.marcarReprocesoVeronica(dataFactura, false);
        Swal.fire({
          title: 'Error',
          text: 'No se ha podido establecer conexión con el SRI',
          icon: 'error'
        })
      })
  
  }

 

  getCourseFile = (e) => {  
    this.cargarFactura(e.row.data)  
  }
  getCourseFile2 = (e) => {  
    this.cargarNotaVenta(e.row.data)  
  }
  getCourseFile3 = (e) => {  
    this.cargarCotización(e.row.data)  
  }

  mostrarNotas = (e) => {  
    this.popupNotas(e.row.data)  
  }

  mostrarNotasCtiza= (e) => {  
    this.popupNotasCoti(e.row.data)  
  }

  mostrarNotasVenta= (e) => {  
    this.popupNotasVenta(e.row.data)  
  }

  popupNotasVenta(e){
    Swal.fire({
      title: "Notas",
      icon: 'warning',
      input: 'textarea',
      inputValue: e.nota,
      showCancelButton: true,
      confirmButtonText: 'Enviar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.value) {
        e.nota=result.value
        this.notasventaService.actualizarNota(e,result.value).subscribe( res => {
          Swal.fire({
            title: 'Correcto',
            text: 'Su proceso se realizó con éxito',
            icon: 'success',
            confirmButtonText: 'Ok'
          }).then((result) => {
            window.location.reload()
          })}, err => {alert("error")})
      } else if (result.dismiss === Swal.DismissReason.cancel) {
        Swal.fire(
          'Cancelado!',
          'Se ha cancelado su proceso.',
          'error'
        )
      }
    })
  }

  popupNotasCoti(e){
    Swal.fire({
      title: "Notas",
      icon: 'warning',
      input: 'textarea',
      inputValue: e.nota,
      showCancelButton: true,
      confirmButtonText: 'Enviar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.value) {
        e.nota=result.value
        this.proformasService.actualizarNota(e,result.value).subscribe( res => {
          Swal.fire({
            title: 'Correcto',
            text: 'Su proceso se realizó con éxito',
            icon: 'success',
            confirmButtonText: 'Ok'
          }).then((result) => {
            window.location.reload()
          })}, err => {alert("error")})
      } else if (result.dismiss === Swal.DismissReason.cancel) {
        Swal.fire(
          'Cancelado!',
          'Se ha cancelado su proceso.',
          'error'
        )
      }
    })
  }

  popupNotas(e){
    Swal.fire({
      title: "Notas",
      icon: 'warning',
      input: 'textarea',
      inputValue: e.nota,
      showCancelButton: true,
      confirmButtonText: 'Enviar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.value) {
        e.nota=result.value
        this.facturasService.actualizarNota(e,result.value).subscribe( res => {
          Swal.fire({
            title: 'Correcto',
            text: 'Su proceso se realizó con éxito',
            icon: 'success',
            confirmButtonText: 'Ok'
          }).then((result) => {
            window.location.reload()
          })}, err => {alert("error")})
      } else if (result.dismiss === Swal.DismissReason.cancel) {
        Swal.fire(
          'Cancelado!',
          'Se ha cancelado su proceso.',
          'error'
        )
      }
    })
  }

  cargarFactura(e){
    this.mostrarMensaje();
    this.limpiarArregloPFact()
    this.facturas.forEach(element=>{
      if(e.documento_n == element.documento_n){
        this.factura= element
        this.productosVendidos2=this.factura.productosVendidos
      }
    })
    
    this.productosVendidos.forEach(element=>{
      if(element.factura_id== e.documento_n && element.tipoDocumentoVenta=="Factura"){
        this.productosVendidos2.push(element)
      }
    })
    this.parametrizaciones.forEach(element=>{
      if(element.sucursal == this.factura.sucursal)
        this.parametrizacionSucu= element

    })
    this.tDocumento="Factura"
    
    try {
      this.crearPDF(e)
    } catch(e) {
      Swal.fire({
        title: 'Error',
        text: 'Estimado usuario hay un error al generar su documento, por favor contactese con el área de sistemas',
        icon: 'error',
      })
    }
  }

  //cargar Nota de Venta
  cargarNotaVenta(e){
    this.mostrarMensaje();
    this.limpiarArregloPFact()
    this.notasVenta.forEach(element=>{
      if(e.documento_n == element.documento_n){
       this.factura= element
       this.productosVendidos2=element.productosVendidos
      }
    })
    
    this.parametrizaciones.forEach(element=>{
      if(element.sucursal == this.factura.sucursal){
        this.parametrizacionSucu= element
      }
    })
    this.tDocumento="NOTA DE VENTA 001"
    try {
      this.crearPDF(e)
    } catch(e) {
      Swal.fire({
        title: 'Error',
        text: 'Estimado usuario hay un error al generar su documento, por favor contactese con el área de sistemas',
        icon: 'error',
      })
    }
  }


  //cargar Cotizacion
  cargarCotización(e){
    this.mostrarMensaje();
    this.limpiarArregloPFact()
    this.cotizaciones.forEach(element=>{
      if(e.documento_n == element.documento_n){
       this.factura= element
       this.productosVendidos2=element.productosVendidos
      }
    })

    this.parametrizaciones.forEach(element=>{
      if(element.sucursal == this.factura.sucursal){
        this.parametrizacionSucu= element
      }
    })
    this.tDocumento="PROFORMA 000 001"
    try {
      this.crearPDF(e)
    } catch(e) {
      Swal.fire({
        title: 'Error',
        text: 'Estimado usuario hay un error al generar su documento, por favor contactese con el área de sistemas',
        icon: 'error',
      })
    }
  }
  


  opcionMenu(e){
    this.setearFechaMensual();
    switch (e.value) {
      case "Facturas":
        this.tituloBusqueda = "Facturas Generadas"
        this.tipoBusqueda = "Factura"
        this.mostrarSeccionFacturas = true;
        this.mostrarSeccionNotasVenta = false;
        this.mostrarSeccionCotizacion = false;
        this.traerFacturasMensuales();
       break;
  
      case "Notas de Venta":
        this.tituloBusqueda = "Notas de Venta Generadas"
        this.tipoBusqueda = "Nota de Venta"
        this.traerNotasVentaMensuales();
        this.mostrarSeccionFacturas = false;
        this.mostrarSeccionNotasVenta = true;
        this.mostrarSeccionCotizacion = false;
        break;

      case "Cotizaciones":
        this.tituloBusqueda = "Cotizaciones Generadas"
        this.tipoBusqueda = "Cotizacion"
        this.traerProformasMensuales();
        this.mostrarSeccionFacturas = false;
        this.mostrarSeccionNotasVenta = false;
        this.mostrarSeccionCotizacion = true;
        break;
      default:    
    }     
  }


  mostrarMensaje(){
    let timerInterval
      Swal.fire({
        title: 'Descargando Documento...',
        html: 'Procesando',
        timerProgressBar: true,
        onBeforeOpen: () => {
          Swal.showLoading()
          timerInterval = setInterval(() => {
            const content = Swal.getContent()
            if (content) {
              const b = content.querySelector('b')
            }
          }, 100)
        },
        onClose: () => {
          clearInterval(timerInterval)
        }
      }).then((result) => {

      })
  }



  crearPDF(e){
    this.factura.username = this.factura.nombreUsuario == undefined ? this.factura.username : this.factura.nombreUsuario
    this.factura.nombreVendedor = this.factura.nombreVendedor == undefined ? " " : this.factura.nombreVendedor
    if(this.tDocumento == "Factura"){
      const documentDefinition = this.getDocumentDefinition();
      var generacion = new Promise<any>((resolve, reject) => {
        pdfMake.createPdf(documentDefinition).download('Factura '+e.documento_n, function(response) {
          Swal.close(),
          Swal.fire({
            title: 'Descarga completa',
            text: 'Se descargó su documento con éxito',
            icon: 'success',
          })
        });
      })

    }else if(this.tDocumento == "NOTA DE VENTA 001"){
      const documentDefinition = this.getDocumentDefinitionNotaVenta();
      pdfMake.createPdf(documentDefinition).download('Nota de Venta '+e.documento_n, function(response) { 
        Swal.close(),
        Swal.fire({
          title: 'Descarga completa',
          text: 'Se descargó su documento con éxito',
          icon: 'success',
        })
      });

    }else if(this.tDocumento == "PROFORMA 000 001"){
      const documentDefinition = this.getDocumentDefinitionCotizacion();
      pdfMake.createPdf(documentDefinition).download('Proforma '+e.documento_n, function(response) { 
        Swal.close(),
        Swal.fire({
          title: 'Descarga completa',
          text: 'Se descargó su documento con éxito',
          icon: 'success',
        })
      });
    }
  }


  limpiarArregloPFact(){
    var cont=0
    this.productosVendidos2.forEach(element=>{
      cont++
    })
    if(cont>=0){
      this.productosVendidos2.forEach(element=>{
        this.productosVendidos2.splice(0)
      })
    }
  }

  onExporting (e) {
    e.component.beginUpdate();
    e.component.columnOption("fecha2", "visible", true);
    e.component.columnOption("cliente.ruc", "visible", true);
    e.component.columnOption("tipo_venta", "visible", true);
    e.component.columnOption("cotizacion", "visible", true);
    e.component.columnOption("username", "visible", true);
    e.component.columnOption("coste_transportea", "visible", true);
    e.component.columnOption("maestro", "visible", true);
    e.component.columnOption("observaciones", "visible", true); 
    e.component.columnOption("nota", "visible", true); 
  };
  onExported (e) {
    e.component.columnOption("fecha2", "visible", false);
    e.component.columnOption("cliente.ruc", "visible", false);
    e.component.columnOption("tipo_venta", "visible", false);
    e.component.columnOption("cotizacion", "visible", false);
    e.component.columnOption("username", "visible", false);
    e.component.columnOption("coste_transportea", "visible", false);
    e.component.columnOption("maestro", "visible", false);
    e.component.columnOption("observaciones", "visible", false);
    e.component.columnOption("nota", "visible", false);
    e.component.endUpdate();
  }

  /** Porcentaje de IVA parametrizado en el sistema (antes estaba fijo en 12%). */
  get porcentajeIvaVigente(): number {
    const p = Number(this.ivaPorcentaje);
    return p > 0 ? p : 12;
  }

  /** Tasa de IVA de un producto: su excepción (p. ej. 5% Bondex) o la parametrizada. */
  tasaIvaProducto(ed: any): number {
    const excepcion = Number(ed?.producto?.ivaExcepcion);
    return excepcion > 0 ? excepcion : this.porcentajeIvaVigente;
  }

  /** Valor sin IVA de un monto de ese producto (los precios guardados incluyen IVA). */
  valorSinIvaProducto(ed: any, valorConIva: any): number {
    return (Number(valorConIva) || 0) / (1 + this.tasaIvaProducto(ed) / 100);
  }

  calcularValoresFactura(){
   const transporte = Number(this.factura.coste_transporte) || 0;
   // Base sin IVA sumando cada producto con su propia tasa (15%, 5%, ...).
   const base = (this.productosVendidos2 || []).reduce(
     (suma, ed) => suma + this.valorSinIvaProducto(ed, ed.total), 0);
   this.Sdescuento=this.factura.subtotalF1-this.factura.subtotalF2
   this.subtotal2 = base + transporte
   this.subtotal1 = this.subtotal2 + (Number(this.Sdescuento) || 0)
   this.sIva0= transporte;
   this.sIva12= base
   // IVA = total - subtotal: así el documento siempre cuadra con el total cobrado.
   this.iva= Math.max(0, (Number(this.factura.total) || 0) - this.subtotal2)
  }

  setearNFactura(){
    let nf=this.factura.documento_n
    let num=('' + nf).length
    switch (num) {
      case 1:
          this.numeroFactura="00000"+nf
          break;
      case 2:
          this.numeroFactura="0000"+nf
          break;
      case 3:
          this.numeroFactura="000"+nf
          break; 
      case 4:
          this.numeroFactura="00"+nf
          break; 
      case 5:
          this.numeroFactura="0"+nf
          break;
      case 6:
          break;    
      default:
    }
   }



   getDocumentDefinitionCotizacion() {
    this.setearNFactura()
    this.calcularValoresFactura()
    sessionStorage.setItem('resume', JSON.stringify("jj"));
    return {
      pageSize: 'A4',
      content: [
        {
          columns: [{
          image:this.imagenLogotipo,
          width: 100,
          margin: [0, 20, 0, 10],
          },
          {
            width:410,
            margin: [0, 20, 0, 10],
            text: "Fecha:   "+this.factura.fecha2,
            alignment:"right"
          },
          ]
          
          //alignment: 'center'
        }, {
    
        },
        
        {
          columns: [
            
            [
            {
              text: "Fecha de impresión: "+this.factura.fecha, fontSize:10
            },
            {
              text: "Venta de materiales para acabados de construcción, porcelanatos, cerámicas ", fontSize:9
            },
            {
              text: "Dirección: "+this.parametrizacionSucu.direccion,
            },
            {
              text: "Teléfonos: "+this.parametrizacionSucu.telefonos,
            },
            {
              columns: [{
              width:300,
              text: " "+this.tDocumento,
              bold: true,
              fontSize: 20,
            },
            {
              width:215,
              text: "NO "+this.numeroFactura,
              color: 'red',
              bold: true,
              fontSize: 20,
              alignment:"right"
            },
            ]
            },
            {
              columns: [{
              width:300,
              text: "Fecha de Autorización "+this.parametrizacionSucu.fecha,
            },
            {
              width:215,
              text: "Usuario: "+ this.factura.username,
              alignment:"right"
            },
            ]
            
            },{
            //Desde aqui comienza los datos del cliente
            style: 'tableExample',
            table: {
              widths: [100,395],
              body: [
                [
                  {
                    stack: [
                      {
                        type: 'none',
                        bold: true,
                        ul: [
                          'Cliente',
                          'Contacto',
                          "Dirección",
                          "Teléfonos",
                          "Fecha/Cad"
                        ]
                      }
                    ]
                  },
                  [{
                    stack: [
                      {
                        type: 'none',
                        ul: [
                          ''+this.factura.cliente.cliente_nombre,
                          ''+this.factura.cliente.direccion,
                          ''+this.factura.cliente.direccion,
                          ''+this.factura.cliente.celular,
                          ''+this.factura.fecha2,
                        ]
                      }
                    ]
                  },
                  ],
                 
                ]
              ]
            }
            },
            ],
            [
              
            ]
          ]
        },
       
        
        this.getProductosVendidosCotizacion(this.productosVendidos2),
        {
          //espacio en blanco despues de detalle de productos
          text: " ",
        },
        {
          text:"Otros valores",
          style: 'texto6'
        },
        this.getOtrosValores(),
  
        {
          //absolutePosition: {x: 40, y: 600},
          columns: [{
            type: 'none',
            style: 'tableExample',
            table: {
              widths: [250],
              heights:70,
              body: [
                [
                  {
                    stack: [
                      {
                        type: 'none',
                        fontSize: 9,
                        ul: [
                          {text:'Vendedor: ' + this.factura.nombreVendedor, alignment:'left'},
                          {text: 'Observaciones: '+this.factura.observaciones+ " / "}
                        ]
                      }
                    ]
                  }
                ]
              ]
            },    
        },
        {
          //Desde aqui comienza los datos del cliente
          style: 'tableExample4',
          table: {
            widths: [125,100],
            body: [
              [ { text: 'Valor', bold: true ,style: "detalleTotales"}, {text:this.subtotal1.toFixed(2), style:"totales" }],
              [ { text: 'Otros descuentos', bold: true ,style: "detalleTotales"}, {text:this.Sdescuento.toFixed(2), style:"totales" } ],
              [ { text: 'Subtotal', bold: true, style: "detalleTotales" }, {text:this.subtotal2.toFixed(2), style:"totales" } ],
              [ { text: 'Total', bold: true, style: "detalleTotales" }, {text:this.factura.total.toFixed(2), style:"totales" } ]
            ]
          }
          },
        ]
        },
        this.getDatosFooter(),
       
        
      ],
      footer: function (currentPage, pageCount) {
        return {
          table: {
            body: [
              
              [{text: 'ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL ', alignment: 'center', style:"textFot"}],
            ]
          },
          layout: 'noBorders'
        };
      }, pageBreakBefore: function(currentNode, followingNodesOnPage, nodesOnNextPage, previousNodesOnPage) {
        return currentNode.headlineLevel === 1 && followingNodesOnPage.length === 0;
     },
      
      images: {
        mySuperImage: 'data:image/jpeg;base64,...content...'
      },
      info: {
        title: "Factura" + '_RESUME',
        author: "this.resume.name",
        subject: 'RESUME',
        keywords: 'RESUME, ONLINE RESUME',
      },
        styles: {
          header: {
            fontSize: 18,
            bold: true,
            margin: [0, 20, 0, 10],
            decoration: 'underline'
          },
          texto6: {
            fontSize: 14,
            bold: true,
            alignment: "center"
          },
          tableExample: {
            margin: [0, 5, 0, 15]
          },
          tableExample2: {
            margin: [-13, 5, 10, 15]
          },
          tableExample3: {
            margin: [-13, -10, 10, 15]
          },
          tableExample4: {
            margin: [10, 5, 0, 15]
          },
          name: {
            fontSize: 16,
            bold: true
          },
          jobTitle: {
            fontSize: 14,
            bold: true,
            italics: true
          },
          textFot: {   
            alignment: 'center',
            italics: true,
            color: "#bebebe",
            fontSize:18,
          },
          tableHeader: {
            bold: true,
          },
          tableHeader2: {
            bold: true,
            fontSize:10,
          },
          
          fondoFooter: {
            fontSize: 8,
            alignment: "center"
          },
          totales: {
            margin: [0, 0, 15, 0],
            alignment: "right",
          },
          totales2: {
            margin: [0, 0, 5, 0],
            alignment: "right",
          },
          detalleTotales: {
            margin: [15, 0, 0, 0]
          }
        }
    };
  }


  getProductosVendidosCotizacion(productos: venta[]) {
    return {
      table: {
        widths: ["8%","6%","54%","10%","9%","13%"],
        alignment:'center',
        body: [
          
          [{
            text: 'Cant.',
            style: 'tableHeader2',
            alignment: 'center'
          },
          {
            text: 'Unid.',
            style: 'tableHeader2',
            alignment: 'center'
          },
          {
            text: 'Producto',
            style: 'tableHeader2',
            alignment: 'center'
          },
          {
            text: 'V/Unid',
            style: 'tableHeader2'
            , alignment: 'center'
          },
          {
            text: 'Dscto(%)',
            style: 'tableHeader2'
            , alignment: 'center'
          },
          {
            text: 'Total',
            style: 'tableHeader2'
            , alignment: 'center'
          },
          
          ],
          
          ...productos.map(ed =>{
            return [ { text: ed.cantidad, alignment: 'center' },{text:ed.producto.UNIDAD,fontSize:8,alignment:"center"},ed.producto.nombre_comercial, {text:ed.precio_venta.toFixed(2), alignment:"center"}, {text:ed.descuento, alignment:"center"}, {text:ed.total.toFixed(2), alignment:"right",style:"totales2"}];
            
          }),          
        ]
      }
    };
  }


  getDocumentDefinition() {
    this.setearNFactura()
    this.calcularValoresFactura()
    sessionStorage.setItem('resume', JSON.stringify("jj"));
    let tipoDocumento="Factura";
    return {
      pageSize: 'A4',
      defaultStyle: { fontSize: 9 },
      content: [
        {
          columns: [{
           image:this.imagenLogotipo,
          width: 100,
          margin: [0, 20, 0, 10],
          },
          {
            width:410,
            margin: [0, 20, 0, 10],
            text: "Fecha: " + this.textoFechaDocumentoNotaVenta(),
            alignment:"right"
          },
          ]
          
          //alignment: 'center'
        }, {

     
        },
        
        {
          columns: [
            
            [
              {
              
              text: this.parametrizacionSucu.razon_social,
            },
            {
              text: "RUC: "+this.parametrizacionSucu.ruc,
            },
            {
              text: "Fecha de impresión: " + this.textoFechaHora(new Date())
            },
            {
              text: "Venta de materiales para acabados de construcción, porcelanatos, cerámicas ", fontSize:8
            },
            {
              text: "Dirección: "+this.parametrizacionSucu.direccion,
            },
            {
              text: "Teléfonos: "+this.parametrizacionSucu.telefonos,
            },
            {
              text: "Auto SRI "+this.parametrizacionSucu.sri,
            },{
              columns: [{
              width:300,
              text: "FACTURA 001-001-000 ",
              bold: true,
              fontSize: 14,
            },
            {
              width:215,
              text: "NO "+this.numeroFactura,
              color: 'red',
              bold: true,
              fontSize: 14,
              alignment:"right"
            },
            ]
            },
            {
              columns: [{
              width:300,
              text: "Fecha de Autorización: " + this.textoSoloFecha(this.parametrizacionSucu.fecha),
            },
            {
              width:215,
              text: "Usuario: "+ this.factura.username,
              alignment:"right"
            },
            ]
            
            },{
            //Desde aqui comienza los datos del cliente
            style: 'tableExample',
            table: {
              widths: [100,395],
              body: [
                [
                  {
                    stack: [
                      {
                        type: 'none',
                        bold: true,
                        ul: [
                          'Cliente',
                          'Ruc / Cédula',
                          "Dirección",
                          "Teléfonos",
                          "Correo"
                        ]
                      }
                    ]
                  },
                  [{
                    stack: [
                      {
                        type: 'none',
                        ul: [
                          ''+(this.factura.cliente?.cliente_nombre || ''),
                          ''+(this.factura.cliente?.ruc || ''),
                          ''+(this.factura.cliente?.direccion || ''),
                          ''+this.factura.cliente?.celular,
                          ''+this.factura.cliente?.correo,
                        ]
                      }
                    ]
                  },
                  ],
                 
                ]
              ]
            }
            },

            //aqui termina
            
            
            
            ],
            [
              
            ]
          ]
        },
       
        
        this.getProductosVendidos(this.productosVendidos2),
        {
          //espacio en blanco despues de detalle de productos
          text: " ",
        },
        {
          text:"Otros valores",
          style: 'texto6'
        },
        this.getOtrosValores(),
  
  
        {
          // Dos columnas al ras de los bordes de la página (igual que "Otros valores"):
          // izquierda Vendedor / Nota, derecha Totales.
          columnGap: 15,
          margin: [0, 5, 0, 15],
          columns: [
            {
              width: "*",
              stack: [
                {
                  table: {
                    widths: ["*"],
                    heights: 70,
                    body: [[{
                      stack: [
                        { text: 'Vendedor: ' + (this.factura.nombreVendedor || '') },
                        { text: 'Observaciones: ' + (this.factura.observaciones || '') + " / " },
                      ],
                      margin: [4, 2, 4, 2],
                    }]],
                  },
                },
                {
                  margin: [0, 6, 0, 0],
                  table: {
                    widths: ["*"],
                    heights: 40,
                    body: [[{
                      stack: [
                        { text: 'Nota: despues de 30 dias no se aceptan reclamos ni devoluciones', fontSize: 8, alignment: 'center' },
                        { text: ' ', margin: [0, 10, 0, 0] },
                        { text: 'Firma de recibo a conformidad', fontSize: 8, alignment: 'center' },
                      ],
                      margin: [4, 2, 4, 2],
                    }]],
                  },
                },
              ],
            },
            {
              width: 230,
              table: {
                widths: ["*", 90],
                body: [
                  [ { text: 'Valor', bold: true ,style: "detalleTotales"}, {text:this.subtotal1.toFixed(2), style:"totales" }],
                  [ { text: 'Otros descuentos', bold: true ,style: "detalleTotales"}, {text:this.Sdescuento.toFixed(2), style:"totales" } ],
                  [ { text: 'Subtotal', bold: true, style: "detalleTotales" }, {text:this.subtotal2.toFixed(2), style:"totales" } ],
                  [ { text: 'IVA', bold: true, style: "detalleTotales" }, {text:this.iva.toFixed(2), style:"totales" } ],
                  [ { text: 'Total', bold: true, style: "detalleTotales" }, {text:this.factura.total.toFixed(2), style:"totales" } ]
                ]
              },
            },
          ],
        },
       
        
      ],
      
      footer: function (currentPage, pageCount) {
        return {
          table: {
            body: [
              
              [{text: 'ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL ', alignment: 'center', style:"textFot"}],
            ]
          },
          layout: 'noBorders'
        };
      }, pageBreakBefore: function(currentNode, followingNodesOnPage, nodesOnNextPage, previousNodesOnPage) {
        return currentNode.headlineLevel === 1 && followingNodesOnPage.length === 0;
     },
      
      images: {
        mySuperImage: 'data:image/jpeg;base64,...content...'
      },
      info: {
        title: "Factura" + '_RESUME',
        author: "this.resume.name",
        subject: 'RESUME',
        keywords: 'RESUME, ONLINE RESUME',
      },
        styles: {
          header: {
            fontSize: 18,
            bold: true,
            margin: [0, 20, 0, 10],
            decoration: 'underline'
          },
          tableExample: {
            margin: [0, 5, 0, 15]
          },
          tableExample2: {
            margin: [-13, 5, 10, 15]
          },
          tableExample3: {
            margin: [-13, -10, 10, 15]
          },
          tableExample4: {
            margin: [10, -5, 0, 15]
          },
          texto6: {
            fontSize: 10,
            bold: true,
            alignment: "center"
          },
          name: {
            fontSize: 16,
            bold: true
          },
          jobTitle: {
            fontSize: 14,
            bold: true,
            italics: true
          },
          textFot: {   
            alignment: 'center',
            italics: true,
            color: "#bebebe",
            fontSize:18,
          },
          tableHeader: {
            bold: true,
          },
          tableHeader2: {
            bold: true,
            fontSize:9,
          },
          
          fondoFooter: {
            fontSize: 8,
            alignment: "center"
          },
          totales: {
            margin: [0, 0, 15, 0],
            alignment: "right",
          },
          totales2: {
            margin: [0, 0, 5, 0],
            alignment: "right",
          },
          detalleTotales: {
            margin: [15, 0, 0, 0]
          }
        }
    };
  }



  /** dd/MM/yyyy HH:mm en hora local. */
  textoFechaHora(valor: any): string {
    const d = valor ? new Date(valor) : null;
    if (!d || isNaN(d.getTime())) return "";
    const p = (n: number) => String(n).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  /** dd/MM/yyyy (sin hora). Un texto "YYYY-MM-DD" se toma tal cual, sin zona horaria. */
  textoSoloFecha(valor: any): string {
    if (!valor) return "";
    const m = String(valor).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return this.textoFechaHora(valor).slice(0, 10);
  }

  /**
   * Fecha del documento en el mismo formato que la de impresión (dd/MM/yyyy HH:mm).
   * fecha2 viene como "28/10/2026, 5:45:25 p. m.": se convierte a 24 horas.
   */
  textoFechaDocumentoNotaVenta(): string {
    const f2 = String((this.factura as any)?.fecha2 || "");
    const m = f2.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/i);
    if (m) {
      let h = Number(m[4]);
      const ap = (m[6] || "").toLowerCase();
      if (ap === "p" && h < 12) h += 12;
      if (ap === "a" && h === 12) h = 0;
      const p = (n: any) => String(n).padStart(2, "0");
      return `${p(m[1])}/${p(m[2])}/${m[3]} ${p(h)}:${m[5]}`;
    }
    return this.textoFechaHora(this.factura?.fecha);
  }

  getDocumentDefinitionNotaVenta() {
    this.setearNFactura()
    this.calcularValoresFactura()
    sessionStorage.setItem('resume', JSON.stringify("jj"));
    let tipoDocumento="Factura";
    return {
      pageSize: 'A4',
      defaultStyle: { fontSize: 9 },
      content: [
        {
          image: this.imagenLogotipo,
          width: 100,
          margin: [0, 10, 0, 6],
        },
        {
          text: "NOTA DE VENTA",
          bold: true,
          fontSize: 14,
          margin: [0, 0, 0, 2],
        },
        {
          text: "Venta de materiales para acabados de construcción, porcelanatos, cerámicas",
          fontSize: 8,
          margin: [0, 0, 0, 4],
        },
        {
          // Datos de la sucursal (parametrización)
          table: {
            widths: ["*"],
            body: [[{
              stack: [
                { text: "Dirección: " + (this.parametrizacionSucu?.direccion || "") },
                { text: "Teléfonos: " + (this.parametrizacionSucu?.telefonos || "") },
              ],
            }]],
          },
          margin: [0, 0, 0, 8],
        },
        {
          columns: [
            { width: "*", text: "Proforma No", bold: true, fontSize: 14 },
            { width: "auto", text: "NO " + this.numeroFactura, color: "red", bold: true, fontSize: 14 },
          ],
        },
        {
          columns: [
            { width: "*", text: "Fecha de Autorización: " + this.textoSoloFecha(this.parametrizacionSucu?.fecha) },
            { width: "auto", text: "Usuario: " + (this.factura.username || "") },
          ],
        },
        {
          // Datos del cliente + fechas del documento
          style: "tableExample",
          table: {
            widths: [100, "*", 175],
            body: [[
              {
                stack: [
                  { type: "none", bold: true, ul: ["Cliente", "Ruc / Cédula", "Dirección", "Teléfonos", "Correo"] },
                ],
                // Borde derecho = línea divisoria entre etiquetas y datos.
                border: [true, true, true, true],
              },
              {
                stack: [
                  {
                    type: "none",
                    ul: [
                      this.factura.cliente?.cliente_nombre || "",
                      this.factura.cliente?.ruc || "",
                      this.factura.cliente?.direccion || "",
                      this.factura.cliente?.celular || "",
                      this.factura.cliente?.correo || "",
                    ],
                  },
                ],
                border: [true, true, false, true],
              },
              {
                stack: [
                  { text: "Fecha: " + this.textoFechaDocumentoNotaVenta() },
                  { text: "Fecha de impresión: " + this.textoFechaHora(new Date()), margin: [0, 2, 0, 0] },
                ],
                border: [false, true, true, true],
              },
            ]],
          },
        },
        this.getProductosVendidos(this.productosVendidos2),
        {
          //espacio en blanco despues de detalle de productos
          text: " ",
        },
        {
          text:"Otros valores",
          style: 'texto6'
        },
        this.getOtrosValores(),
  
        {
          //absolutePosition: {x: 40, y: 600},
          columns: [{

            type: 'none',
            style: 'tableExample',
                    table: {
                      widths: [250],
                      heights:90,
                      body: [
                        [
                          {
                            stack: [
                              {
                                type: 'none',
                                fontSize: 9,
                                ul: [
                                  {text:'Vendedor: ' + this.factura.nombreVendedor, alignment:'left'},
                                  {text: 'Observaciones: '+this.factura.observaciones+ " / "}
                                ]
                              }
                            ]
                          }
                        ]
                      ]
                    },    
        },
        {
          //Desde aqui comienza los datos del cliente
          style: 'tableExample4',
         
          table: {
            widths: [125,100],
            body: [
              [ { text: 'Valor', bold: true ,style: "detalleTotales"}, {text:this.subtotal1.toFixed(2), style:"totales" }],
              [ { text: 'Otros descuentos', bold: true ,style: "detalleTotales"}, {text:this.Sdescuento.toFixed(2), style:"totales" } ],
              [ { text: 'Subtotal', bold: true, style: "detalleTotales" }, {text:this.subtotal2.toFixed(2), style:"totales" } ],
              [ { text: 'IVA', bold: true, style: "detalleTotales" }, {text:this.iva.toFixed(2), style:"totales" } ],
              [ { text: 'Total', bold: true, style: "detalleTotales" }, {text:this.factura.total.toFixed(2), style:"totales" } ]
            ]
          }
          },
        ]
        },

       
        
      ],
      footer: function (currentPage, pageCount) {
        return {
          table: {
            body: [
              
              [{text: 'ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL   ORIGINAL ', alignment: 'center', style:"textFot"}],
            ]
          },
          layout: 'noBorders'
        };
      }, pageBreakBefore: function(currentNode, followingNodesOnPage, nodesOnNextPage, previousNodesOnPage) {
        return currentNode.headlineLevel === 1 && followingNodesOnPage.length === 0;
     },
      
      images: {
        mySuperImage: 'data:image/jpeg;base64,...content...'
      },
      info: {
        title: "Factura" + '_RESUME',
        author: "this.resume.name",
        subject: 'RESUME',
        keywords: 'RESUME, ONLINE RESUME',
      },
        styles: {
          header: {
            fontSize: 18,
            bold: true,
            margin: [0, 20, 0, 10],
            decoration: 'underline'
          },
          texto6: {
            fontSize: 10,
            bold: true,
            alignment: "center"
          },
          tableExample: {
            margin: [0, 5, 0, 15]
          },
          tableExample2: {
            margin: [-13, 5, 10, 15]
          },
          tableExample3: {
            margin: [-13, -10, 10, 15]
          },
          tableExample4: {
            margin: [10, 5, 0, 15]
          },
          name: {
            fontSize: 16,
            bold: true
          },
          jobTitle: {
            fontSize: 14,
            bold: true,
            italics: true
          },
          textFot: {   
            alignment: 'center',
            italics: true,
            color: "#bebebe",
            fontSize:18,
          },
          tableHeader: {
            bold: true,
          },
          tableHeader2: {
            bold: true,
            fontSize:9,
          },
          
          fondoFooter: {
            fontSize: 8,
            alignment: "center"
          },
          totales: {
            margin: [0, 0, 15, 0],
            alignment: "right",
          },
          totales2: {
            margin: [0, 0, 5, 0],
            alignment: "right",
          },
          detalleTotales: {
            margin: [15, 0, 0, 0]
          }
        }
    };
  }
  getDatosFooter() {
    return {
      table: {
        widths: ["*"],         
        alignment:'center',
        body: [
          
          [{
            text: 'Matriz Principal: Milagro, Avenida Juan Montalvo entre seminario y Olmedo 13 ',
            style: 'fondoFooter',
            alignment: 'center',
            border: [false, true, false, false]
          },    
          ], [{
            text: 'Celular 0997945089, 0986951573, Sucursal Triunfo: Avenida 8 de abril, via Bucay',
            style: 'fondoFooter',
            alignment: 'center',
            border: [false, false, false, false]
          },    
          ], [{
            text: 'Telefono 04-2011018, correo juanforerod@gmail.com',
            style: 'fondoFooter',
            alignment: 'center',
            border: [false, false, false, true]
          },    
          ],    
        ],
      },	
      fillColor: "#eeeeee",    
    };
  }


  getOtrosValores() {
    return {
      table: {
        widths: ["80%","20%"],
        alignment:'center',
        body: [
          
          [{
            text: 'Descripción',
            style: 'tableHeader2',
            alignment: 'center'
          },
          {
            text: 'Total',
            style: 'tableHeader2',
            alignment: 'center'
          },
          ],
          [{
            text: "Transporte",
            alignment: 'center'
          },
          {
            text: ' '+this.factura.coste_transporte,
           
            alignment: 'center'
          },
          ],
          
        ]
      }
    };
  }


  getProductosVendidos(productos: venta[]){
    let productos2:venta[]=[]
    productos.forEach(element=>{
      if(element.entregar==true){
          element.tipoDocumentoVenta="E"
      }else{
        element.tipoDocumentoVenta="P"
      }
      productos2.push(element)
    })
    return {
      table: {
        widths: ["8%","6%","53%","9%","7%","13%","4%"],
        alignment:'center',
        body: [
          
          [{
            text: 'Cant.',
            style: 'tableHeader2',
            alignment: 'center'
          },
          {
            text: 'Unid.',
            style: 'tableHeader2',
            alignment: 'center'
          },
          {
            text: 'Producto',
            style: 'tableHeader2',
            alignment: 'center'
          },
          {
            text: 'V/Unid',
            style: 'tableHeader2'
            , alignment: 'center'
          },
          {
            text: 'Dscto(%)',
            style: 'tableHeader2'
            , alignment: 'center'
          },
          {
            text: 'Total',
            style: 'tableHeader2'
            , alignment: 'center'
          },
          
          {
            text: 'Est',
            style: 'tableHeader', 
            alignment: 'center'
          }
          ],
          
          ...productos2.map(ed =>{
            // Valores SIN IVA, con la tasa de cada producto.
            return [ { text: ed.cantidad, alignment: 'center' },{text:ed.producto.UNIDAD,fontSize:8,alignment:"center"},ed.producto.PRODUCTO, {text:this.valorSinIvaProducto(ed, ed.precio_venta).toFixed(2), alignment:"center"}, {text:ed.descuento, alignment:"center"}, {text:this.valorSinIvaProducto(ed, ed.total).toFixed(2), alignment:"right",style:"totales2"},
            {text:ed.tipoDocumentoVenta, alignment:"center",style:"totales2"}];
            
          }),
        ]
      }
    };
  }
}
