const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { Op } = require('sequelize');
const { CargaPendiente, Poliza, Obra, Aseguradora, sequelize } = require('../models');
const cargaService = require('../services/cargaService');
const { erroresFechas } = require('../services/fechasPoliza');
const { copiarPdf } = require('../services/archivosService');
const { convertirMonto, montoValido } = require('../services/montosPoliza');

const pendingDir = path.join(__dirname, '..', 'uploads', 'pendientes');

class CargaModificada extends Error {}

async function actualizarSiSinCambios(carga, cambios, transaction) {
  const [actualizadas] = await CargaPendiente.update(cambios, {
    where: { id: carga.id, estado: carga.estado, datos: carga.datos },
    transaction
  });
  return actualizadas === 1;
}

async function guardarArchivo(file) {
  await fs.mkdir(pendingDir, { recursive: true });
  const extension = path.extname(file.originalname).toLowerCase();
  const filename = `${crypto.randomUUID()}${extension}`;
  await fs.writeFile(path.join(pendingDir, filename), file.buffer, { flag: 'wx' });
  return filename;
}

function nombreSeguro(file) {
  return path.basename(file.originalname).replace(/[\r\n"<>]/g, '').slice(0, 240) || 'archivo';
}

function parseJSON(value, fallback) {
  try { return JSON.parse(value); } catch { return fallback; }
}

function estadoDeDatos(data, errors = []) {
  if (errors.length) return 'Requiere revisión';
  const required = ['numero', 'tipo', 'obraId', 'aseguradoraId', 'monto', 'moneda', 'fechaEmision'];
  return required.every((key) => data[key] !== '' && data[key] !== null && data[key] !== undefined)
    ? 'Datos extraídos'
    : 'Requiere revisión';
}

async function marcarDuplicados(rows) {
  const numbers = rows.map((row) => row.valores.numero).filter(Boolean);
  if (!numbers.length) return;
  const existing = await Poliza.findAll({ attributes: ['numero'] });
  const existingNumbers = new Set(existing.map((item) => cargaService.normalizar(item.numero)));
  const seen = new Set();
  for (const row of rows) {
    const key = cargaService.normalizar(row.valores.numero);
    if (!key) continue;
    if (existingNumbers.has(key) || seen.has(key)) row.errores.push('Ya existe una póliza con este número.');
    seen.add(key);
  }
}

exports.index = async (req, res) => {
  const cargas = await CargaPendiente.findAll({ order: [['createdAt', 'DESC']], limit: 250 });
  res.render('cargas/index', {
    title: 'Carga asistida',
    cargas,
    parseJSON,
    conteos: {
      pendientes: cargas.filter((item) => item.estado === 'Requiere revisión' || item.estado === 'Datos extraídos').length,
      duplicadas: cargas.filter((item) => item.estado === 'Duplicada').length,
      confirmadas: cargas.filter((item) => item.estado === 'Confirmada').length
    }
  });
};

exports.plantilla = async (req, res, next) => {
  try {
    const buffer = await cargaService.crearPlantilla();
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment('plantilla-polizas.xlsx').send(Buffer.from(buffer));
  } catch (error) { next(error); }
};

exports.importarExcel = async (req, res, next) => {
  let filename = null;
  try {
    const [obras, aseguradoras] = await Promise.all([
      Obra.findAll({ attributes: ['id', 'nombre', 'comitente'] }),
      Aseguradora.findAll({ attributes: ['id', 'razonSocial'] })
    ]);
    const rows = await cargaService.leerExcel(req.file.buffer, obras, aseguradoras);
    await marcarDuplicados(rows);
    if (!rows.length) throw new Error('No se encontraron filas con datos en la planilla.');

    filename = await guardarArchivo(req.file);
    await CargaPendiente.bulkCreate(rows.map((row) => ({
      tipoCarga: 'Excel',
      nombreOriginal: `${nombreSeguro(req.file)} · fila ${row.fila}`,
      archivo: filename,
      estado: estadoDeDatos(row.valores, row.errores),
      datos: JSON.stringify(row.valores),
      errores: JSON.stringify(row.errores),
      usuarioId: req.session.usuario.id
    })));
    req.session.flash = { type: 'success', msg: `${rows.length} fila(s) agregadas a la bandeja para revisión.` };
    res.redirect('/cargas');
  } catch (error) {
    if (filename) await fs.unlink(path.join(pendingDir, filename)).catch(() => {});
    next(error);
  }
};

exports.importarPDF = async (req, res, next) => {
  const createdFiles = [];
  try {
    const files = req.files || (req.file ? [req.file] : []);
    const [obras, aseguradoras] = await Promise.all([
      Obra.findAll({ attributes: ['id', 'nombre', 'comitente'] }),
      Aseguradora.findAll({ attributes: ['id', 'razonSocial', 'reglasExtraccion'] })
    ]);
    let ocrUsed = false;
    const existing = await Poliza.findAll({ attributes: ['numero'] });
    const existingNumbers = new Set(existing.map((item) => cargaService.normalizar(item.numero)));
    const seenNumbers = new Set();
    const entries = [];
    for (const file of files) {
      const extracted = await cargaService.extraerPDF(file.buffer, aseguradoras, obras);
      const errors = [];
      if (extracted.ocrError) errors.push(extracted.ocrError);
      if (!extracted.datos.numero) errors.push('No se detectó el número de póliza.');
      if (!extracted.datos.aseguradoraId) errors.push('No se identificó la aseguradora; verificá sus etiquetas de extracción.');
      if (!extracted.datos.obraId) errors.push('No se identificó la obra; revisá la selección manualmente.');
      if (!extracted.datos.tipo) errors.push('No se detectó el tipo de póliza.');
      if (!montoValido(extracted.datos.monto)) errors.push('No se detectó un monto asegurado válido.');
      if (!extracted.datos.moneda) errors.push('No se detectó la moneda.');
      if (!extracted.datos.fechaEmision) errors.push('No se detectó la fecha de emisión.');
      if (!extracted.datos.fechaVencimiento) errors.push('No se detectó el vencimiento.');
      if (extracted.datos.fechaEmision && extracted.datos.fechaVencimiento) {
        errors.push(...erroresFechas(extracted.datos.fechaEmision, extracted.datos.fechaVencimiento));
      }
      const normalizedNumber = cargaService.normalizar(extracted.datos.numero);
      const duplicate = normalizedNumber && (existingNumbers.has(normalizedNumber) || seenNumbers.has(normalizedNumber));
      if (normalizedNumber) seenNumbers.add(normalizedNumber);
      if (duplicate) errors.push('Ya existe una póliza con este número.');
      entries.push({ file, extracted, errors, duplicate });
      ocrUsed ||= extracted.ocrUsed;
    }
    const pendingRows = [];
    for (const entry of entries) {
      const filename = await guardarArchivo(entry.file);
      createdFiles.push(filename);
      pendingRows.push({
        tipoCarga: 'PDF',
        nombreOriginal: nombreSeguro(entry.file),
        archivo: filename,
        estado: entry.duplicate ? 'Duplicada' : estadoDeDatos(entry.extracted.datos, entry.errors),
        datos: JSON.stringify(entry.extracted.datos),
        errores: JSON.stringify(entry.errors),
        textoExtraido: entry.extracted.text,
        usuarioId: req.session.usuario.id
      });
    }
    await CargaPendiente.bulkCreate(pendingRows);
    req.session.flash = {
      type: 'success',
      msg: ocrUsed
        ? `${files.length} PDF(s) procesados; se aplicó OCR a documentos escaneados. Revisá cuidadosamente las sugerencias.`
        : `${files.length} PDF(s) procesados. Revisá los campos sugeridos antes de confirmar.`
    };
    res.redirect('/cargas');
  } catch (error) {
    await Promise.all(createdFiles.map((filename) => fs.unlink(path.join(pendingDir, filename)).catch(() => {})));
    next(error);
  }
};

exports.ver = async (req, res) => {
  const carga = await CargaPendiente.findByPk(req.params.id);
  if (!carga) return res.redirect('/cargas');
  const [obras, aseguradoras] = await Promise.all([
    Obra.findAll({ order: [['nombre', 'ASC']] }),
    Aseguradora.findAll({ where: { estado: 'Activo' }, order: [['razonSocial', 'ASC']] })
  ]);
  res.render('cargas/revisar', {
    title: 'Revisar carga',
    carga,
    datos: parseJSON(carga.datos, {}),
    errores: parseJSON(carga.errores, []),
    obras,
    aseguradoras,
    tiposPoliza: cargaService.tiposPoliza
  });
};

exports.actualizar = async (req, res) => {
  const carga = await CargaPendiente.findByPk(req.params.id);
  if (!carga || ['Confirmada', 'Rechazada'].includes(carga.estado)) return res.redirect('/cargas');
  const data = req.body;
  const numero = String(data.numero || '').trim();
  const monto = convertirMonto(data.monto);
  const emission = String(data.fechaEmision ?? '');
  const expiration = String(data.fechaVencimiento ?? '');
  const errors = [];
  if (!numero) errors.push('Ingresá el número de póliza.');
  if (!cargaService.tiposPoliza.includes(data.tipo)) errors.push('Seleccioná un tipo válido.');
  if (!await Obra.findByPk(data.obraId)) errors.push('Seleccioná una obra registrada.');
  if (!await Aseguradora.findByPk(data.aseguradoraId)) errors.push('Seleccioná una aseguradora registrada.');
  if (!montoValido(monto)) errors.push('El monto debe ser mayor o igual a cero.');
  if (!['ARS', 'USD'].includes(data.moneda)) errors.push('La moneda debe ser ARS o USD.');
  errors.push(...erroresFechas(emission, expiration));
  if (errors.length) {
    req.session.flash = { type: 'danger', msg: errors.join(' ') };
    return res.redirect(`/cargas/${carga.id}`);
  }
  const duplicate = await Poliza.findOne({ where: { numero } });
  if (duplicate) {
    const actualizada = await actualizarSiSinCambios(carga, { estado: 'Duplicada', errores: JSON.stringify(['Ya existe una póliza con este número.']) });
    req.session.flash = actualizada
      ? { type: 'danger', msg: 'Ya existe una póliza con ese número; no se puede confirmar.' }
      : { type: 'warning', msg: 'La carga cambió. Actualizá la página antes de continuar.' };
    return res.redirect(`/cargas/${carga.id}`);
  }

  const datos = {
    numero,
    tipo: data.tipo,
    obraId: Number(data.obraId),
    aseguradoraId: Number(data.aseguradoraId),
    tomador: String(data.tomador || '').trim(),
    monto,
    moneda: data.moneda,
    fechaEmision: emission,
    fechaVencimiento: expiration || null,
    observaciones: String(data.observaciones || '').trim()
  };
  const actualizada = await actualizarSiSinCambios(carga, { datos: JSON.stringify(datos), errores: '[]', estado: 'Datos extraídos' });
  req.session.flash = actualizada
    ? { type: 'success', msg: 'Datos guardados para confirmación.' }
    : { type: 'warning', msg: 'La carga cambió. Actualizá la página antes de continuar.' };
  res.redirect(`/cargas/${carga.id}`);
};

exports.confirmar = async (req, res, next) => {
  const carga = await CargaPendiente.findByPk(req.params.id);
  if (!carga || ['Confirmada', 'Rechazada'].includes(carga.estado)) return res.redirect('/cargas');
  const datos = parseJSON(carga.datos, {});
  const erroresDeFecha = erroresFechas(datos.fechaEmision, datos.fechaVencimiento);
  const required = ['numero', 'tipo', 'obraId', 'aseguradoraId', 'fechaEmision'];
  const invalid = required.some((key) => datos[key] === '' || datos[key] === null || datos[key] === undefined) ||
    !cargaService.tiposPoliza.includes(datos.tipo) || !montoValido(datos.monto) ||
    !['ARS', 'USD'].includes(datos.moneda) || erroresDeFecha.length > 0;
  if (invalid || !await Obra.findByPk(datos.obraId) || !await Aseguradora.findByPk(datos.aseguradoraId)) {
    req.session.flash = { type: 'danger', msg: erroresDeFecha.join(' ') || 'Completá y guardá todos los campos obligatorios antes de confirmar.' };
    return res.redirect(`/cargas/${carga.id}`);
  }
  let copiedFile = null;
  let guardada = false;
  try {
    let filepath = null;
    if (carga.tipoCarga === 'PDF') {
      if (!carga.archivo || path.basename(carga.archivo) !== carga.archivo || carga.archivo.includes('\\')) {
        throw new Error('No se encontró un nombre válido para el PDF de la carga.');
      }
      const polizaDir = path.join(__dirname, '..', 'uploads', 'polizas');
      const copia = await copiarPdf(path.join(pendingDir, carga.archivo), polizaDir);
      copiedFile = copia.destino;
      filepath = `/uploads/polizas/${copia.nombre}`;
    }
    await sequelize.transaction(async (transaction) => {
      if (!await actualizarSiSinCambios(carga, { estado: 'Confirmada', errores: '[]' }, transaction)) {
        throw new CargaModificada('La carga cambió. Actualizá la página antes de continuar.');
      }
      const existing = await Poliza.findAll({ attributes: ['numero'], transaction });
      if (existing.some((item) => cargaService.normalizar(item.numero) === cargaService.normalizar(datos.numero))) {
        throw new Error('Ya existe una póliza con este número.');
      }
      await Poliza.create({ ...datos, monto: convertirMonto(datos.monto), archivoPdf: filepath }, { transaction });
    });
    guardada = true;
    req.session.flash = { type: 'success', msg: 'Póliza confirmada y creada correctamente.' };
    res.redirect('/polizas');
  } catch (error) {
    if (guardada) return next(error);
    let limpieza = '';
    if (copiedFile) {
      try {
        await fs.unlink(copiedFile);
      } catch (cleanupError) {
        console.error('No se pudo retirar el PDF de la confirmación fallida:', cleanupError);
        limpieza = ' No se pudo retirar el archivo temporal; avisá al administrador.';
      }
    }
    if (error instanceof CargaModificada) {
      req.session.flash = { type: 'warning', msg: error.message + limpieza };
      return res.redirect(`/cargas/${carga.id}`);
    }
    console.error('Error al confirmar la carga:', error);
    const duplicate = error.name === 'SequelizeUniqueConstraintError' || error.message.includes('Ya existe');
    const mensaje = duplicate ? 'Ya existe una póliza con este número.' : 'No se pudo confirmar la póliza. Revisá la carga y el archivo.';
    const actualizada = await actualizarSiSinCambios(carga, { estado: duplicate ? 'Duplicada' : 'Requiere revisión', errores: JSON.stringify([mensaje]) });
    req.session.flash = actualizada
      ? { type: 'danger', msg: mensaje + limpieza }
      : { type: 'warning', msg: 'La carga cambió. Actualizá la página antes de continuar.' + limpieza };
    res.redirect(`/cargas/${carga.id}`);
  }
};

exports.rechazar = async (req, res) => {
  const [actualizadas] = await CargaPendiente.update({ estado: 'Rechazada' }, {
    where: { id: req.params.id, estado: { [Op.notIn]: ['Confirmada', 'Rechazada'] } }
  });
  req.session.flash = actualizadas
    ? { type: 'success', msg: 'Carga marcada como rechazada.' }
    : { type: 'warning', msg: 'La carga ya fue confirmada, rechazada o no existe.' };
  res.redirect('/cargas');
};

exports.descargarErrores = async (req, res, next) => {
  try {
    const cargas = await CargaPendiente.findAll({ where: { tipoCarga: 'Excel', estado: { [Op.in]: ['Requiere revisión', 'Duplicada'] } }, order: [['id', 'ASC']] });
    const rows = cargas.flatMap((carga) => {
      const values = parseJSON(carga.datos, {});
      return [{
        valores: values,
        errores: parseJSON(carga.errores, ['Revisar los campos antes de reimportar.'])
      }];
    });
    const buffer = await cargaService.crearPlanillaErrores(rows);
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment('polizas-para-corregir.xlsx').send(Buffer.from(buffer));
  } catch (error) { next(error); }
};

exports.descartarLote = async (req, res) => {
  const [actualizadas] = await CargaPendiente.update({ estado: 'Rechazada' }, {
    where: { tipoCarga: 'Excel', estado: { [Op.in]: ['Requiere revisión', 'Duplicada'] } }
  });
  req.session.flash = actualizadas
    ? { type: 'success', msg: 'Las filas con errores se marcaron como rechazadas.' }
    : { type: 'warning', msg: 'No hay filas con errores para rechazar.' };
  res.redirect('/cargas');
};