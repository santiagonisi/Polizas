const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { crearSubidaPdf } = require('../middleware/upload');
const controller = require('../controllers/polizaController');
const { Poliza } = require('../models');
const { protegerCsrf } = require('../middleware/csrf');

async function servidor(t) {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-upload-test-'));
  t.after(() => fs.rm(directorio, { recursive: true, force: true }));
  const app = express();
  app.use((req, res, next) => { req.session = { csrfToken: 'token-de-prueba' }; next(); });
  app.use(protegerCsrf);
  app.post('/polizas', crearSubidaPdf(directorio), (req, res) => res.json({ filename: req.file && req.file.filename }));
  app.use((error, req, res, next) => res.status(500).send(error.message));
  const server = await new Promise((resolve) => {
    const instancia = app.listen(0, '127.0.0.1', () => resolve(instancia));
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return { directorio, url: `http://127.0.0.1:${server.address().port}/polizas` };
}

function enviar(url, contenido, tipo = 'application/pdf', token = 'token-de-prueba') {
  const form = new FormData();
  if (token) form.append('_csrf', token);
  form.append('archivoPdf', new Blob([contenido], { type: tipo }), 'archivo.pdf');
  return fetch(url, { method: 'POST', body: form, redirect: 'manual' });
}

test('guarda PDF válidos con nombres únicos', async (t) => {
  const { directorio, url } = await servidor(t);
  const [a, b] = await Promise.all([enviar(url, '%PDF-prueba'), enviar(url, '%PDF-prueba')]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  const primero = (await a.json()).filename;
  const segundo = (await b.json()).filename;
  assert.notEqual(primero, segundo);
  assert.match(primero, /^[a-f0-9-]+\.pdf$/);
  assert.equal(await fs.readFile(path.join(directorio, primero), 'utf8'), '%PDF-prueba');
});

test('rechaza archivos con firma o tipo incorrecto y archivos mayores de 10 MB', async (t) => {
  const { directorio, url } = await servidor(t);
  for (const [contenido, tipo] of [
    ['no es un PDF', 'application/pdf'],
    ['%PDF-prueba', 'text/plain'],
    [Buffer.alloc(10 * 1024 * 1024 + 1), 'application/pdf']
  ]) {
    const respuesta = await enviar(url, contenido, tipo);
    assert.equal(respuesta.status, 302);
    assert.equal(respuesta.headers.get('location'), '/polizas/nueva');
  }
  assert.deepEqual(await fs.readdir(directorio), []);
});

test('no guarda archivos si falta el token de seguridad', async (t) => {
  const { directorio, url } = await servidor(t);
  const respuesta = await enviar(url, '%PDF-prueba', 'application/pdf', null);
  assert.equal(respuesta.status, 403);
  assert.deepEqual(await fs.readdir(directorio), []);
});

test('retira el PDF recién subido si la póliza a editar no existe', async (t) => {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-update-test-'));
  t.after(() => fs.rm(directorio, { recursive: true, force: true }));
  const archivo = path.join(directorio, 'nuevo.pdf');
  await fs.writeFile(archivo, '%PDF-prueba');
  const original = Poliza.findByPk;
  Poliza.findByPk = async () => null;
  t.after(() => { Poliza.findByPk = original; });
  const req = { params: { id: '1' }, session: {}, file: { path: archivo } };
  req.body = {};
  t.mock.method(Poliza.sequelize, 'transaction', async (callback) => callback({}));
  let destino;
  await controller.actualizar(req, { redirect: (url) => { destino = url; } });
  assert.equal(destino, '/polizas');
  assert.match(req.session.flash.msg, /no existe/);
  await assert.rejects(fs.stat(archivo), { code: 'ENOENT' });
});

test('si falla la edición retira el archivo nuevo y conserva el anterior', async (t) => {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-update-test-'));
  t.after(() => fs.rm(directorio, { recursive: true, force: true }));
  const anterior = path.join(directorio, 'anterior.pdf');
  const nuevo = path.join(directorio, 'nuevo.pdf');
  await fs.writeFile(anterior, '%PDF-anterior');
  await fs.writeFile(nuevo, '%PDF-nuevo');
  t.mock.method(Poliza, 'findByPk', async () => ({ update: async () => { throw new Error('Error de prueba'); } }));
  t.mock.method(Poliza.sequelize, 'transaction', async (callback) => callback({}));
  t.mock.method(console, 'error', () => {});
  const req = { params: { id: '1' }, session: {}, body: { fechaEmision: '2026-01-01', monto: '1' }, file: { path: nuevo, filename: 'nuevo.pdf' } };
  await controller.actualizar(req, { redirect: () => {} });
  assert.equal(req.session.flash.type, 'danger');
  await assert.rejects(fs.stat(nuevo), { code: 'ENOENT' });
  assert.equal(await fs.readFile(anterior, 'utf8'), '%PDF-anterior');
});
