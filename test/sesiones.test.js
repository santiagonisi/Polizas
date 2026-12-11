const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { Usuario } = require('../models');
const { requireAuth } = require('../middleware/auth');
const authController = require('../controllers/authController');

test('actualiza el rol de una sesión antes de autorizar la solicitud', async (t) => {
  t.mock.method(Usuario, 'findByPk', async () => ({
    id: 1, nombre: 'Operador', email: 'usuario@ejemplo.test', rol: 'usuario', estado: 'Activo', password: 'hash'
  }));
  const req = { session: { usuario: { id: 1, rol: 'admin' }, authPasswordHash: 'hash' } };
  const res = { locals: {} };
  let continuada = false;
  await requireAuth(req, res, () => { continuada = true; });
  assert.equal(continuada, true);
  assert.equal(req.session.usuario.rol, 'usuario');
  assert.equal(res.locals.usuario.rol, 'usuario');
});

test('invalida la sesión si se desactiva la cuenta o cambia su clave', async (t) => {
  let usuario = { estado: 'Inactivo', password: 'hash' };
  t.mock.method(Usuario, 'findByPk', async () => usuario);
  for (const cuenta of [usuario, { estado: 'Activo', password: 'hash-nuevo' }, null]) {
    usuario = cuenta;
    let destruida = false;
    let redireccion;
    const req = { session: {
      usuario: { id: 1 }, authPasswordHash: 'hash',
      destroy: (callback) => { destruida = true; callback(); }
    } };
    await requireAuth(req, { locals: {}, redirect: (url) => { redireccion = url; } }, () => assert.fail('No debe autorizar'));
    assert.equal(destruida, true);
    assert.equal(redireccion, '/auth/login');
  }
});

test('regenera la sesión después de validar las credenciales', async (t) => {
  const usuario = { id: 1, nombre: 'Admin', email: 'admin@ejemplo.test', rol: 'admin', password: 'hash' };
  t.mock.method(Usuario, 'findOne', async () => usuario);
  t.mock.method(bcrypt, 'compare', async () => true);
  let regenerada = false;
  const req = { body: { email: usuario.email, password: 'clave-de-prueba' }, session: {} };
  req.session.regenerate = (callback) => {
    regenerada = true;
    req.session = {};
    callback();
  };
  let redireccion;
  await authController.login(req, { redirect: (url) => { redireccion = url; } }, (error) => { throw error; });
  assert.equal(regenerada, true);
  assert.equal(req.session.usuario.id, 1);
  assert.equal(req.session.authPasswordHash, 'hash');
  assert.equal(redireccion, '/');
});
