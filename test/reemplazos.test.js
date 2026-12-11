process.env.DB_STORAGE = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sequelize, initModels, Obra, Aseguradora, Poliza } = require('../models');
const controller = require('../controllers/polizaController');

let obra;
let otraObra;
let aseguradora;
let anterior;
let intermedia;
let sucesora;

test.before(async () => {
  await initModels();
  obra = await Obra.create({ nombre: 'Obra uno', comitente: 'Comitente' });
  otraObra = await Obra.create({ nombre: 'Obra dos', comitente: 'Comitente' });
  aseguradora = await Aseguradora.create({ razonSocial: 'Aseguradora' });
  const crear = (numero, tipo, reemplazaAId) => Poliza.create({
    numero, tipo, reemplazaAId, obraId: obra.id, aseguradoraId: aseguradora.id,
    monto: 100, moneda: 'ARS', fechaEmision: '2026-01-01', estado: 'Vigente'
  });
  anterior = await crear('A', 'Mantenimiento de Oferta', null);
  intermedia = await crear('B', 'Cumplimiento de Contrato', anterior.id);
  sucesora = await crear('C', 'Fondo de Reparo', intermedia.id);
});
test.after(() => sequelize.close());

function solicitud(poliza, cambios) {
  return {
    params: { id: poliza.id }, session: {},
    body: {
      numero: poliza.numero, tipo: poliza.tipo, obraId: poliza.obraId,
      aseguradoraId: poliza.aseguradoraId, monto: poliza.monto, moneda: poliza.moneda,
      fechaEmision: poliza.fechaEmision, fechaVencimiento: poliza.fechaVencimiento,
      estado: poliza.estado, ...cambios
    }
  };
}

test('impide mover una póliza relacionada a otra obra', async (t) => {
  t.mock.method(console, 'error', () => {});
  const req = solicitud(intermedia, { obraId: otraObra.id });
  let destino;
  await controller.actualizar(req, { redirect: (url) => { destino = url; } });
  assert.match(req.session.flash.msg, /misma obra/);
  assert.equal(destino, `/polizas/${intermedia.id}/editar`);
  await intermedia.reload();
  assert.equal(intermedia.obraId, obra.id);
});

test('impide cambios de etapa incompatibles con una sucesora', async (t) => {
  t.mock.method(console, 'error', () => {});
  const req = solicitud(intermedia, { tipo: 'Fondo de Reparo' });
  await controller.actualizar(req, { redirect: () => {} });
  assert.match(req.session.flash.msg, /etapa anterior/);
  await intermedia.reload();
  assert.equal(intermedia.tipo, 'Cumplimiento de Contrato');
});

test('permite cambiar la etapa cuando las relaciones siguen siendo válidas', async () => {
  const salto = await Poliza.create({
    numero: 'D', tipo: 'Fondo de Reparo', reemplazaAId: anterior.id,
    obraId: obra.id, aseguradoraId: aseguradora.id, monto: 100,
    moneda: 'ARS', fechaEmision: '2026-01-01', estado: 'Vigente'
  });
  const req = solicitud(salto, { tipo: 'Cumplimiento de Contrato' });
  await controller.actualizar(req, { redirect: () => {} });
  assert.equal(req.session.flash.type, 'success');
  await salto.reload();
  assert.equal(salto.tipo, 'Cumplimiento de Contrato');
});

test('no impide editar otros datos de pólizas relacionadas', async () => {
  const req = solicitud(sucesora, { numero: 'C-editada' });
  await controller.actualizar(req, { redirect: () => {} });
  assert.equal(req.session.flash.type, 'success');
  await sucesora.reload();
  assert.equal(sucesora.numero, 'C-editada');
});
