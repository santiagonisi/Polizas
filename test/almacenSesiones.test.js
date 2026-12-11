const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const { crearAlmacenSesiones, rutaSesiones } = require('../config/almacenSesiones');

function guardar(store, sid, datos) {
  return new Promise((resolve, reject) => store.set(sid, datos, (error) => error ? reject(error) : resolve()));
}

function obtener(store, sid) {
  return new Promise((resolve, reject) => store.get(sid, (error, datos) => error ? reject(error) : resolve(datos)));
}

test('mantiene sesiones entre reinicios y rechaza las vencidas', async (t) => {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-sesiones-test-'));
  const ruta = path.join(directorio, 'sesiones.sqlite');
  let almacen = crearAlmacenSesiones(ruta);
  t.after(async () => {
    if (almacen) await almacen.cerrar();
    await fs.rm(directorio, { recursive: true, force: true });
  });
  await almacen.iniciar();
  await guardar(almacen.store, 'sesion-prueba', {
    cookie: { expires: new Date(Date.now() + 60_000) },
    usuario: { id: 1 }
  });
  await almacen.cerrar();
  almacen = crearAlmacenSesiones(ruta);
  await almacen.iniciar();
  assert.equal((await obtener(almacen.store, 'sesion-prueba')).usuario.id, 1);
  await almacen.store.sessionModel.update(
    { expires: new Date(Date.now() - 1000) },
    { where: { sid: 'sesion-prueba' } }
  );
  assert.equal(await obtener(almacen.store, 'sesion-prueba'), null);
  await almacen.store.clearExpiredSessions(() => {});
  assert.equal(await almacen.store.sessionModel.count(), 0);
});

test('no oculta una sesión dañada', async (t) => {
  const almacen = crearAlmacenSesiones(':memory:');
  t.after(() => almacen.cerrar());
  await almacen.iniciar();
  await almacen.store.sessionModel.create({
    sid: 'invalida', data: '{', expires: new Date(Date.now() + 60_000)
  });
  await assert.rejects(obtener(almacen.store, 'invalida'), SyntaxError);
});

test('una sesión HTTP sobrevive al reinicio del servidor', async (t) => {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'polizas-sesiones-http-test-'));
  const ruta = path.join(directorio, 'sesiones.sqlite');
  let recursos;
  async function iniciar() {
    const almacen = crearAlmacenSesiones(ruta);
    await almacen.iniciar();
    const app = express();
    app.use(session({ secret: 'secreto-de-prueba-para-sesiones', store: almacen.store, resave: false, saveUninitialized: false }));
    app.get('/', (req, res) => {
      req.session.visitas = (req.session.visitas || 0) + 1;
      res.send(String(req.session.visitas));
    });
    const server = await new Promise((resolve) => {
      const instancia = app.listen(0, '127.0.0.1', () => resolve(instancia));
    });
    return { almacen, server, url: `http://127.0.0.1:${server.address().port}/` };
  }
  async function cerrar() {
    await new Promise((resolve, reject) => recursos.server.close((error) => error ? reject(error) : resolve()));
    await recursos.almacen.cerrar();
    recursos = null;
  }
  t.after(async () => {
    if (recursos) await cerrar();
    await fs.rm(directorio, { recursive: true, force: true });
  });
  recursos = await iniciar();
  const primera = await fetch(recursos.url);
  assert.equal(await primera.text(), '1');
  const cookie = primera.headers.get('set-cookie').split(';')[0];
  await cerrar();
  recursos = await iniciar();
  const segunda = await fetch(recursos.url, { headers: { cookie } });
  assert.equal(await segunda.text(), '2');
});

test('en producción exige una base de sesiones separada y persistente', () => {
  const raiz = path.join(os.tmpdir(), 'polizas-config-test');
  assert.throws(() => rutaSesiones({ SESSION_DB_STORAGE: ':memory:' }, raiz), /persistente/);
  assert.throws(() => rutaSesiones({ DB_STORAGE: ':memory:' }, raiz), /persistente/);
  assert.throws(() => rutaSesiones({ SESSION_DB_STORAGE: 'misma.sqlite', DB_STORAGE: 'misma.sqlite' }, raiz), /separada/);
  assert.equal(rutaSesiones({}, raiz), path.join(raiz, 'database', 'sesiones.sqlite'));
});
