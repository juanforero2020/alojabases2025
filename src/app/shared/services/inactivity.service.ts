import { Injectable, NgZone } from '@angular/core';
import Swal from 'sweetalert2';
import { DatosConfiguracionService } from 'src/app/servicios/datosConfiguracion.service';
import { AuthenService } from 'src/app/servicios/authen.service';

const DEFAULT_MINUTOS_INACTIVIDAD = 30;
/** Cada cuánto se avisa al servidor que hubo actividad (solo si el usuario realmente interactuó). */
const HEARTBEAT_INTERVAL_MS = 60 * 1000;
/**
 * Margen para cerrar en el navegador un poco ANTES que el servidor: el servidor solo se entera
 * de la actividad en el heartbeat (hasta 60 s de retraso), así nunca queda una pantalla
 * "viva" con una sesión que el backend ya rechazó.
 */
const MARGEN_SERVIDOR_MS = 90 * 1000;
/** Aviso previo al cierre para que el usuario pueda seguir conectado y no perder lo que está llenando. */
const AVISO_PREVIO_MS = 60 * 1000;
/** Clave compartida entre pestañas: la actividad en una pestaña mantiene viva la sesión en todas. */
const STORAGE_ULTIMA_ACTIVIDAD = 'ultimaActividadSesion';
const PERSISTIR_ACTIVIDAD_CADA_MS = 5 * 1000;
const REVISION_CADA_MS = 5 * 1000;

/**
 * Cierre de sesión por inactividad decidido en el NAVEGADOR (no espera a que una API devuelva 401).
 * - Escucha teclado / mouse / touch / scroll.
 * - Un minuto antes muestra un aviso con cuenta regresiva y botón "Seguir conectado".
 * - Al volver a la pestaña (o despertar el equipo) revisa el tiempo localmente y cierra al instante si venció.
 * - El heartbeat al servidor solo se envía si hubo actividad real, de modo que servidor y navegador
 *   cuentan la misma inactividad.
 */
@Injectable({
  providedIn: 'root'
})
export class InactivityService {

  private checkIntervalId: any;
  private heartbeatIntervalId: any;
  private listeners: Array<() => void> = [];
  private onInactivityCallback: (() => void) | null = null;

  private lastActivity = Date.now();
  private ultimaPersistencia = 0;
  private ultimoHeartbeat = Date.now();
  private inactivityTimeoutMs = DEFAULT_MINUTOS_INACTIVIDAD * 60 * 1000;
  private avisoVisible = false;

  constructor(
    private datosConfiguracionService: DatosConfiguracionService,
    private authenService: AuthenService,
    private ngZone: NgZone
  ) {}

  startWatching(onInactivity: () => void): void {
    this.stopWatching();
    this.onInactivityCallback = onInactivity;

    const iniciar = (minutos: number) => {
      // Si stopWatching() se llamó mientras cargaba la configuración, no arrancar.
      if (this.onInactivityCallback !== onInactivity) return;
      this.inactivityTimeoutMs = minutos * 60 * 1000;
      this.initializeListeners();
      this.startIntervalCheck();
      this.startHeartbeat();
    };

    this.datosConfiguracionService.getDatosConfiguracion().subscribe({
      next: (config) => {
        const minutos = Number(config?.[0]?.minutosInactividad) || DEFAULT_MINUTOS_INACTIVIDAD;
        iniciar(minutos);
      },
      error: () => iniciar(DEFAULT_MINUTOS_INACTIVIDAD)
    });
  }

  /** Tiempo efectivo de cierre en el navegador (un poco antes que el servidor). */
  private get limiteMs(): number {
    const conMargen = this.inactivityTimeoutMs - MARGEN_SERVIDOR_MS;
    return Math.max(conMargen, Math.min(this.inactivityTimeoutMs, 60 * 1000));
  }

  /** Última actividad considerando todas las pestañas abiertas. */
  private ultimaActividadGlobal(): number {
    const guardada = Number(localStorage.getItem(STORAGE_ULTIMA_ACTIVIDAD)) || 0;
    return Math.max(this.lastActivity, guardada);
  }

  private registrarActividad(): void {
    const ahora = Date.now();
    this.lastActivity = ahora;
    if (ahora - this.ultimaPersistencia > PERSISTIR_ACTIVIDAD_CADA_MS) {
      this.ultimaPersistencia = ahora;
      try { localStorage.setItem(STORAGE_ULTIMA_ACTIVIDAD, String(ahora)); } catch (e) { }
    }
  }

