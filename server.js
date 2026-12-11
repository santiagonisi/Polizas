require('dotenv').config();
const express = require('express');
const path = require('path');
const morgan = require('morgan');
const session = require('express-session');
const methodOverride = require('method-override');
const expressLayouts = require('express-ejs-layouts');

const { initModels } = require('./models');
const { loadUser, requireAuth, requireAdmin } = require('./middleware/auth');
const { protegerCsrf } = require('./middleware/csrf');
const { configurarSesion, exigirHttps } = require('./config/sesion');
const { crearAlmacenSesiones, rutaSesiones } = require('./config/almacenSesiones');
const { crearLimiteAcceso } = require('./services/limiteAcceso');

const dashboardRoutes = require('./routes/dashboardRoutes');
const authRoutes = require('./routes/authRoutes');
const polizaRoutes = require('./routes/polizaRoutes');
const obraRoutes = require('./routes/obraRoutes');
const aseguradoraRoutes = require('./routes/aseguradoraRoutes');
const cargasRoutes = require('./routes/cargasRoutes');
const documentRoutes = require('./routes/documentRoutes');
const usuarioRoutes = require('./routes/usuarioRoutes');
const documentController = require('./controllers/documentController');

const app = express();
const PORT = process.env.PORT || 3000;
const configuracionSesion = configurarSesion(process.env);
const almacenSesiones = crearAlmacenSesiones(configuracionSesion.produccion
  ? rutaSesiones(process.env, __dirname)
  : ':memory:');
app.locals.limiteAcceso = crearLimiteAcceso(almacenSesiones.database);
if (configuracionSesion.produccion) {
  app.set('trust proxy', configuracionSesion.proxy);
  app.use(exigirHttps);
}

// Vistas
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');

// Middlewares generales
app.use(morgan('dev'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, 'public')));

// Sesión
app.use(session({
  ...configuracionSesion.opciones,
  ...(configuracionSesion.produccion ? { store: almacenSesiones.store } : {})
}));

app.use(protegerCsrf);
app.use(loadUser);
app.get('/uploads/polizas/:filename', requireAuth, documentController.legacyPoliza);

// Rutas
app.use('/auth', authRoutes);
app.use('/', requireAuth, dashboardRoutes);
app.use('/polizas', requireAuth, polizaRoutes);
app.use('/obras', requireAuth, obraRoutes);
app.use('/aseguradoras', requireAuth, aseguradoraRoutes);
app.use('/cargas', requireAuth, cargasRoutes);
app.use('/documentos', requireAuth, documentRoutes);
app.use('/usuarios', requireAuth, requireAdmin, usuarioRoutes);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error(error);
  if (req.path.startsWith('/cargas')) {
    const status = error.name === 'MulterError' ? 400 : 500;
    const message = status === 400
      ? 'El archivo supera los límites permitidos o no pudo procesarse.'
      : 'No se pudo procesar el archivo. Revisá el formato e intentá nuevamente.';
    return res.status(status).send(message);
  }
  res.status(500).send('Ocurrió un error interno.');
});

// 404
app.use((req, res) => {
  res.status(404).render('errors/404', { title: 'Página no encontrada', layout: 'layout' });
});

async function start() {
  try {
    await initModels();
    await almacenSesiones.iniciar();
    await app.locals.limiteAcceso.iniciar();
    app.listen(PORT, () => {
      console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Error al iniciar el servidor:', error);
    process.exit(1);
  }
}

start();
