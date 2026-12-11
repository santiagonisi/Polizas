process.env.DB_STORAGE = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sequelize, initModels, Obra, Aseguradora, Poliza, CargaPendiente } = require('../models');
const polizas = require('../controllers/polizaController');
const cargas = require('../controllers/cargasController');
const { erroresFechas } = require('../services/fechasPoliza');

let datos;
test.before(async () => {
  await initModels();
  const obra = await Obra.create({ nombre: 'Obra', comitente: 'Comitente' });
  const aseguradora = await Aseguradora.create({ razonSocial: 'Aseguradora' });
  datos = {
    numero: '123', tipo: 'Impugnación', obraId: obra.id, aseguradoraId: aseguradora.id,
    monto: 100, moneda: 'ARS', fechaEmision: '2026-03-10', fechaVencimiento: '2026-03-09',
    estado: 'Vigente'
  };
});
test.after(() => sequelize.close());
const respuesta = { redirect: () => {} };

test('compara fechas válidas y admite vencimiento igual o no informado', () => {
  assert.match(erroresFechas('2026-03-10', '2026-03-09').join(' '), /anterior/);
  assert.deepEqual(erroresFechas('2026-03-10', '2026-03-10'), []);
  assert.deepEqual(erroresFechas('2026-03-10', null), []);
  assert.match(erroresFechas('2026-02-30', '').join(' '), /emisión/);
  assert.match(erroresFechas('2026-03-10', 0).join(' '), /vencimiento/);
});

test('el alta manual rechaza fechas invertidas y permite fechas iguales', async (t) => {
  t.mock.method(console, 'error', () => {});
  const req = { body: { ...datos }, session: {} };
  await polizas.crear(req, respuesta);
  assert.match(req.session.flash.msg, /anterior/);
  assert.equal(await Poliza.count(), 0);
  req.body.fechaVencimiento = req.body.fechaEmision;
  await polizas.crear(req, respuesta);
  assert.equal(req.session.flash.type, 'success');
  assert.equal(await Poliza.count(), 1);
});

test('la edición manual no guarda fechas invertidas', async (t) => {
  t.mock.method(console, 'error', () => {});
  const poliza = await Poliza.findOne({ where: { numero: datos.numero } });
  const req = { params: { id: poliza.id }, body: { ...datos }, session: {} };
  await polizas.actualizar(req, respuesta);
  assert.match(req.session.flash.msg, /anterior/);
  await poliza.reload();
  assert.equal(poliza.fechaVencimiento, datos.fechaEmision);
});

test('la carga asistida no guarda ni confirma fechas invertidas', async () => {
  const valores = { ...datos, numero: '456' };
  const carga = await CargaPendiente.create({
    tipoCarga: 'Excel', nombreOriginal: 'prueba.xlsx', estado: 'Datos extraídos', datos: JSON.stringify(valores)
  });
  const req = { params: { id: carga.id }, body: valores, session: {} };
  await cargas.actualizar(req, respuesta);
  assert.match(req.session.flash.msg, /anterior/);
  await cargas.confirmar(req, respuesta);
  assert.match(req.session.flash.msg, /anterior/);
  await carga.reload();
  assert.equal(carga.estado, 'Datos extraídos');
  assert.equal(await Poliza.count({ where: { numero: '456' } }), 0);
});