  private initializeListeners(): void {
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart', 'touchmove'];

    this.ngZone.runOutsideAngular(() => {
      events.forEach(event => {
        const handler = () => {
          // Mientras el aviso está abierto solo cuenta el botón "Seguir conectado".
          if (!this.avisoVisible) this.registrarActividad();
        };
        document.addEventListener(event, handler, { capture: true, passive: true });
        this.listeners.push(() => document.removeEventListener(event, handler, true));
      });
    });

    // Al volver a la pestaña / despertar el equipo: se decide LOCALMENTE, sin esperar al backend.
    const alVolver = () => {
      if (document.hidden) return;
      if (!this.revisarInactividad()) {
        // Sigue vigente localmente: confirmar con el servidor (si responde 401 el interceptor cierra sesión).
        this.verificarConServidor();
      }
    };
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);
    window.addEventListener('pageshow', alVolver);
    this.listeners.push(() => document.removeEventListener('visibilitychange', alVolver));
    this.listeners.push(() => window.removeEventListener('focus', alVolver));
    this.listeners.push(() => window.removeEventListener('pageshow', alVolver));

    // Sincronización entre pestañas: si otra pestaña cerró sesión, cerrar aquí también.
    const storageHandler = (e: StorageEvent) => {
      if (e.key === 'token' && !e.newValue) {
        this.ngZone.run(() => this.handleInactivity());
      }
    };
    window.addEventListener('storage', storageHandler);
    this.listeners.push(() => window.removeEventListener('storage', storageHandler));

    this.ultimaPersistencia = 0;
    this.registrarActividad();
    this.ultimoHeartbeat = Date.now();
  }

  /**
   * Heartbeat: solo avisa al servidor si hubo actividad real desde el último envío.
   * (Antes se enviaba siempre y además reiniciaba el contador local, por eso la sesión
   * nunca vencía en el navegador y el usuario se enteraba recién al guardar.)
   */
  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.ngZone.runOutsideAngular(() => {
      this.heartbeatIntervalId = setInterval(() => {
        if (!localStorage.getItem('token')) return;
        if (this.lastActivity > this.ultimoHeartbeat) {
          this.verificarConServidor();
        }
      }, HEARTBEAT_INTERVAL_MS);
    });
  }

  private verificarConServidor(): void {
    if (!localStorage.getItem('token')) return;
    this.ultimoHeartbeat = Date.now();
    this.ngZone.run(() => {
      this.authenService.checkSession().subscribe({
        next: () => { },
        error: () => { /* 401 → SessionExpiredInterceptor cierra sesión */ }
      });
    });
  }

  private stopHeartbeat(): void {
    if (this.heartbeatIntervalId) {
      clearInterval(this.heartbeatIntervalId);
      this.heartbeatIntervalId = null;
    }
  }

  private startIntervalCheck(): void {
    this.ngZone.runOutsideAngular(() => {
      this.checkIntervalId = setInterval(() => this.revisarInactividad(), REVISION_CADA_MS);
    });
  }

  /** Devuelve true si la sesión se cerró por inactividad. */
  private revisarInactividad(): boolean {
    if (!this.onInactivityCallback) return false;
    const inactivo = Date.now() - this.ultimaActividadGlobal();

    if (inactivo >= this.limiteMs) {
      this.ngZone.run(() => this.handleInactivity());
      return true;
    }

    if (inactivo >= this.limiteMs - AVISO_PREVIO_MS && !this.avisoVisible && !document.hidden) {
      this.ngZone.run(() => this.mostrarAviso(this.limiteMs - inactivo));
    } else if (this.avisoVisible && inactivo < this.limiteMs - AVISO_PREVIO_MS) {
      // Hubo actividad en otra pestaña: retirar el aviso.
      this.avisoVisible = false;
      Swal.close();
    }
    return false;
  }

  private mostrarAviso(restanteMs: number): void {
    this.avisoVisible = true;
    let segundos = Math.max(1, Math.ceil(restanteMs / 1000));
    let contadorId: any;

    Swal.fire({
      icon: 'warning',
      title: 'Su sesión está por expirar',
      html: `Por inactividad, la sesión se cerrará en <b id="aviso-sesion-segundos">${segundos}</b> segundos.`,
      confirmButtonText: 'Seguir conectado',
      allowOutsideClick: false,
      allowEscapeKey: false,
      onOpen: () => {
        contadorId = setInterval(() => {
          segundos = Math.max(0, segundos - 1);
          const el = document.getElementById('aviso-sesion-segundos');
          if (el) el.textContent = String(segundos);
        }, 1000);
      },
      onClose: () => clearInterval(contadorId)
    }).then((r) => {
      this.avisoVisible = false;
      if (r && r.value && this.onInactivityCallback) {
        this.ultimaPersistencia = 0;
        this.registrarActividad();
        this.verificarConServidor();
      }
    });
  }

  stopWatching(): void {
    if (this.checkIntervalId) {
      clearInterval(this.checkIntervalId);
      this.checkIntervalId = null;
    }
    this.stopHeartbeat();
    this.listeners.forEach(remove => remove());
    this.listeners = [];
    this.onInactivityCallback = null;
    if (this.avisoVisible) {
      this.avisoVisible = false;
      Swal.close();
    }
  }

  private handleInactivity(): void {
    const callback = this.onInactivityCallback;
    this.stopWatching();
    try { localStorage.removeItem(STORAGE_ULTIMA_ACTIVIDAD); } catch (e) { }
    if (callback) {
      callback();
    }
  }
}
