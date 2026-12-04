const path = require("path");
const fs = require("fs");

/**
 * Carpeta física donde se guardan los archivos subidos (fotos de catálogo, etc.).
 * Está FUERA del código para que un despliegue / git no la borre.
 *
 * Producción (DigitalOcean, Linux): definir la variable de entorno
 *   UPLOADS_DIR=/var/alojabases/uploads
 * Si no se define, se usa una carpeta hermana del proyecto: ../alojabases-uploads
 */
const UPLOADS_DIR = path.resolve(
  process.env.UPLOADS_DIR ||
    path.join(__dirname, "..", "..", "..", "alojabases-uploads")
);

/** Prefijo público (URL) con el que Express sirve UPLOADS_DIR. */
const URL_UPLOADS = "/uploads";

function asegurarCarpeta(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Convierte una ruta pública ("/uploads/catalogo/2026/12/x.webp") en la ruta física.
 * Devuelve null si no es un archivo nuestro o intenta salir de la carpeta (../).
 */
function rutaFisicaDesdePublica(rutaPublica) {
  const ruta = String(rutaPublica || "").trim();
  if (!ruta.startsWith(URL_UPLOADS + "/")) return null;
  const relativa = decodeURIComponent(ruta.slice(URL_UPLOADS.length + 1));
  const absoluta = path.resolve(UPLOADS_DIR, relativa);
  if (!absoluta.startsWith(UPLOADS_DIR + path.sep)) return null;
  return absoluta;
}

/** Borra un archivo subido a partir de su ruta pública. Nunca lanza error. */
async function eliminarArchivoPublico(rutaPublica) {
  const absoluta = rutaFisicaDesdePublica(rutaPublica);
  if (!absoluta) return false;
  try {
    await fs.promises.unlink(absoluta);
    return true;
  } catch (e) {
    if (e.code !== "ENOENT") {
      console.error("No se pudo borrar el archivo", rutaPublica, e.message);
    }
    return false;
  }
}

module.exports = {
  UPLOADS_DIR,
  URL_UPLOADS,
  asegurarCarpeta,
  rutaFisicaDesdePublica,
  eliminarArchivoPublico,
};
