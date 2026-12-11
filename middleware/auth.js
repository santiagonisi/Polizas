const { Usuario } = require('../models');

async function requireAuth(req, res, next) {
  if (!req.session || !req.session.usuario) return res.redirect('/auth/login');
  if (req.usuarioVerificado) return next();
  try {
    const usuario = await Usuario.findByPk(req.session.usuario.id);
    if (!usuario || usuario.estado !== 'Activo' || usuario.password !== req.session.authPasswordHash) {
      return req.session.destroy((error) => {
        if (error) return next(error);
        res.redirect('/auth/login');
      });
    }
    req.session.usuario = {
      id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol
    };
    req.usuarioVerificado = true;
    res.locals.usuario = req.session.usuario;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.usuario && req.session.usuario.rol === 'admin') {
    return next();
  }
  req.session.flash = { type: 'danger', msg: 'No tenés permisos para acceder a esta sección.' };
  return res.redirect('/');
}

// Deja disponible el usuario logueado en todas las vistas
function loadUser(req, res, next) {
  res.locals.usuario = req.session.usuario || null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
}

module.exports = { requireAuth, requireAdmin, loadUser };
