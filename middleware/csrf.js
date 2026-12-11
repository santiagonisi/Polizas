const crypto = require('crypto');

function tokenValido(req) {
  const esperado = req.session && req.session.csrfToken;
  const recibido = req.body && req.body._csrf;
  if (typeof esperado !== 'string' || typeof recibido !== 'string') return false;
  const a = Buffer.from(esperado, 'utf8');
  const b = Buffer.from(recibido, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verificarCsrf(req, res, next) {
  if (!tokenValido(req)) return res.status(403).send('La solicitud no es válida o la sesión venció. Actualizá la página e intentá nuevamente.');
  next();
}

function protegerCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    res.locals.csrfToken = req.session.csrfToken;
    return next();
  }
  const cargaMultipart = req.method === 'POST' && req.is('multipart/form-data') &&
    (/^\/polizas(?:\/[^/]+)?\/?$/i.test(req.path) || /^\/cargas\/(?:excel|pdf)\/?$/i.test(req.path));
  if (cargaMultipart) return next();
  return verificarCsrf(req, res, next);
}

module.exports = { tokenValido, verificarCsrf, protegerCsrf };
