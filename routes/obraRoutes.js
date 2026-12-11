const express = require('express');
const router = express.Router();
const obraController = require('../controllers/obraController');
const { requireAdmin } = require('../middleware/auth');

router.get('/', obraController.index);
router.get('/:id/polizas', obraController.verPolizas);
router.post('/', obraController.crear);
router.post('/:id', obraController.actualizar);
router.post('/:id/eliminar', requireAdmin, obraController.eliminar);

module.exports = router;
