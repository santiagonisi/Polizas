process.env.DB_STORAGE = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { sequelize, initModels, Obra, Aseguradora, Poliza, CargaPendiente } = require('../models');
const controller = require('../controllers/cargasController');
const { copiarPdf } = require('../services/archivosService');

let datos;
test.before(async () => {
  await initModels();
  const obra = await Obra.create({ nombre: 'Obra', comitente: 'Comitente' });
  const aseguradora = await Aseguradora.create({ razonSocial: 'Aseguradora' });
  datos = {
    numero: '123', tipo: 'Impugnación', obraId: obra.id, aseguradoraId: aseguradora.id,
    monto: 100, moneda: 'ARS', fechaEmision: '2026-01-01', fechaVencimiento: null
  };
});
test.after(() => sequelize.close());
const respuesta = { redirect: () => {} };

async function nuevaCarga(numero) {
  return CargaPendiente.create({
    tipoCarga: 'Excel', nombreOriginal: 'prueba.xlsx', estado: 'Datos extraídos',
    datos: JSON.stringify({ ...datos, numero })
  });
}

test('una revisión antigua no revierte una carga ya confirmada', async (t) => {
  const carga = await nuevaCarga('revision');
  const buscar = CargaPendiente.findByPk.bind(CargaPendiente);
  t.mock.method(CargaPendiente, 'findByPk', async (...args) => {
    const anterior = await buscar(...args);
    await CargaPendiente.update({ estado: 'Confirmada' }, { where: { id: carga.id } });
    return anterior;
  });
  const req = { params: { id: carga.id }, body: { ...datos, numero: 'revision' }, session: {} };
  await controller.actualizar(req, respuesta);
  assert.match(req.session.flash.msg, /cambió/);
  await carga.reload();
  assert.equal(carga.estado, 'Confirmada');
});

test('una confirmación antigua no crea una póliza ni modifica una carga ya confirmada', async (t) => {
  const carga = await nuevaCarga('confirmacion');
  const buscar = CargaPendiente.findByPk.bind(CargaPendiente);
  t.mock.method(CargaPendiente, 'findByPk', async (...args) => {
    const anterior = await buscar(...args);
    await CargaPendiente.update({ estado: 'Confirmada' }, { where: { id: carga.id } });
    return anterior;
  });
  const req = { params: { id: carga.id }, session: {} };
  await controller.confirmar(req, respuesta);
  assert.match(req.session.flash.msg, /cambió/);
  await carga.reload();
  assert.equal(carga.estado, 'Confirmada');
  assert.equal(await Poliza.count({ where: { numero: 'confirmacion' } }), 0);
});

test('confirma una carga una sola vez y no permite rechazarla después', async () => {
  const carga = await nuevaCarga('valida');
  const req = { params: { id: carga.id }, session: {} };
  await controller.confirmar(req, respuesta);
  assert.equal(req.session.flash.type, 'success');
  await controller.rechazar(req, respuesta);
  assert.equal(req.session.flash.type, 'warning');
  await carga.reload();
  assert.equal(carga.estado, 'Confirmada');
  assert.equal(await Poliza.count({ where: { numero: 'valida' } }), 1);
});

test('no revierte una confirmación si falla la respuesta después de guardar', async () => {
  const carga = await nuevaCarga('respuesta');
  const req = { params: { id: carga.id }, session: {} };
  let error;
  await controller.confirmar(req, { redirect: () => { throw new Error('Error de respuesta'); } }, (e) => { error = e; });
  assert.match(error.message, /respuesta/);
  await carga.reload();
  assert.equal(carga.estado, 'Confirmada');
  assert.equal(await Poliza.count({ where: { numero: 'respuesta' } }), 1);
});

test('las copias de un mismo PDF son independientes entre intentos', async (t) => {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-copias-test-'));
  t.after(() => fs.rm(directorio, { recursive: true, force: true }));
  const original = path.join(directorio, 'original.pdf');
  await fs.writeFile(original, '%PDF-prueba');
  const destino = path.join(directorio, 'destino');
  const [a, b] = await Promise.all([copiarPdf(original, destino), copiarPdf(original, destino)]);
  assert.notEqual(a.nombre, b.nombre);
  await fs.unlink(a.destino);
  assert.equal(await fs.readFile(b.destino, 'utf8'), '%PDF-prueba');
  assert.equal(await fs.readFile(original, 'utf8'), '%PDF-prueba');
});
