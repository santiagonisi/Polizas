# Respaldos y restauración

El respaldo manual contiene una copia de la base SQLite y toda la carpeta `uploads`, incluidas las cargas pendientes. No contiene `.env` ni las dependencias.

## Crear una copia

1. Detené la aplicación y asegurate de que ningún otro proceso modifique la base ni los archivos hasta terminar. La opción de confirmación no comprueba esto automáticamente.
2. Conectá la unidad externa o accedé a una carpeta de red existente. Usá un destino con acceso restringido, preferentemente en otro equipo o dispositivo.
3. Desde la carpeta del proyecto, ejecutá:

   ```powershell
   npm run respaldo -- "E:\RespaldosPolizas" --confirmar-detenido
   ```

4. Comprobá que el comando termine correctamente y conserve la ruta mostrada. La copia verifica la integridad SQLite, el contenido de los archivos copiados y la existencia de los documentos referenciados. Si falla, no hay una copia completa.
5. Protegé la unidad: los archivos no se cifran automáticamente y pueden contener información sensible. Desconectala y guardala en un lugar seguro.

El comando usa la base indicada por `DB_STORAGE`, o `database\polizas.db` si no está configurada. La carpeta de destino debe existir. Si el dispositivo no está disponible, el comando falla; no crea la carpeta de destino ni usa otra ubicación.

## Restaurar

Probá primero la restauración en un entorno separado, sin reemplazar los datos reales:

1. Detené la aplicación de prueba y conservá sus datos anteriores.
2. Copiá `polizas.db` del respaldo a la ruta configurada en `DB_STORAGE` y copiá la carpeta `uploads` a la raíz del proyecto de prueba.
3. Configurá el entorno de prueba, iniciá la aplicación y comprobá que las obras, pólizas, cargas pendientes y PDF se puedan consultar.

Para restaurar en el servidor real, detené primero la aplicación y conservá una copia de los datos actuales. Si hay archivos SQLite auxiliares junto a la base, como `polizas.db-wal` y `polizas.db-shm`, preservalos junto con la base anterior y retiralos de la ubicación de restauración. Reemplazá **juntas** la base y la carpeta `uploads` por las de un mismo respaldo, verificá la configuración y probá el acceso y los documentos. Nunca mezcles la base de una copia con los archivos de otra.

El respaldo es manual: todavía no hay una tarea programada ni una política automática de conservación. Definí su frecuencia y comprobá periódicamente que se pueda restaurar.
