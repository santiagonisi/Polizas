process.env.DB_STORAGE = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const express = require('express');
const { sequelize, initModels, Usuario } = require('../models');
const controller = require('../controllers/usuarioController');
const authController = require('../controllers/authController');
const { requireAdmin } = require('../middleware/auth');
const usuarioRoutes = require('../routes/usuarioRoutes');

const clave = 'clave-inicial-de-prueba';

test.before(async () => {
  await initModels();
  await Usuario.create({
    nombre: 'Admin', email: 'admin@ejemplo.test', rol: 'admin', estado: 'Activo',
    password: await bcrypt.hash(clave, 4)
  });
});
test.after(() => sequelize.close());

function respuesta() {
  return { redirect: () => {} };
}

test('crea operadores, valida claves y evita correos duplicados sin distinguir mayúsculas', async () => {
  const body = {
    nombre: 'Operador', email: 'OPERADOR@ejemplo.test', rol: 'usuario', estado: 'Activo',
    password: clave, confirmacion: clave
  };
  const req = { body, session: {} };
  await controller.crear(req, respuesta());
  assert.equal(req.session.flash.type, 'success');
  const operador = await Usuario.findOne({ where: { email: 'operador@ejemplo.test' } });
  assert.equal(operador.rol, 'usuario');
  assert.equal(await bcrypt.compare(clave, operador.password), true);

  await controller.crear(req, respuesta());
  assert.match(req.session.flash.msg, /Ya existe/);
  assert.equal(await Usuario.count(), 2);

  await controller.crear({ body: { ...body, email: 'nuevo@ejemplo.test', password: 'corta', confirmacion: 'corta' }, session: {} }, respuesta());
  assert.equal(await Usuario.count(), 2);
});

test('impide quitar o desactivar al último administrador activo', async () => {
  const admin = await Usuario.findOne({ where: { email: 'admin@ejemplo.test' } });
  for (const cambios of [{ rol: 'usuario', estado: 'Activo' }, { rol: 'admin', estado: 'Inactivo' }]) {
    const req = {
      params: { id: admin.id }, session: {},
      body: { nombre: admin.nombre, email: admin.email, ...cambios, password: '', confirmacion: '' }
    };
    await controller.actualizar(req, respuesta());
    assert.match(req.session.flash.msg, /al menos un administrador activo/);
    await admin.reload();
    assert.equal(admin.rol, 'admin');
    assert.equal(admin.estado, 'Activo');
  }
});

test('permite cambiar el rol si otro administrador permanece activo', async () => {
  const nuevo = {
    body: { nombre: 'Otro admin', email: 'otro@ejemplo.test', rol: 'admin', estado: 'Activo', password: clave, confirmacion: clave },
    session: {}
  };
  await controller.crear(nuevo, respuesta());
  assert.equal(nuevo.session.flash.type, 'success');
  const admin = await Usuario.findOne({ where: { email: 'admin@ejemplo.test' } });
  const req = {
    params: { id: admin.id }, session: {},
    body: { nombre: admin.nombre, email: admin.email, rol: 'usuario', estado: 'Activo', password: '', confirmacion: '' }
  };
  await controller.actualizar(req, respuesta());
  assert.equal(req.session.flash.type, 'success');
  await admin.reload();
  assert.equal(admin.rol, 'usuario');
  assert.equal(await Usuario.count({ where: { rol: 'admin', estado: 'Activo' } }), 1);
});

test('el usuario cambia su clave solo si conoce la actual', async () => {
  const usuario = await Usuario.findOne({ where: { email: 'operador@ejemplo.test' } });
  const anterior = usuario.password;
  const req = {
    session: { usuario: { id: usuario.id }, authPasswordHash: anterior },
    body: { actual: 'incorrecta', password: 'nueva-clave-de-prueba', confirmacion: 'nueva-clave-de-prueba' }
  };
  await authController.cambiarClave(req, respuesta());
  assert.match(req.session.flash.msg, /incorrecta/);
  await usuario.reload();
  assert.equal(usuario.password, anterior);

  req.body.actual = clave;
  await authController.cambiarClave(req, respuesta());
  await usuario.reload();
  assert.equal(await bcrypt.compare('nueva-clave-de-prueba', usuario.password), true);
  assert.equal(req.session.authPasswordHash, usuario.password);
});

test('la administración de usuarios rechaza solicitudes de operadores', async (t) => {
  const app = express();
  app.use((req, res, next) => { req.session = { usuario: { rol: 'usuario' } }; next(); });
  app.use('/usuarios', requireAdmin, usuarioRoutes);
  const server = await new Promise((resolve) => {
    const instancia = app.listen(0, '127.0.0.1', () => resolve(instancia));
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/usuarios`, { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/');
});
