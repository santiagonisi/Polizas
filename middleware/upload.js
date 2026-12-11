const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const fs = require('fs');
const archivos = require('fs/promises');
const { verificarCsrf } = require('./csrf');

const uploadDir = path.join(__dirname, '..', 'uploads', 'polizas');
fs.mkdirSync(uploadDir, { recursive: true });

async function eliminarArchivoSubido(file) {
  if (file) await archivos.unlink(file.path);
}

function crearSubidaPdf(directorio) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
      if (file.mimetype !== 'application/pdf') {
        return callback(new Error('Solo se permiten archivos PDF.'));
      }
      callback(null, true);
    }
  }).single('archivoPdf');

  return (req, res, next) => {
    upload(req, res, async (error) => {
      const volver = () => req.params.id
        ? `/polizas/${encodeURIComponent(req.params.id)}/editar`
        : '/polizas/nueva';
      if (error) {
        req.session.flash = {
          type: 'danger',
          msg: error instanceof multer.MulterError
            ? 'El PDF supera el límite de 10 MB o no pudo cargarse.'
            : error.message
        };
        return res.redirect(volver());
      }
      verificarCsrf(req, res, async () => {
        if (!req.file) return next();
        if (!req.file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
          req.session.flash = { type: 'danger', msg: 'El archivo no tiene una firma PDF válida.' };
          return res.redirect(volver());
        }

        const filename = `${crypto.randomUUID()}.pdf`;
        const destino = path.join(directorio, filename);
        let creado = false;
        try {
          const archivo = await archivos.open(destino, 'wx');
          creado = true;
          try {
            await archivo.writeFile(req.file.buffer);
          } finally {
            await archivo.close();
          }
          req.file.filename = filename;
          req.file.path = destino;
          delete req.file.buffer;
          next();
        } catch (writeError) {
          if (creado) {
            try {
              await archivos.unlink(destino);
            } catch (cleanupError) {
              return next(new AggregateError([writeError, cleanupError], `No se pudo retirar el archivo incompleto: ${destino}`));
            }
          }
          next(writeError);
        }
      });
    });
  };
}

module.exports = { subirPdf: crearSubidaPdf(uploadDir), crearSubidaPdf, eliminarArchivoSubido };
