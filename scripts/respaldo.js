require('dotenv').config();
const fs = require('fs/promises');
const { createReadStream } = require('fs');
const path = require('path');
const crypto = require('crypto');
const sqlite3 = require('sqlite3');

function abrirBase(archivo) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(archivo, sqlite3.OPEN_READONLY, (error) => {
      if (error) reject(error);
      else resolve(db);
    });
  });
}

function ejecutar(db, sql, parametros = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, parametros, (error) => error ? reject(error) : resolve());
  });
}

function consultar(db, sql) {
  return new Promise((resolve, reject) => {
    db.all(sql, (error, rows) => error ? reject(error) : resolve(rows));
  });
}

function cerrarBase(db) {
  return new Promise((resolve, reject) => {
    db.close((error) => error ? reject(error) : resolve());
  });
}

function dentroDe(ruta, directorio) {
  const relativa = path.relative(directorio, ruta);
  return relativa === '' || (!relativa.startsWith(`..${path.sep}`) && relativa !== '..' && !path.isAbsolute(relativa));
}

async function hashArchivo(archivo) {
  const hash = crypto.createHash('sha256');
  for await (const bloque of createReadStream(archivo)) hash.update(bloque);
  return hash.digest();
}

async function copiarArchivos(origen, destino) {
  await fs.mkdir(destino);
  for (const entrada of await fs.readdir(origen, { withFileTypes: true })) {
    const fuente = path.join(origen, entrada.name);
    const copia = path.join(destino, entrada.name);
    if (entrada.isDirectory()) {
      await copiarArchivos(fuente, copia);
    } else if (entrada.isFile()) {
      await fs.copyFile(fuente, copia, fs.constants.COPYFILE_EXCL);
      const [original, copiado] = await Promise.all([hashArchivo(fuente), hashArchivo(copia)]);
      if (!crypto.timingSafeEqual(original, copiado)) {
        throw new Error(`No se pudo verificar el archivo: ${fuente}`);
      }
    } else {
      throw new Error(`No se admiten enlaces ni archivos especiales en uploads: ${fuente}`);
    }
  }
}

async function verificarBaseYArchivos(baseDatos, uploads) {
  const db = await abrirBase(baseDatos);
  try {
    const integridad = await consultar(db, 'PRAGMA integrity_check');
    if (integridad.length !== 1 || integridad[0].integrity_check !== 'ok') {
      throw new Error('La base de datos respaldada no superó la verificación de integridad.');
    }

    const polizas = await consultar(db, "SELECT archivoPdf AS archivo FROM polizas WHERE archivoPdf IS NOT NULL AND archivoPdf != ''");
    const pendientes = await consultar(db, "SELECT archivo FROM cargas_pendientes WHERE archivo IS NOT NULL AND archivo != ''");
    for (const { archivo } of polizas) {
      const prefijo = '/uploads/polizas/';
      if (!archivo.startsWith(prefijo)) throw new Error(`Ruta de PDF inválida en la base: ${archivo}`);
      const nombre = archivo.slice(prefijo.length);
      if (!nombre || path.basename(nombre) !== nombre || nombre.includes('\\')) {
        throw new Error(`Ruta de PDF inválida en la base: ${archivo}`);
      }
      if (!(await fs.stat(path.join(uploads, 'polizas', nombre))).isFile()) {
        throw new Error(`El PDF no es un archivo: ${nombre}`);
      }
    }
    for (const { archivo } of pendientes) {
      if (path.basename(archivo) !== archivo || archivo.includes('\\')) {
        throw new Error(`Ruta de carga inválida en la base: ${archivo}`);
      }
      if (!(await fs.stat(path.join(uploads, 'pendientes', archivo))).isFile()) {
        throw new Error(`La carga no es un archivo: ${archivo}`);
      }
    }
  } finally {
    await cerrarBase(db);
  }
}

async function respaldar({ baseDatos, uploads, destino }) {
  const baseReal = await fs.realpath(baseDatos);
  const uploadsReal = await fs.realpath(uploads);
  const destinoReal = await fs.realpath(destino);
  if (!(await fs.stat(baseReal)).isFile()) throw new Error('La base de datos no es un archivo.');
  if (!(await fs.stat(uploadsReal)).isDirectory()) throw new Error('Uploads no es una carpeta.');
  if (!(await fs.stat(destinoReal)).isDirectory()) throw new Error('El destino no es una carpeta.');
  if (dentroDe(destinoReal, uploadsReal)) throw new Error('El destino no puede estar dentro de uploads.');

  const parcial = await fs.mkdtemp(path.join(destinoReal, '.respaldo-parcial-'));
  try {
    const copiaBase = path.join(parcial, 'polizas.db');
    const db = await abrirBase(baseReal);
    try {
      await ejecutar(db, 'VACUUM INTO ?', [copiaBase]);
    } finally {
      await cerrarBase(db);
    }
    const copiaUploads = path.join(parcial, 'uploads');
    await copiarArchivos(uploadsReal, copiaUploads);
    await verificarBaseYArchivos(copiaBase, copiaUploads);

    const nombre = `respaldo-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}`;
    const terminado = path.join(destinoReal, nombre);
    await fs.rename(parcial, terminado);
    return terminado;
  } catch (error) {
    try {
      await fs.rm(parcial, { recursive: true, force: true });
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Falló el respaldo y no se pudo eliminar la copia parcial: ${parcial}`);
    }
    throw error;
  }
}

async function main() {
  const [destino, confirmacion, ...otros] = process.argv.slice(2);
  if (!destino || confirmacion !== '--confirmar-detenido' || otros.length) {
    throw new Error('Uso: npm run respaldo -- "RUTA_DESTINO" --confirmar-detenido. Detené la aplicación y asegurate de que nadie modifique la base ni los archivos durante la copia.');
  }
  const raiz = path.join(__dirname, '..');
  const resultado = await respaldar({
    baseDatos: path.resolve(process.env.DB_STORAGE || path.join(raiz, 'database', 'polizas.db')),
    uploads: path.join(raiz, 'uploads'),
    destino
  });
  console.log(`Respaldo verificado creado en: ${resultado}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Error al crear el respaldo:', error);
    process.exitCode = 1;
  });
}

module.exports = { respaldar };
