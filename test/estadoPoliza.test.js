const test = require('node:test');
const assert = require('node:assert/strict');
const { estadoPoliza } = require('../utils/estadoPoliza');

test('marca como vencida una póliza vigente con vencimiento anterior al día actual', () => {
  assert.equal(
    estadoPoliza({ estado: 'Vigente', fechaVencimiento: '2026-12-10' }, '2026-12-11'),
    'Vencida'
  );
});

test('mantiene vigente una póliza que vence hoy', () => {
  assert.equal(
    estadoPoliza({ estado: 'Vigente', fechaVencimiento: '2026-12-11' }, '2026-12-11'),
    'Vigente'
  );
});

test('no reemplaza el estado pendiente de cancelación aunque la fecha haya pasado', () => {
  assert.equal(
    estadoPoliza({ estado: 'Pendiente de cancelación', fechaVencimiento: '2026-12-10' }, '2026-12-11'),
    'Pendiente de cancelación'
  );
});
