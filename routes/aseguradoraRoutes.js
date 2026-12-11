const express = require('express');
const router = express.Router();
const aseguradoraController = require('../controllers/aseguradoraController');
const { requireAdmin } = require('../middleware/auth');

router.get('/', aseguradoraController.index);
router.post('/', aseguradoraController.crear);
router.post('/:id', aseguradoraController.actualizar);
router.post('/:id/eliminar', requireAdmin, aseguradoraController.eliminar);

module.exports = router;
