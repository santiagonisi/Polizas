require('dotenv').config();
const { initModels, Aseguradora } = require('../models');

async function seed() {
  await initModels();

  const aseguradoras = ['Aseguradora Federal Argentina', 'Nación Seguros', 'San Cristóbal Seguros'];
  for (const razonSocial of aseguradoras) {
    const existe = await Aseguradora.findOne({ where: { razonSocial } });
    if (!existe) {
      await Aseguradora.create({ razonSocial });
    }
  }

  console.log('Seed finalizado.');
  process.exit(0);
}

seed().catch((error) => {
  console.error('Error al ejecutar el seed:', error);
  process.exit(1);
});
