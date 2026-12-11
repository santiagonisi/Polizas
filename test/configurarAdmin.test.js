const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { establecerClaveAdmin } = require('../scripts/configurar-admin');

function modelos(cuentas = []) {
  const usuarios = cuentas.map((cuenta) => ({
    ...cuenta,
    async update(cambios) { Object.assign(this, cambios); }
  }));
  const usuarioModel = {
    async findOne({ where }) { return usuarios.find((u) => u.email === where.email) || null; },
    async count() { return usuarios.filter((u) => u.rol === 'admin' && u.estado === 'Activo').length; },
    async create(cuenta) { usuarios.push(cuenta); }
  };
  return { usuarios, usuarioModel, database: { transaction: (callback) => callback({}) } };
}

test('crea el primer administrador con clave protegida', async () => {
  const datos = modelos();
  const password = 'clave-de-prueba-123';
  const resultado = await establecerClaveAdmin({ ...datos, email: 'ADMIN@ejemplo.test', password });
  assert.equal(resultado, 'creada');
  assert.equal(datos.usuarios[0].email, 'admin@ejemplo.test');
  assert.equal(datos.usuarios[0].rol, 'admin');
  assert.notEqual(datos.usuarios[0].password, password);
  assert.equal(await bcrypt.compare(password, datos.usuarios[0].password), true);
});

test('actualiza la clave de un administrador existente', async () => {
  const datos = modelos([{ email: 'admin@ejemplo.test', rol: 'admin', estado: 'Activo', password: 'anterior' }]);
  const password = 'otra-clave-de-prueba';
  assert.equal(await establecerClaveAdmin({ ...datos, email: 'admin@ejemplo.test', password }), 'actualizada');
  assert.equal(await bcrypt.compare(password, datos.usuarios[0].password), true);
});

test('no convierte operadores ni crea otro administrador cuando ya hay uno activo', async () => {
  const datos = modelos([
    { email: 'admin@ejemplo.test', rol: 'admin', estado: 'Activo' },
    { email: 'operador@ejemplo.test', rol: 'usuario', estado: 'Activo' }
  ]);
  const password = 'clave-de-prueba-123';
  await assert.rejects(establecerClaveAdmin({ ...datos, email: 'operador@ejemplo.test', password }), /no es un administrador activo/);
  await assert.rejects(establecerClaveAdmin({ ...datos, email: 'otro@ejemplo.test', password }), /Ya existe un administrador activo/);
  assert.equal(datos.usuarios.length, 2);
  assert.equal(datos.usuarios[1].rol, 'usuario');
});

test('rechaza claves cortas o que exceden el límite de bcrypt', async () => {
  const datos = modelos();
  await assert.rejects(establecerClaveAdmin({ ...datos, email: 'admin@ejemplo.test', password: 'corta' }), /al menos 12/);
  await assert.rejects(establecerClaveAdmin({ ...datos, email: 'admin@ejemplo.test', password: 'á'.repeat(37) }), /72 bytes/);
  assert.equal(datos.usuarios.length, 0);
});
