const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');

router.get('/login', authController.mostrarLogin);
router.post('/login', authController.login);
router.get('/clave', requireAuth, authController.mostrarCambioClave);
router.post('/clave', requireAuth, authController.cambiarClave);
router.post('/logout', authController.logout);

module.exports = router;
