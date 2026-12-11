const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sqlite3 = require('sqlite3');
const { respaldar } = require('../scripts/respaldo');

function abrir(archivo) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(archivo, (error) => error ? reject(error) : resolve(db));
  });
}

function ejecutar(db, sql) {
  return new Promise((resolve, reject) => db.exec(sql, (error) => error ? reject(error) : resolve()));
}

function consultar(db, sql) {
  return new Promise((resolve, reject) => db.all(sql, (error, rows) => error ? reject(error) : resolve(rows)));
}

function cerrar(db) {
  return new Promise((resolve, reject) => db.close((error) => error ? reject(error) : resolve()));
}

async function preparar(t) {
  const raiz = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-respaldo-test-'));
  t.after(() => fs.rm(raiz, { recursive: true, force: true }));
  const uploads = path.join(raiz, 'uploads');
  const destino = path.join(raiz, 'destino');
  const baseDatos = path.join(raiz, 'original.db');
  await fs.mkdir(path.join(uploads, 'polizas'), { recursive: true });
  await fs.mkdir(path.join(uploads, 'pendientes'));
  await fs.mkdir(destino);
  await fs.writeFile(path.join(uploads, 'polizas', 'poliza.pdf'), 'PDF de prueba');
  await fs.writeFile(path.join(uploads, 'pendientes', 'planilla.xlsx'), 'Planilla de prueba');
  const db = await abrir(baseDatos);
  try {
    await ejecutar(db, `
      CREATE TABLE polizas (numero TEXT, archivoPdf TEXT);
      CREATE TABLE cargas_pendientes (archivo TEXT);
      INSERT INTO polizas VALUES ('123', '/uploads/polizas/poliza.pdf');
      INSERT INTO cargas_pendientes VALUES ('planilla.xlsx');
    `);
  } finally {
    await cerrar(db);
  }
  return { raiz, baseDatos, uploads, destino };
}

test('respalda y permite restaurar la base y los archivos juntos', async (t) => {
  const datos = await preparar(t);
  const copia = await respaldar(datos);
  const restauracion = path.join(datos.raiz, 'restauracion');
  await fs.mkdir(restauracion);
  await fs.copyFile(path.join(copia, 'polizas.db'), path.join(restauracion, 'polizas.db'));
  await fs.cp(path.join(copia, 'uploads'), path.join(restauracion, 'uploads'), { recursive: true });
  const db = await abrir(path.join(restauracion, 'polizas.db'));
  try {
    assert.deepEqual(await consultar(db, 'SELECT numero, archivoPdf FROM polizas'), [
      { numero: '123', archivoPdf: '/uploads/polizas/poliza.pdf' }
    ]);
  } finally {
    await cerrar(db);
  }
  assert.equal(await fs.readFile(path.join(restauracion, 'uploads', 'polizas', 'poliza.pdf'), 'utf8'), 'PDF de prueba');
  assert.equal(await fs.readFile(path.join(restauracion, 'uploads', 'pendientes', 'planilla.xlsx'), 'utf8'), 'Planilla de prueba');
});

test('falla y elimina la copia parcial si falta un archivo referenciado', async (t) => {
  const datos = await preparar(t);
  await fs.unlink(path.join(datos.uploads, 'polizas', 'poliza.pdf'));
  await assert.rejects(respaldar(datos), /poliza\.pdf/);
  assert.deepEqual(await fs.readdir(datos.destino), []);
});

test('rechaza un destino dentro de la carpeta de archivos', async (t) => {
  const datos = await preparar(t);
  await assert.rejects(respaldar({ ...datos, destino: datos.uploads }), /dentro de uploads/);
});

test('no reemplaza el destino por otra ubicación si no está disponible', async (t) => {
  const datos = await preparar(t);
  await assert.rejects(respaldar({ ...datos, destino: path.join(datos.raiz, 'dispositivo-desconectado') }), { code: 'ENOENT' });
  assert.deepEqual(await fs.readdir(datos.destino), []);
});
