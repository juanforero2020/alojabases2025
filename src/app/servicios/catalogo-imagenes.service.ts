import { Injectable } from "@angular/core";
import { HttpClient, HttpEvent, HttpRequest } from "@angular/common/http";
import { from, Observable } from "rxjs";
import { switchMap } from "rxjs/operators";
import { environment } from "src/environments/environment";

/** Tamaño máximo de la foto ya comprimida (el recomendado del catálogo). */
const ANCHO_MAX = 720;
const ALTO_MAX = 960;
const CALIDAD = 0.82;
/** Límite del archivo ORIGINAL que el usuario elige (antes de comprimir). */
export const MAX_MB_ORIGINAL = 25;
export const MAX_IMAGENES_POR_ENVIO = 10;

export interface RespuestaSubidaImagenes {
  rutas: string[];
  ruta: string;
}

/**
 * Sube fotos del catálogo a una carpeta del servidor.
 * Antes de enviarlas las redimensiona (máx. 720x960) y las comprime a WEBP/JPEG
 * en el navegador: una foto de celular de 4 MB queda en ~100-200 KB.
 * El servidor devuelve una ruta RELATIVA (/uploads/catalogo/...), que es la que se guarda en IMAGEN.
 */
@Injectable({ providedIn: "root" })
export class CatalogoImagenesService {
  private baseUrl = `${environment.services.urlServices}/catalogo/imagenes`;

  constructor(private http: HttpClient) {}

  /** Valida que el archivo sea una imagen aceptable. Devuelve el mensaje de error o null. */
  validarArchivo(file: File): string | null {
    if (!file) return "Archivo vacío";
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      return `${file.name}: solo se permiten imágenes JPG, PNG o WEBP`;
    }
    if (file.size > MAX_MB_ORIGINAL * 1024 * 1024) {
      return `${file.name}: supera ${MAX_MB_ORIGINAL} MB`;
    }
    return null;
  }

  /** Comprime y sube una imagen; emite los eventos HTTP (para la barra de progreso). */
  subir(file: File): Observable<HttpEvent<RespuestaSubidaImagenes>> {
    return from(this.comprimir(file)).pipe(
      switchMap((archivo) => {
        const formData = new FormData();
        formData.append("imagenes", archivo, archivo.name);
        const req = new HttpRequest("POST", this.baseUrl, formData, {
          reportProgress: true,
          responseType: "json",
        });
        return this.http.request<RespuestaSubidaImagenes>(req);
      })
    );
  }

  /**
   * Redimensiona dentro de 720x960 manteniendo la proporción y comprime.
   * Si algo falla (navegador antiguo, imagen corrupta) devuelve el original:
   * el servidor igual valida el tipo y el tamaño.
   */
  async comprimir(file: File): Promise<File> {
    try {
      const img = await this.cargarImagen(file);
      const escala = Math.min(1, ANCHO_MAX / img.width, ALTO_MAX / img.height);
      const ancho = Math.max(1, Math.round(img.width * escala));
      const alto = Math.max(1, Math.round(img.height * escala));

      const canvas = document.createElement("canvas");
      canvas.width = ancho;
      canvas.height = alto;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      let blob = await this.canvasABlob(canvas, ctx, img, "image/webp");
      if (!blob || blob.type !== "image/webp") {
        // Navegador sin soporte WEBP: JPEG con fondo blanco (por si el PNG tenía transparencia).
        blob = await this.canvasABlob(canvas, ctx, img, "image/jpeg", true);
      }
      if (!blob) return file;

      // Si la foto ya era pequeña y la "comprimida" pesa más, se deja la original.
      if (escala === 1 && blob.size >= file.size && /jpeg|webp/i.test(file.type)) {
        return file;
      }
      const ext = blob.type === "image/webp" ? "webp" : "jpg";
      const base = (file.name || "imagen").replace(/\.[^.]+$/, "");
      return new File([blob], `${base}.${ext}`, { type: blob.type });
    } catch (e) {
      console.warn("No se pudo comprimir la imagen, se sube la original", e);
      return file;
    }
  }

  private cargarImagen(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  private canvasABlob(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    tipo: string,
    fondoBlanco = false
  ): Promise<Blob | null> {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (fondoBlanco) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingEnabled = true;
    (ctx as any).imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), tipo, CALIDAD));
  }
}
