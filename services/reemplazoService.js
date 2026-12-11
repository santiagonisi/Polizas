const { Poliza } = require('../models');
const { ETAPAS_CADENA } = require('../config/polizaTypes');

class ErrorCadena extends Error {}

function validarEnlace(anterior, sucesora) {
  if (!anterior.obraId || !sucesora.obraId || String(anterior.obraId) !== String(sucesora.obraId)) {
    throw new ErrorCadena('Las pólizas relacionadas deben pertenecer a la misma obra.');
  }
  const etapaAnterior = ETAPAS_CADENA[anterior.tipo];
  const etapaSucesora = ETAPAS_CADENA[sucesora.tipo];
  if (!etapaAnterior || !etapaSucesora || etapaAnterior >= etapaSucesora) {
    throw new ErrorCadena('Cada póliza reemplazada debe pertenecer a una etapa anterior a su sucesora.');
  }
}

async function validarCadenaEditada(poliza, cambios, transaction) {
  const candidata = {
    id: poliza.id, reemplazaAId: poliza.reemplazaAId,
    obraId: cambios.obraId, tipo: cambios.tipo
  };
  let raiz = candidata;
  const ascendientes = new Set();
  while (raiz.reemplazaAId) {
    if (ascendientes.has(String(raiz.id))) throw new ErrorCadena('La cadena contiene una relación circular.');
    ascendientes.add(String(raiz.id));
    const anterior = await Poliza.findByPk(raiz.reemplazaAId, { transaction });
    if (!anterior) throw new ErrorCadena('No se encontró una póliza anterior de la cadena.');
    validarEnlace(anterior, raiz);
    raiz = anterior;
  }

  const pendientes = [raiz];
  const visitadas = new Set();
  while (pendientes.length) {
    const actual = pendientes.pop();
    if (visitadas.has(String(actual.id))) throw new ErrorCadena('La cadena contiene una relación circular.');
    visitadas.add(String(actual.id));
    const sucesoras = await Poliza.findAll({ where: { reemplazaAId: actual.id }, transaction });
    for (const sucesora of sucesoras) {
      const datos = String(sucesora.id) === String(candidata.id) ? candidata : sucesora;
      validarEnlace(actual, datos);
      pendientes.push(datos);
    }
  }
}

module.exports = { ErrorCadena, validarEnlace, validarCadenaEditada };
