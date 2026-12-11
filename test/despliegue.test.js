const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const session = require('express-session');
const { configurarSesion, exigirHttps } = require('../config/sesion');

test('en producción exige un secreto suficiente y una IP de proxy válida', () => {
  const secreto = 'a'.repeat(32);
  assert.throws(() => configurarSesion({ NODE_ENV: 'production', TRUST_PROXY_IP: '192.0.2.1' }), /SESSION_SECRET/);
  assert.throws(() => configurarSesion({ NODE_ENV: 'production', SESSION_SECRET: secreto, TRUST_PROXY_IP: 'true' }), /TRUST_PROXY_IP/);
  const config = configurarSesion({ NODE_ENV: 'production', SESSION_SECRET: secreto, TRUST_PROXY_IP: '192.0.2.1' });
  assert.equal(config.proxy, '192.0.2.1');
  assert.equal(config.opciones.cookie.secure, true);
  assert.equal(config.opciones.cookie.httpOnly, true);
  assert.equal(config.opciones.cookie.sameSite, 'lax');
});

test('desarrollo conserva las cookies no seguras para uso local', () => {
  assert.equal(configurarSesion({ NODE_ENV: 'development' }).opciones.cookie.secure, false);
});

test('solo acepta HTTPS informado por el proxy confiable', async (t) => {
  async function iniciar(proxy) {
    const app = express();
    app.set('trust proxy', proxy);
    app.use(exigirHttps);
    const config = configurarSesion({ NODE_ENV: 'production', SESSION_SECRET: 's'.repeat(32), TRUST_PROXY_IP: proxy });
    app.use(session(config.opciones));
    app.get('/', (req, res) => { req.session.prueba = true; res.send('ok'); });
    const server = await new Promise((resolve) => {
      const instancia = app.listen(0, '127.0.0.1', () => resolve(instancia));
    });
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    return `http://127.0.0.1:${server.address().port}/`;
  }
  const confiable = await iniciar('127.0.0.1');
  const noConfiable = await iniciar('192.0.2.1');
  assert.equal((await fetch(confiable)).status, 403);
  assert.equal((await fetch(noConfiable, { headers: { 'x-forwarded-proto': 'https' } })).status, 403);
  const respuesta = await fetch(confiable, { headers: { 'x-forwarded-proto': 'https' } });
  assert.equal(respuesta.status, 200);
  const cookie = respuesta.headers.get('set-cookie');
  assert.match(cookie, /;\s*Secure/i);
  assert.match(cookie, /;\s*HttpOnly/i);
  assert.match(cookie, /;\s*SameSite=Lax/i);
});
