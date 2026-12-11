const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const session = require('express-session');
const { Sequelize, Op } = require('sequelize');
const SequelizeStore = require('connect-session-sequelize')(session.Store);

class AlmacenSesiones extends SequelizeStore {
  get(sid, callback) {
    this.sessionModel.findOne({
      where: { sid, expires: { [Op.gt]: new Date() } },
      raw: true
    }).then((registro) => registro ? JSON.parse(registro.data) : null)
      .then((datos) => callback(null, datos), (error) => callback(error));
  }

  clearExpiredSessions(callback) {
    const limpieza = this.sessionModel.destroy({ where: { expires: { [Op.lt]: new Date() } } });
    if (callback) return limpieza.then((resultado) => callback(null, resultado), callback);
    return limpieza.catch((error) => console.error('No se pudieron limpiar las sesiones vencidas:', error));
  }
}

function rutaSesiones(env, raiz) {
  const sesiones = env.SESSION_DB_STORAGE || path.join(raiz, 'database', 'sesiones.sqlite');
  const polizas = env.DB_STORAGE || path.join(raiz, 'database', 'polizas.db');
  if (sesiones === ':memory:') throw new Error('La base de sesiones de producción debe ser persistente.');
  if (polizas === ':memory:') throw new Error('La base de pólizas de producción debe ser persistente.');
  function rutaReal(ruta) {
    try {
      return fsSync.realpathSync(path.resolve(ruta));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return path.resolve(ruta);
    }
  }
  const normalizar = (ruta) => process.platform === 'win32' ? ruta.toLowerCase() : ruta;
  if (normalizar(rutaReal(sesiones)) === normalizar(rutaReal(polizas))) {
    throw new Error('La base de sesiones debe estar separada de la base de pólizas.');
  }
  return sesiones;
}

function crearAlmacenSesiones(ruta) {
  const database = new Sequelize({ dialect: 'sqlite', storage: ruta, logging: false });
  const store = new AlmacenSesiones({ db: database });
  return {
    database,
    store,
    async iniciar() {
      if (ruta !== ':memory:') await fs.mkdir(path.dirname(path.resolve(ruta)), { recursive: true });
      await store.sync();
    },
    async cerrar() {
      store.stopExpiringSessions();
      await database.close();
    }
  };
}

module.exports = { crearAlmacenSesiones, rutaSesiones };
