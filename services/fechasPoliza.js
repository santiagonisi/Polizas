function fechaValida(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function erroresFechas(fechaEmision, fechaVencimiento) {
  const errores = [];
  const emisionValida = fechaValida(fechaEmision);
  const tieneVencimiento = fechaVencimiento !== null && fechaVencimiento !== undefined && fechaVencimiento !== '';
  const vencimientoValido = fechaValida(fechaVencimiento);
  if (!emisionValida) errores.push('La fecha de emisión no es válida.');
  if (tieneVencimiento && !vencimientoValido) errores.push('La fecha de vencimiento no es válida.');
  if (emisionValida && vencimientoValido && fechaVencimiento < fechaEmision) {
    errores.push('El vencimiento no puede ser anterior a la emisión.');
  }
  return errores;
}

module.exports = { fechaValida, erroresFechas };
