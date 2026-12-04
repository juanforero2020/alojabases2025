const { Router } = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const { verifyToken } = require("../middleware/auth");
const { UPLOADS_DIR, URL_UPLOADS, asegurarCarpeta } = require("../utils/uploadsConfig");

const router = Router();

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB por foto (el frontend ya las comprime a ~100-200 KB)
const MAX_ARCHIVOS = 10;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: MAX_ARCHIVOS },
});

/**
 * Detecta el tipo real por los primeros bytes (no confía en la extensión ni en el mimetype
 * enviado por el navegador). Devuelve la extensión o null si no es una imagen permitida.
 */
function extensionPorContenido(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  )
    return "png";
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp";
  return null;
}

/**
 * POST /catalogo/imagenes
 * multipart/form-data, campo "imagenes" (1 a 10 archivos).
 * Responde { rutas: ["/uploads/catalogo/2026/12/<uuid>.webp", ...], ruta: <primera> }
 * La ruta es RELATIVA: el frontend la sirve desde el mismo servidor, sin IP fija.
 */
router.post("/", verifyToken, (req, res) => {
  upload.array("imagenes", MAX_ARCHIVOS)(req, res, async (err) => {
    if (err) {
      const mensaje =
        err.code === "LIMIT_FILE_SIZE"
          ? "La imagen supera el tamaño máximo de 5 MB"
          : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
          ? `Máximo ${MAX_ARCHIVOS} imágenes por envío`
          : err.message;
      return res.status(400).json({ error: mensaje });
    }

    const archivos = req.files || [];
    if (!archivos.length) {
      return res.status(400).json({ error: "No se recibió ninguna imagen" });
    }

    const invalidos = archivos.filter((f) => !extensionPorContenido(f.buffer));
    if (invalidos.length) {
      return res.status(400).json({
        error: `Formato no permitido (solo JPG, PNG o WEBP): ${invalidos
          .map((f) => f.originalname)
          .join(", ")}`,
      });
    }

    try {
      const ahora = new Date();
      const anio = String(ahora.getFullYear());
      const mes = String(ahora.getMonth() + 1).padStart(2, "0");
      const carpeta = asegurarCarpeta(path.join(UPLOADS_DIR, "catalogo", anio, mes));

      const rutas = [];
      for (const archivo of archivos) {
        const nombre = `${crypto.randomBytes(16).toString("hex")}.${extensionPorContenido(archivo.buffer)}`;
        await fs.promises.writeFile(path.join(carpeta, nombre), archivo.buffer, {
          flag: "wx",
        });
        rutas.push(`${URL_UPLOADS}/catalogo/${anio}/${mes}/${nombre}`);
      }
      res.json({ rutas, ruta: rutas[0] });
    } catch (e) {
      console.error("Error guardando imágenes de catálogo:", e);
      res.status(500).json({ error: "No se pudieron guardar las imágenes en el servidor" });
    }
  });
});

module.exports = router;
