const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const ejs = require('ejs');

const modulos = [
  { ruta: 'polizas', controller: require('../controllers/polizaController') },
  { ruta: 'obras', controller: require('../controllers/obraController') },
  { ruta: 'aseguradoras', controller: require('../controllers/aseguradoraController') }
];

test('solo el administrador puede eliminar y el operador conserva la edición', async (t) => {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    req.session = { usuario: { rol: req.get('x-rol') }, csrfToken: 'token-de-prueba' };
    next();
  });
  for (const modulo of modulos) {
    const eliminar = modulo.controller.eliminar;
    const actualizar = modulo.controller.actualizar;
    modulo.controller.eliminar = (req, res) => res.sendStatus(204);
    modulo.controller.actualizar = (req, res) => res.sendStatus(204);
    try {
      app.use(`/${modulo.ruta}`, require(`../routes/${modulo.ruta === 'polizas' ? 'poliza' : modulo.ruta === 'obras' ? 'obra' : 'aseguradora'}Routes`));
    } finally {
      modulo.controller.eliminar = eliminar;
      modulo.controller.actualizar = actualizar;
    }
  }
  const server = await new Promise((resolve) => {
    const instancia = app.listen(0, '127.0.0.1', () => resolve(instancia));
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const url = `http://127.0.0.1:${server.address().port}`;
  for (const { ruta } of modulos) {
    const solicitud = (rol, sufijo) => fetch(`${url}/${ruta}/1${sufijo}`, {
      method: 'POST', headers: { 'x-rol': rol, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _csrf: 'token-de-prueba' }), redirect: 'manual'
    });
    const denegada = await solicitud('usuario', '/eliminar');
    assert.equal(denegada.status, 302, ruta);
    assert.equal(denegada.headers.get('location'), '/', ruta);
    assert.equal((await solicitud('admin', '/eliminar')).status, 204, ruta);
    assert.equal((await solicitud('usuario', '')).status, 204, ruta);
  }
});

test('los botones de eliminación solo aparecen para administradores', async () => {
  const vistas = [
    { archivo: 'polizas', datos: { polizas: [{ id: 1, numero: '123', estado: 'Vigente' }], estadoPoliza: (p) => p.estado, total: 1, page: 1, totalPages: 1, search: '' }, accion: '/polizas/1/eliminar' },
    { archivo: 'obras', datos: { obras: [{ id: 1 }], total: 1, page: 1, totalPages: 1 }, accion: '/obras/1/eliminar' },
    { archivo: 'aseguradoras', datos: { aseguradoras: [{ id: 1 }], reglas: () => ({}), page: 1, totalPages: 1 }, accion: '/aseguradoras/1/eliminar' }
  ];
  for (const vista of vistas) {
    const plantilla = await fs.readFile(path.join(__dirname, '..', 'views', vista.archivo, 'index.ejs'), 'utf8');
    const renderizar = (rol) => ejs.render(plantilla, { ...vista.datos, usuario: { rol }, csrfToken: 'token-de-prueba' });
    assert.ok(renderizar('admin').includes(vista.accion), vista.archivo);
    assert.ok(!renderizar('usuario').includes(vista.accion), vista.archivo);
  }
});
