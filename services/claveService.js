const bcrypt = require('bcryptjs');

class ErrorValidacion extends Error {}

function validarClave(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new ErrorValidacion('La clave debe tener al menos 12 caracteres y no superar 72 bytes en UTF-8.');
  }
}

async function cifrarClave(password) {
  validarClave(password);
  return bcrypt.hash(password, 12);
}

module.exports = { ErrorValidacion, validarClave, cifrarClave };
