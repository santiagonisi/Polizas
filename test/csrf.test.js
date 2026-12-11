const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const multer = require('multer');
const { protegerCsrf, verificarCsrf } = require('../middleware/csrf');

async function servidor(t) {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(session({ secret: 'secreto-de-prueba-para-sesiones', resave: false, saveUninitialized: false }));
  app.use(protegerCsrf);
  app.get('/token', (req, res) => res.send(res.locals.csrfToken));
  app.post('/usuarios', (req, res) => res.sendStatus(204));
  app.post('/cargas/pdf', multer().single('archivo'), verificarCsrf, (req, res) => res.sendStatus(204));
  const server = await new Promise((resolve) => {
    const instancia = app.listen(0, '127.0.0.1', () => resolve(instancia));
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}`;
}

test('las solicitudes de modificación requieren un token de su propia sesión', async (t) => {
  const url = await servidor(t);
  const inicio = await fetch(`${url}/token`);
  const token = await inicio.text();
  const cookie = inicio.headers.get('set-cookie').split(';')[0];
  const enviar = (valor, cookieActual = cookie) => fetch(`${url}/usuarios`, {
    method: 'POST', headers: { cookie: cookieActual, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(valor ? { _csrf: valor } : {})
  });
  assert.equal((await enviar(null)).status, 403);
  assert.equal((await enviar('token-incorrecto')).status, 403);
  assert.equal((await enviar(token, '')).status, 403);
  assert.equal((await enviar(token)).status, 204);
  const multipart = new FormData();
  multipart.append('_csrf', token);
  assert.equal((await fetch(`${url}/usuarios`, { method: 'POST', headers: { cookie }, body: multipart })).status, 403);
});

test('la carga multipart asistida verifica el token después de leer el formulario', async (t) => {
  const url = await servidor(t);
  const inicio = await fetch(`${url}/token`);
  const token = await inicio.text();
  const cookie = inicio.headers.get('set-cookie').split(';')[0];
  const enviar = (valor) => {
    const form = new FormData();
    if (valor) form.append('_csrf', valor);
    form.append('archivo', new Blob(['%PDF-prueba'], { type: 'application/pdf' }), 'archivo.pdf');
    return fetch(`${url}/cargas/pdf`, { method: 'POST', headers: { cookie }, body: form });
  };
  assert.equal((await enviar(null)).status, 403);
  assert.equal((await enviar(token)).status, 204);
});

test('todos los formularios POST incluyen el token de seguridad', async () => {
  async function recorrer(directorio) {
    const entradas = await fs.readdir(directorio, { withFileTypes: true });
    const resultados = await Promise.all(entradas.map(async (entrada) => {
      const archivo = path.join(directorio, entrada.name);
      if (entrada.isDirectory()) return recorrer(archivo);
      return entrada.name.endsWith('.ejs') ? [archivo] : [];
    }));
    return resultados.flat();
  }
  for (const archivo of await recorrer(path.join(__dirname, '..', 'views'))) {
    const contenido = await fs.readFile(archivo, 'utf8');
    for (const [formulario] of contenido.matchAll(/<form\b[\s\S]*?<\/form>/gi)) {
      if (/method\s*=\s*["']post["']/i.test(formulario)) {
        assert.match(formulario, /name=["']_csrf["']/, archivo);
      }
    }
  }
});
