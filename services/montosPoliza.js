function convertirMonto(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return NaN;
  if (typeof value === 'string' && !value.trim()) return NaN;
  return Number(typeof value === 'string' ? value.trim().replace(',', '.') : value);
}

function montoValido(value) {
  const numero = convertirMonto(value);
  return Number.isFinite(numero) && numero >= 0;
}

module.exports = { convertirMonto, montoValido };
