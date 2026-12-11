process.env.DB_STORAGE = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const ejs = require('ejs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { sequelize, initModels, Obra, Aseguradora, Poliza, CargaPendiente } = require('../models');
const polizas = require('../controllers/polizaController');
const cargas = require('../controllers/cargasController');
const cargaService = require('../services/cargaService');

let datos;
test.before(async () => {
  await initModels();
  const obra = await Obra.create({ nombre: 'Obra', comitente: 'Comitente' });
  const aseguradora = await Aseguradora.create({ razonSocial: 'Aseguradora' });
  datos = {
    numero: 'manual', tipo: 'Impugnación', obraId: obra.id, aseguradoraId: aseguradora.id,
    monto: '0', moneda: 'ARS', fechaEmision: '2026-01-01', fechaVencimiento: null
  };
});
test.after(() => sequelize.close());
const respuesta = { redirect: () => {} };

test('el alta manual acepta cero y rechaza monto vacío o negativo', async (t) => {
  t.mock.method(console, 'error', () => {});
  const req = { body: { ...datos }, session: {} };
  await polizas.crear(req, respuesta);
  assert.equal(req.session.flash.type, 'success');
  assert.equal((await Poliza.findOne({ where: { numero: 'manual' } })).monto, 0);
  for (const monto of ['', '-1']) {
    req.body = { ...datos, numero: `invalido-${monto}`, monto };
    await polizas.crear(req, respuesta);
    assert.match(req.session.flash.msg, /monto/i);
  }
  assert.equal(await Poliza.count(), 1);
});

test('la carga asistida permite guardar y confirmar cero, pero no un valor vacío', async () => {
  const valores = { ...datos, numero: 'asistida' };
  const carga = await CargaPendiente.create({
    tipoCarga: 'Excel', nombreOriginal: 'prueba.xlsx', estado: 'Datos extraídos', datos: JSON.stringify(valores)
  });
  const req = { params: { id: carga.id }, body: { ...valores, monto: '' }, session: {} };
  await cargas.actualizar(req, respuesta);
  assert.match(req.session.flash.msg, /monto/i);
  req.body.monto = '0';
  await cargas.actualizar(req, respuesta);
  assert.equal(req.session.flash.type, 'success');
  await cargas.confirmar(req, respuesta);
  assert.equal(req.session.flash.type, 'success');
  assert.equal((await Poliza.findOne({ where: { numero: 'asistida' } })).monto, 0);
});

test('la importación Excel distingue cero de un monto vacío', async () => {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Polizas');
  hoja.addRow(['Número de póliza', 'Tipo', 'Obra', 'Aseguradora', 'Monto', 'Moneda', 'Fecha de emisión']);
  hoja.addRow(['excel-cero', 'Impugnación', 'Obra', 'Aseguradora', 0, 'ARS', '2026-01-01']);
  hoja.addRow(['excel-vacio', 'Impugnación', 'Obra', 'Aseguradora', '', 'ARS', '2026-01-01']);
  const filas = await cargaService.leerExcel(await libro.xlsx.writeBuffer(),
    [{ id: datos.obraId, nombre: 'Obra' }], [{ id: datos.aseguradoraId, razonSocial: 'Aseguradora' }]);
  assert.equal(filas[0].valores.monto, 0);
  assert.ok(!filas[0].errores.some((error) => /monto/i.test(error)));
  assert.ok(filas[1].errores.some((error) => /monto/i.test(error)));
});

test('la pantalla de revisión muestra el monto cero', async () => {
  const plantilla = await fs.readFile(path.join(__dirname, '..', 'views', 'cargas', 'revisar.ejs'), 'utf8');
  const html = ejs.render(plantilla, {
    carga: { id: 1, tipoCarga: 'Excel', estado: 'Datos extraídos', nombreOriginal: 'prueba.xlsx' },
    datos: { ...datos, monto: 0 }, errores: [], obras: [], aseguradoras: [], tiposPoliza: [],
    csrfToken: 'token-de-prueba'
  });
  assert.match(html, /name="monto" value="0"/);
});
