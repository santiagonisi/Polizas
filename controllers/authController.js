const bcrypt = require('bcryptjs');
const { Usuario } = require('../models');
const { ErrorValidacion, cifrarClave } = require('../services/claveService');

exports.mostrarLogin = (req, res) => {
  res.render('auth/login', { title: 'Iniciar Sesión', layout: false });
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const resultado = await req.app.locals.limiteAcceso.intentar(email, req.ip, async () => {
      const usuario = await Usuario.findOne({ where: { email, estado: 'Activo' } });
      if (!usuario || typeof password !== 'string' || !(await bcrypt.compare(password, usuario.password))) return null;
      return usuario;
    });
    if (resultado.bloqueado) {
      req.session.flash = { type: 'danger', msg: 'Demasiados intentos. Esperá 15 minutos e intentá nuevamente.' };
      return res.redirect('/auth/login');
    }
    const { usuario } = resultado;
    if (!usuario) {
      req.session.flash = { type: 'danger', msg: 'Credenciales inválidas.' };
      return res.redirect('/auth/login');
    }

    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => error ? reject(error) : resolve());
    });
    req.session.usuario = {
      id: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      rol: usuario.rol
    };
    req.session.authPasswordHash = usuario.password;
    return res.redirect('/');
  } catch (error) {
    console.error(error);
    if (!req.session) return next(error);
    req.session.flash = { type: 'danger', msg: 'Error al iniciar sesión.' };
    return res.redirect('/auth/login');
  }
};

exports.logout = (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.redirect('/auth/login');
  });
};

exports.mostrarCambioClave = (req, res) => {
  res.render('auth/clave', { title: 'Cambiar contraseña' });
};

exports.cambiarClave = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.session.usuario.id);
    if (!usuario || usuario.estado !== 'Activo') throw new ErrorValidacion('La cuenta ya no está activa.');
    if (typeof req.body.actual !== 'string' || !await bcrypt.compare(req.body.actual, usuario.password)) {
      throw new ErrorValidacion('La contraseña actual es incorrecta.');
    }
    if (req.body.password !== req.body.confirmacion) throw new ErrorValidacion('Las claves no coinciden.');
    const password = await cifrarClave(req.body.password);
    const [actualizadas] = await Usuario.update({ password }, {
      where: { id: usuario.id, password: usuario.password, estado: 'Activo' }
    });
    if (!actualizadas) throw new ErrorValidacion('La cuenta cambió. Ingresá nuevamente e intentá otra vez.');
    req.session.authPasswordHash = password;
    req.session.flash = { type: 'success', msg: 'Contraseña actualizada correctamente.' };
    return res.redirect('/');
  } catch (error) {
    if (!(error instanceof ErrorValidacion)) console.error('Error al cambiar la contraseña:', error);
    req.session.flash = {
      type: 'danger',
      msg: error instanceof ErrorValidacion ? error.message : 'No se pudo cambiar la contraseña.'
    };
    res.redirect('/auth/clave');
  }
};
