require('dotenv').config();
const readline = require('readline');
const { Writable } = require('stream');
const bcrypt = require('bcryptjs');
const { initModels, sequelize, Usuario } = require('../models');

async function establecerClaveAdmin({ email, password, usuarioModel, database }) {
  const correo = email.trim().toLowerCase();
  if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    throw new Error('Ingresá un correo válido.');
  }
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('La clave debe tener al menos 12 caracteres y no superar 72 bytes en UTF-8.');
  }
  const hash = await bcrypt.hash(password, 12);
  return database.transaction(async (transaction) => {
    const usuario = await usuarioModel.findOne({ where: { email: correo }, transaction });
    if (usuario) {
      if (usuario.rol !== 'admin' || usuario.estado !== 'Activo') {
        throw new Error('La cuenta indicada no es un administrador activo.');
      }
      await usuario.update({ password: hash }, { transaction });
      return 'actualizada';
    }
    const administradores = await usuarioModel.count({ where: { rol: 'admin', estado: 'Activo' }, transaction });
    if (administradores) {
      throw new Error('Ya existe un administrador activo. Indicá su correo para cambiar su clave.');
    }
    await usuarioModel.create({
      nombre: 'Administrador', email: correo, password: hash, rol: 'admin', estado: 'Activo'
    }, { transaction });
    return 'creada';
  });
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Este comando requiere una terminal interactiva para proteger la clave.');
  }
  let ocultar = false;
  const salida = new Writable({
    write(chunk, encoding, callback) {
      if (!ocultar) process.stdout.write(chunk);
      callback();
    }
  });
  const terminal = readline.createInterface({ input: process.stdin, output: salida, terminal: true });
  const preguntar = (texto, secreto = false) => new Promise((resolve, reject) => {
    const cancelar = () => {
      terminal.close();
      reject(new Error('Operación cancelada.'));
    };
    terminal.once('SIGINT', cancelar);
    if (secreto) {
      process.stdout.write(texto);
      ocultar = true;
    }
    terminal.question(secreto ? '' : texto, (respuesta) => {
      terminal.removeListener('SIGINT', cancelar);
      if (secreto) {
        ocultar = false;
        process.stdout.write('\n');
      }
      resolve(respuesta);
    });
  });

  try {
    const email = await preguntar('Correo del administrador: ');
    const password = await preguntar('Clave nueva (mínimo 12 caracteres): ', true);
    const confirmacion = await preguntar('Repetí la clave: ', true);
    if (password !== confirmacion) throw new Error('Las claves no coinciden.');
    await initModels();
    const resultado = await establecerClaveAdmin({ email, password, usuarioModel: Usuario, database: sequelize });
    console.log(`Cuenta administradora ${resultado} correctamente.`);
  } finally {
    terminal.close();
    await sequelize.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('No se pudo configurar el administrador:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { establecerClaveAdmin };
