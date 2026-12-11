const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Sequelize } = require('sequelize');
const { crearLimiteAcceso } = require('../services/limiteAcceso');

function base(storage = ':memory:') {
  return new Sequelize({ dialect: 'sqlite', storage, logging: false });
}

test('bloquea después de cinco fallos por correo e IP y libera a los 15 minutos', async (t) => {
  const database = base();
  t.after(() => database.close());
  let ahora = 1_000_000;
  const limite = crearLimiteAcceso(database, () => ahora);
  await limite.iniciar();
  const fallar = () => null;
  for (let i = 0; i < 4; i += 1) {
    assert.equal((await limite.intentar(' Usuario@ejemplo.test ', '192.0.2.1', fallar)).bloqueado, false);
  }
  assert.equal((await limite.intentar('usuario@ejemplo.test', '192.0.2.1', fallar)).bloqueado, true);
  assert.equal((await limite.intentar('usuario@ejemplo.test', '192.0.2.2', () => ({ id: 1 }))).usuario.id, 1);
  assert.equal((await limite.intentar('otro@ejemplo.test', '192.0.2.1', () => ({ id: 2 }))).usuario.id, 2);
  ahora += 15 * 60 * 1000 - 1;
  assert.equal((await limite.intentar('usuario@ejemplo.test', '192.0.2.1', () => assert.fail('Está bloqueado'))).bloqueado, true);
  ahora += 1;
  assert.equal((await limite.intentar('usuario@ejemplo.test', '192.0.2.1', () => ({ id: 1 }))).usuario.id, 1);
});

test('un acceso correcto reinicia los fallos anteriores', async (t) => {
  const database = base();
  t.after(() => database.close());
  const limite = crearLimiteAcceso(database);
  await limite.iniciar();
  for (let i = 0; i < 4; i += 1) await limite.intentar('a@ejemplo.test', '127.0.0.1', () => null);
  assert.equal((await limite.intentar('a@ejemplo.test', '127.0.0.1', () => ({ id: 1 }))).usuario.id, 1);
  assert.equal((await limite.intentar('a@ejemplo.test', '127.0.0.1', () => null)).bloqueado, false);
});

test('serializa los intentos simultáneos antes de verificar credenciales', async (t) => {
  const database = base();
  t.after(() => database.close());
  const limite = crearLimiteAcceso(database);
  await limite.iniciar();
  let verificaciones = 0;
  const resultados = await Promise.all(Array.from({ length: 8 }, () => limite.intentar(
    'a@ejemplo.test', '127.0.0.1', async () => {
      verificaciones += 1;
      await new Promise((resolve) => setTimeout(resolve, 2));
      return null;
    }
  )));
  assert.equal(verificaciones, 5);
  assert.equal(resultados.filter((resultado) => resultado.bloqueado).length, 4);
});

test('conserva el bloqueo al reabrir la base de sesiones', async (t) => {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-intentos-test-'));
  const ruta = path.join(directorio, 'sesiones.sqlite');
  let database = base(ruta);
  t.after(async () => {
    await database.close();
    await fs.rm(directorio, { recursive: true, force: true });
  });
  let limite = crearLimiteAcceso(database);
  await limite.iniciar();
  for (let i = 0; i < 5; i += 1) await limite.intentar('a@ejemplo.test', '127.0.0.1', () => null);
  await database.close();
  database = base(ruta);
  limite = crearLimiteAcceso(database);
  await limite.iniciar();
  assert.equal((await limite.intentar('a@ejemplo.test', '127.0.0.1', () => assert.fail('Está bloqueado'))).bloqueado, true);
});
