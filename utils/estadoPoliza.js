function fechaLocalISO(fecha = new Date()) {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function estadoPoliza(poliza, fechaActual = fechaLocalISO()) {
  if (
    poliza.estado === 'Vigente' &&
    poliza.fechaVencimiento &&
    poliza.fechaVencimiento < fechaActual
  ) {
    return 'Vencida';
  }
  return poliza.estado;
}

module.exports = { estadoPoliza };
