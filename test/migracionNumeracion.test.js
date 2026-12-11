const test = require('node:test');
const assert = require('node:assert/strict');
const sqlite3 = require('sqlite3');
const { migrarNumeracion } = require('../scripts/migracionNumeracion');
const { normalizarNumero } = require('../services/numeroPoliza');

function ejecutar(db, sql, parametros = []) {
  return new Promise((resolve, reject) => db.run(sql, parametros, (error) => error ? reject(error) : resolve()));
}

function consultar(db, sql) {
  return new Promise((resolve, reject) => db.all(sql, (error, rows) => error ? reject(error) : resolve(rows)));
}

async function baseTemporal(t) {
  const db = await new Promise((resolve, reject) => {
    const instancia = new sqlite3.Database(':memory:', (error) => error ? reject(error) : resolve(instancia));
  });
  t.after(() => new Promise((resolve, reject) => db.close((error) => error ? reject(error) : resolve())));
  await new Promise((resolve, reject) => db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE aseguradoras (id INTEGER PRIMARY KEY);
    INSERT INTO aseguradoras VALUES (1), (2);
    CREATE TABLE polizas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      numero VARCHAR(255) NOT NULL UNIQUE,
      aseguradoraId INTEGER REFERENCES aseguradoras(id),
      reemplazaAId INTEGER REFERENCES polizas(id) ON DELETE SET NULL,
      observaciones TEXT
    );
    CREATE INDEX indice_observaciones ON polizas(observaciones);
    CREATE TABLE auditoria (polizaId INTEGER);
    CREATE TRIGGER auditoria_poliza AFTER INSERT ON polizas BEGIN
      INSERT INTO auditoria VALUES (NEW.id);
    END;
    CREATE TABLE referencias (polizaId INTEGER REFERENCES polizas(id));
  `, (error) => error ? reject(error) : resolve()));
  return db;
}

test('normaliza mayúsculas, espacios y signos sin descartar letras', () => {
  assert.equal(normalizarNumero(' ab- 123 '), 'AB123');
  assert.equal(normalizarNumero('AB 123'), 'AB123');
  assert.notEqual(normalizarNumero('Ñ-1'), normalizarNumero('N-1'));
  assert.equal(normalizarNumero('---'), '');
});

test('ensaya la migración preservando datos, relaciones, índices y secuencia', async (t) => {
  const db = await baseTemporal(t);
  await ejecutar(db, "INSERT INTO polizas (id, numero, aseguradoraId) VALUES (1, 'AB-123', 1)");
  await ejecutar(db, "INSERT INTO polizas (id, numero, aseguradoraId, reemplazaAId) VALUES (2, 'OTRA', 1, 1)");
  await ejecutar(db, 'INSERT INTO referencias VALUES (2)');
  await ejecutar(db, "INSERT INTO polizas (id, numero, aseguradoraId) VALUES (100, 'ELIMINADA', 1)");
  await ejecutar(db, 'DELETE FROM polizas WHERE id = 100');
  await migrarNumeracion(db);
  assert.deepEqual(await consultar(db, 'SELECT id, numero, numeroNormalizado, reemplazaAId FROM polizas ORDER BY id'), [
    { id: 1, numero: 'AB-123', numeroNormalizado: 'AB123', reemplazaAId: null },
    { id: 2, numero: 'OTRA', numeroNormalizado: 'OTRA', reemplazaAId: 1 }
  ]);
  assert.deepEqual(await consultar(db, 'PRAGMA foreign_key_check'), []);
  assert.equal((await consultar(db, 'PRAGMA foreign_keys'))[0].foreign_keys, 1);
  assert.equal((await consultar(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('indice_observaciones', 'auditoria_poliza')"))[0].n, 2);
  await ejecutar(db, "INSERT INTO polizas (numero, numeroNormalizado, aseguradoraId) VALUES ('ab 123', 'AB123', 2)");
  assert.equal((await consultar(db, "SELECT id FROM polizas WHERE numero = 'ab 123'"))[0].id, 101);
  await assert.rejects(ejecutar(db, "INSERT INTO polizas (numero, numeroNormalizado, aseguradoraId) VALUES ('AB 123', 'AB123', 1)"), /UNIQUE/);
});

test('no modifica la base si hay números equivalentes para la misma aseguradora', async (t) => {
  const db = await baseTemporal(t);
  await ejecutar(db, "INSERT INTO polizas (numero, aseguradoraId) VALUES ('AB-123', 1), ('ab 123', 1)");
  await assert.rejects(migrarNumeracion(db), /mismo número normalizado/);
  assert.equal((await consultar(db, 'SELECT COUNT(*) AS n FROM polizas'))[0].n, 2);
  assert.ok(!(await consultar(db, 'PRAGMA table_info("polizas")')).some((columna) => columna.name === 'numeroNormalizado'));
  assert.equal((await consultar(db, 'PRAGMA foreign_keys'))[0].foreign_keys, 1);
});

test('no modifica la base si una póliza no tiene aseguradora', async (t) => {
  const db = await baseTemporal(t);
  await ejecutar(db, "INSERT INTO polizas (numero, aseguradoraId) VALUES ('SIN-COMPANIA', NULL)");
  await assert.rejects(migrarNumeracion(db), /necesita una aseguradora/);
  assert.ok(!(await consultar(db, 'PRAGMA table_info("polizas")')).some((columna) => columna.name === 'numeroNormalizado'));
});

test('revierte la reconstrucción si falla la comprobación de referencias', async (t) => {
  const db = await baseTemporal(t);
  await ejecutar(db, "INSERT INTO polizas (numero, aseguradoraId) VALUES ('AB-123', 1)");
  await ejecutar(db, 'PRAGMA foreign_keys = OFF');
  await ejecutar(db, 'INSERT INTO referencias VALUES (999)');
  await ejecutar(db, 'PRAGMA foreign_keys = ON');
  await assert.rejects(migrarNumeracion(db), /referencias inválidas/);
  assert.ok(!(await consultar(db, 'PRAGMA table_info("polizas")')).some((columna) => columna.name === 'numeroNormalizado'));
  assert.equal((await consultar(db, 'SELECT COUNT(*) AS n FROM polizas'))[0].n, 1);
  assert.equal((await consultar(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('indice_observaciones', 'auditoria_poliza')"))[0].n, 2);
  assert.equal((await consultar(db, 'PRAGMA foreign_keys'))[0].foreign_keys, 1);
});
