const express = require('express');
const controller = require('../controllers/usuarioController');

const router = express.Router();
router.get('/', controller.index);
router.post('/', controller.crear);
router.post('/:id', controller.actualizar);

module.exports = router;
