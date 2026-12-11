const express = require('express');
const router = express.Router();
const polizaController = require('../controllers/polizaController');
const { subirPdf } = require('../middleware/upload');
const { requireAdmin } = require('../middleware/auth');

router.get('/', polizaController.index);
router.get('/nueva', polizaController.mostrarFormulario);
router.post('/', subirPdf, polizaController.crear);
router.post('/:id/cancelar', polizaController.confirmarCancelacion);
router.get('/:id/editar', polizaController.mostrarEdicion);
router.post('/:id', subirPdf, polizaController.actualizar);
router.post('/:id/eliminar', requireAdmin, polizaController.eliminar);

module.exports = router;
