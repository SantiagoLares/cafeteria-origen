import express from 'express';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

import config from '../config';
import { requiereSesion, requiereRol } from '../middleware/auth';
import { verificarCsrf } from '../middleware/csrf';

const router = express.Router();
const EXTENSIONES_PERMITIDAS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
]);

const TAMANO_MAX = 512 * 1024;

/**
 * Comprueba que la firma binaria coincida
 * con la extensión de la imagen.
 */
function imagenValida(
  buffer: Buffer,
  extension: string
): boolean {
  if (extension === '.png') {
    const firmaPNG = Buffer.from([
      0x89, 0x50, 0x4e, 0x47,
      0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    return (
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(firmaPNG)
    );
  }

  if (extension === '.jpg' || extension === '.jpeg') {
    return (
      buffer.length >= 5 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff &&
      buffer[buffer.length - 2] === 0xff &&
      buffer[buffer.length - 1] === 0xd9
    );
  }

  return false;
}

/**
 * POST /api/admin/imagenes
 *
 * Corrección VUL-12:
 * Valida extensión, firma binaria, tamaño y formato.
 * Genera un nombre seguro para evitar path traversal.
 */
router.post('/imagenes', requiereSesion, requiereRol('admin'), verificarCsrf,
  express.json({ limit: '1mb' }), guardarImagen);

function guardarImagen(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const { nombre, contenidoBase64 } = req.body || {};

    if (
      typeof nombre !== 'string' ||
      typeof contenidoBase64 !== 'string' ||
      !nombre.trim() ||
      !contenidoBase64.trim()
    ) {
      return res.status(400).json({
        error: 'Falta el archivo o su formato es inválido.',
      });
    }

    if (
      nombre.includes('/') ||
      nombre.includes('\\') ||
      nombre.includes('\0') ||
      nombre.includes('..') ||
      nombre.length > 255
    ) {
      return res.status(400).json({
        error: 'Nombre de archivo inválido.',
      });
    }

    const extension = path.extname(nombre).toLowerCase();

    if (!EXTENSIONES_PERMITIDAS.has(extension)) {
      return res.status(400).json({
        error: 'Solo se permiten imágenes PNG y JPEG.',
      });
    }

    if (contenidoBase64.length > Math.ceil(TAMANO_MAX / 3) * 4) {
      return res.status(413).json({
        error: 'El archivo supera el tamaño máximo de 512 KB.',
      });
    }

    // Evitar la repetición de grupos por cada bloque de cuatro caracteres en archivos grandes.
    if (contenidoBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(contenidoBase64)) {
      return res.status(400).json({
        error: 'Contenido Base64 inválido.',
      });
    }

    const buffer = Buffer.from(contenidoBase64, 'base64');

    if (buffer.length === 0 || buffer.toString('base64') !== contenidoBase64) {
      return res.status(400).json({
        error: 'Contenido Base64 inválido.',
      });
    }

    if (buffer.length > TAMANO_MAX) {
      return res.status(413).json({
        error: 'El archivo supera el tamaño máximo de 512 KB.',
      });
    }

    if (!imagenValida(buffer, extension)) {
      return res.status(400).json({
        error: 'El contenido no coincide con el formato de imagen.',
      });
    }

    const nombreSeguro = `${randomUUID()}${extension}`;

    fs.mkdirSync(config.uploadsDir, {
      recursive: true,
    });

    const destino = path.join(
      config.uploadsDir,
      nombreSeguro
    );

    fs.writeFileSync(destino, buffer, {
      flag: 'wx',
    });

    res.json({
      mensaje: 'Archivo subido.',
      url: `/uploads/${nombreSeguro}`,
      bytes: buffer.length,
    });
  } catch (err) {
    next(err);
  }
}

export default router;
