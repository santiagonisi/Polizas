const { normalizarNumero } = require('../services/numeroPoliza');

function ejecutar(db, sql, parametros = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, parametros, function (error) {
      if (error) reject(error);
      else resolve(this.changes);
    });
  });
}

function consultar(db, sql, parametros = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, parametros, (error, rows) => error ? reject(error) : resolve(rows));
  });
}

function identificador(nombre) {
  return `"${nombre.replace(/"/g, '""')}"`;
}

async function migrarNumeracion(db) {
  const [{ foreign_keys: foreignKeys }] = await consultar(db, 'PRAGMA foreign_keys');
  await ejecutar(db, 'PRAGMA foreign_keys = OFF');
  let transaccion = false;
  try {
    await ejecutar(db, 'BEGIN EXCLUSIVE');
    transaccion = true;
    const tablas = await consultar(db, "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'polizas'");
    if (tablas.length !== 1 || !tablas[0].sql) throw new Error('No se encontró la tabla de pólizas.');

    const columnas = await consultar(db, 'PRAGMA table_info("polizas")');
    if (columnas.some((columna) => columna.name === 'numeroNormalizado')) {
      throw new Error('La base ya contiene la columna de numeración normalizada.');
    }
    const nombres = columnas.map((columna) => columna.name);
    if (!nombres.includes('numero') || !nombres.includes('aseguradoraId')) {
      throw new Error('La tabla de pólizas no tiene las columnas esperadas.');
    }
    const filas = await consultar(db, 'SELECT * FROM "polizas"');
    const numeros = new Map();
    for (const fila of filas) {
      const normalizado = normalizarNumero(fila.numero);
      if (!fila.aseguradoraId || !normalizado) {
        throw new Error(`La póliza ${fila.id} necesita una aseguradora y un número válido antes de migrar.`);
      }
      const clave = JSON.stringify([fila.aseguradoraId, normalizado]);
      if (numeros.has(clave)) {
        throw new Error(`Las pólizas ${numeros.get(clave)} y ${fila.id} tienen el mismo número normalizado para la misma aseguradora.`);
      }
      numeros.set(clave, fila.id);
      fila.numeroNormalizado = normalizado;
    }

    const objetos = await consultar(db, "SELECT type, name, sql FROM sqlite_master WHERE tbl_name = 'polizas' AND type IN ('index', 'trigger') AND sql IS NOT NULL");
    const indices = await consultar(db, 'PRAGMA index_list("polizas")');
    const indicesGlobales = new Set();
    for (const indice of indices.filter((item) => item.unique)) {
      const campos = await consultar(db, `PRAGMA index_info(${identificador(indice.name)})`);
      if (campos.length === 1 && campos[0].name === 'numero') indicesGlobales.add(indice.name);
    }
    if (!indicesGlobales.size) throw new Error('No se encontró la restricción global de número esperada.');

    const secuencia = await consultar(db, "SELECT seq FROM sqlite_sequence WHERE name = 'polizas'");
    let esquema = tablas[0].sql.replace(
      /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:`polizas`|"polizas"|\[polizas\]|polizas)\s*\(/i,
      'CREATE TABLE "__polizas_numeracion_migracion" ('
    );
    if (esquema === tablas[0].sql) throw new Error('El esquema de pólizas no tiene un formato compatible.');
    const columnaNumero = /((?:`numero`|"numero"|\[numero\]|numero)\s+(?:VARCHAR\s*\(\s*255\s*\)|TEXT)\s+NOT\s+NULL)\s+UNIQUE\b/i;
    if (columnaNumero.test(esquema)) esquema = esquema.replace(columnaNumero, '$1');
    esquema = esquema.replace(/\)\s*$/, ', "numeroNormalizado" TEXT NOT NULL)');
    await ejecutar(db, esquema);

    const campos = [...nombres, 'numeroNormalizado'];
    const insertar = `INSERT INTO "__polizas_numeracion_migracion" (${campos.map(identificador).join(', ')}) VALUES (${campos.map(() => '?').join(', ')})`;
    for (const fila of filas) await ejecutar(db, insertar, campos.map((campo) => fila[campo]));
    await ejecutar(db, 'DROP TABLE "polizas"');
    await ejecutar(db, 'ALTER TABLE "__polizas_numeracion_migracion" RENAME TO "polizas"');
    for (const objeto of objetos) {
      if (objeto.type !== 'index' || !indicesGlobales.has(objeto.name)) await ejecutar(db, objeto.sql);
    }
    await ejecutar(db, 'CREATE UNIQUE INDEX "polizas_aseguradora_numero_normalizado_unico" ON "polizas" ("aseguradoraId", "numeroNormalizado")');
    if (secuencia.length) {
      const cambios = await ejecutar(db, "UPDATE sqlite_sequence SET seq = MAX(seq, ?) WHERE name = 'polizas'", [secuencia[0].seq]);
      if (!cambios) await ejecutar(db, "INSERT INTO sqlite_sequence (name, seq) VALUES ('polizas', ?)", [secuencia[0].seq]);
    }

    const nuevosIndices = await consultar(db, 'PRAGMA index_list("polizas")');
    for (const indice of nuevosIndices.filter((item) => item.unique)) {
      const camposIndice = await consultar(db, `PRAGMA index_info(${identificador(indice.name)})`);
      if (camposIndice.length === 1 && camposIndice[0].name === 'numero') {
        throw new Error('No se pudo retirar la restricción global de número.');
      }
    }
    if ((await consultar(db, 'PRAGMA foreign_key_check')).length) {
      throw new Error('La base contiene referencias inválidas; no se aplicó la migración.');
    }
    const integridad = await consultar(db, 'PRAGMA integrity_check');
    if (integridad.length !== 1 || integridad[0].integrity_check !== 'ok') {
      throw new Error('Falló la verificación de integridad; no se aplicó la migración.');
    }
    await ejecutar(db, 'COMMIT');
    transaccion = false;
  } catch (error) {
    if (transaccion) {
      try {
        await ejecutar(db, 'ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], 'Falló la migración y no se pudo revertir la transacción.');
      }
    }
    throw error;
  } finally {
    await ejecutar(db, `PRAGMA foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
  }
}

module.exports = { migrarNumeracion };
