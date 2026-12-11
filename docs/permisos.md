# Permisos

Todos los usuarios autenticados pueden consultar, crear y editar obras, aseguradoras y pólizas; también pueden gestionar cargas asistidas y confirmar cancelaciones.

Solo los usuarios con rol `admin` pueden eliminar obras, aseguradoras o pólizas. El control se aplica en el servidor y los botones de eliminación solo se muestran a administradores.

El estado y rol se comprueban en cada solicitud autenticada. Si se desactiva una cuenta o se cambia su clave, sus sesiones abiertas dejan de ser válidas en la siguiente solicitud. Un cambio de rol se aplica en la siguiente solicitud.

Los formularios que modifican datos requieren un token vinculado a la sesión. Si la sesión vence o se inicia sesión de nuevo en otra pestaña, actualizá el formulario antes de enviarlo.
