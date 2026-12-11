const crypto = require('crypto');
const fs = require('fs/promises');
const { constants } = require('fs');
const path = require('path');

async function copiarPdf(origen, directorio) {
  await fs.mkdir(directorio, { recursive: true });
  const nombre = `${crypto.randomUUID()}.pdf`;
  const destino = path.join(directorio, nombre);
  await fs.copyFile(origen, destino, constants.COPYFILE_EXCL);
  return { nombre, destino };
}

module.exports = { copiarPdf };
