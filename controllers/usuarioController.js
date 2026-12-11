const { Op, fn, col, where } = require('sequelize');
const { Usuario, sequelize } = require('../models');
const { ErrorValidacion, cifrarClave } = require('../services/claveService');

function validarDatos(body) {
  const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!nombre) throw new ErrorValidacion('Ingresá el nombre.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErrorValidacion('Ingresá un correo válido.');
  if (!['admin', 'usuario'].includes(body.rol)) throw new ErrorValidacion('Seleccioná un rol válido.');
  if (!['Activo', 'Inactivo'].includes(body.estado)) throw new ErrorValidacion('Seleccioná un estado válido.');
  return { nombre, email, rol: body.rol, estado: body.estado };
}

async function verificarCorreo(email, id, transaction) {
  const condiciones = [where(fn('lower', col('email')), email)];
  if (id) condiciones.push({ id: { [Op.ne]: id } });
  if (await Usuario.findOne({ where: { [Op.and]: condiciones }, transaction })) {
    throw new ErrorValidacion('Ya existe una cuenta con ese correo.');
  }
}

function mensajeError(error) {
  if (error.name === 'SequelizeUniqueConstraintError') return 'Ya existe una cuenta con ese correo.';
  if (error.name === 'SequelizeValidationError') return 'Revisá los datos ingresados.';
  if (error instanceof ErrorValidacion) return error.message;
  return 'No se pudo guardar la cuenta.';
}

exports.index = async (req, res, next) => {
  try {
    const usuarios = await Usuario.findAll({
      attributes: ['id', 'nombre', 'email', 'rol', 'estado'],
      order: [['nombre', 'ASC']]
    });
    res.render('usuarios/index', { title: 'Usuarios', usuarios });
  } catch (error) {
    next(error);
  }
};

exports.crear = async (req, res) => {
  try {
    const datos = validarDatos(req.body);
    if (req.body.password !== req.body.confirmacion) throw new ErrorValidacion('Las claves no coinciden.');
    const password = await cifrarClave(req.body.password);
    await sequelize.transaction(async (transaction) => {
      await verificarCorreo(datos.email, null, transaction);
      await Usuario.create({ ...datos, password }, { transaction });
    });
    req.session.flash = { type: 'success', msg: 'Usuario creado correctamente.' };
  } catch (error) {
    if (!(error instanceof ErrorValidacion)) console.error('Error al crear el usuario:', error);
    req.session.flash = { type: 'danger', msg: mensajeError(error) };
  }
  res.redirect('/usuarios');
};

exports.actualizar = async (req, res) => {
  try {
    const datos = validarDatos(req.body);
    const cambiarClave = Boolean(req.body.password || req.body.confirmacion);
    if (cambiarClave && req.body.password !== req.body.confirmacion) throw new ErrorValidacion('Las claves no coinciden.');
    const password = cambiarClave ? await cifrarClave(req.body.password) : null;
    await sequelize.transaction(async (transaction) => {
      const usuario = await Usuario.findByPk(req.params.id, { transaction });
      if (!usuario) throw new ErrorValidacion('El usuario no existe.');
      const pierdeAdmin = usuario.rol === 'admin' && usuario.estado === 'Activo' &&
        (datos.rol !== 'admin' || datos.estado !== 'Activo');
      if (pierdeAdmin && await Usuario.count({ where: { rol: 'admin', estado: 'Activo' }, transaction }) <= 1) {
        throw new ErrorValidacion('Debe permanecer al menos un administrador activo.');
      }
      await verificarCorreo(datos.email, usuario.id, transaction);
      await usuario.update({ ...datos, ...(password ? { password } : {}) }, { transaction });
    });
    req.session.flash = { type: 'success', msg: 'Usuario actualizado correctamente.' };
  } catch (error) {
    if (!(error instanceof ErrorValidacion)) console.error('Error al actualizar el usuario:', error);
    req.session.flash = { type: 'danger', msg: mensajeError(error) };
  }
  res.redirect('/usuarios');
};
