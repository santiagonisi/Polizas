function normalizarNumero(numero) {
  if (typeof numero !== 'string') return '';
  return numero.normalize('NFC').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
}

module.exports = { normalizarNumero };
