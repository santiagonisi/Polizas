const net = require('net');

function configurarSesion(env) {
  const produccion = env.NODE_ENV === 'production';
  const secreto = env.SESSION_SECRET;
  const proxy = env.TRUST_PROXY_IP;
  if (produccion) {
    if (!secreto || Buffer.byteLength(secreto, 'utf8') < 32) {
      throw new Error('En producción SESSION_SECRET debe contener al menos 32 bytes y generarse de forma segura.');
    }
    if (!proxy || !net.isIP(proxy)) {
      throw new Error('En producción TRUST_PROXY_IP debe ser la dirección IP del proxy HTTPS confiable.');
    }
  }
  return {
    produccion,
    proxy: produccion ? proxy : null,
    opciones: {
      secret: secreto || 'secreto-dev',
      resave: false,
      saveUninitialized: false,
      cookie: {
        maxAge: 1000 * 60 * 60 * 8,
        httpOnly: true,
        sameSite: 'lax',
        secure: produccion
      }
    }
  };
}

function exigirHttps(req, res, next) {
  if (!req.secure) return res.status(403).send('La aplicación requiere una conexión HTTPS.');
  next();
}

module.exports = { configurarSesion, exigirHttps };
