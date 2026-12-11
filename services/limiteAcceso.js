const { createHash } = require('crypto');
const { DataTypes, Op } = require('sequelize');

const DURACION = 15 * 60 * 1000;
const MAX_INTENTOS = 5;

function crearLimiteAcceso(database, ahora = Date.now) {
  const Intento = database.define('IntentoAcceso', {
    clave: { type: DataTypes.STRING(64), primaryKey: true },
    intentos: { type: DataTypes.INTEGER, allowNull: false },
    venceEn: { type: DataTypes.DATE, allowNull: false }
  }, { tableName: 'intentos_acceso', timestamps: false });
  const colas = new Map();
  let ultimaLimpieza = 0;

  async function intentar(email, ip, verificar) {
    if (typeof email !== 'string' || typeof ip !== 'string' || !ip) {
      throw new Error('No se pudo identificar el origen del intento de acceso.');
    }
    const clave = createHash('sha256')
      .update(JSON.stringify([email.trim().toLowerCase(), ip]))
      .digest('hex');
    const anterior = colas.get(clave) || Promise.resolve();
    let liberar;
    const actual = new Promise((resolve) => { liberar = resolve; });
    colas.set(clave, actual);
    await anterior;
    try {
      const instante = ahora();
      if (instante - ultimaLimpieza >= DURACION) {
        await Intento.destroy({ where: { venceEn: { [Op.lte]: new Date(instante) } } });
        ultimaLimpieza = instante;
      }
      const registro = await Intento.findByPk(clave);
      const vigente = registro && registro.venceEn.getTime() > instante;
      if (vigente && registro.intentos >= MAX_INTENTOS) return { bloqueado: true };

      const usuario = await verificar();
      if (usuario) {
        if (registro) await registro.destroy();
        return { usuario, bloqueado: false };
      }

      const intentos = vigente ? registro.intentos + 1 : 1;
      await Intento.upsert({ clave, intentos, venceEn: new Date(ahora() + DURACION) });
      return { bloqueado: intentos >= MAX_INTENTOS };
    } finally {
      if (colas.get(clave) === actual) colas.delete(clave);
      liberar();
    }
  }

  return { iniciar: () => Intento.sync(), intentar };
}

module.exports = { crearLimiteAcceso };
