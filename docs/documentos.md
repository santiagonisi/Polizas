# Documentos PDF

La carga manual acepta archivos de hasta 10 MB con tipo PDF y firma inicial `%PDF-`. La carga asistida también controla la firma y el tamaño. Esta comprobación básica no garantiza que el documento completo sea válido ni que esté libre de contenido malicioso.

Al sustituir un documento o eliminar una póliza, el archivo anterior se conserva en el servidor. Un archivo recién subido se elimina si falla el guardado de la póliza; si esa limpieza falla, se informa al usuario y se registra el error. Los respaldos incluyen también los documentos conservados.

Al confirmar una carga asistida, cada intento utiliza un nombre independiente para la copia del PDF. Si otra persona modifica o confirma la misma carga antes, se rechaza el intento desactualizado sin reemplazar la copia de la otra operación.
