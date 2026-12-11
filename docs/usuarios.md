# Configuración inicial del administrador

Detené la aplicación y, desde una terminal interactiva en el servidor, ejecutá:

```powershell
npm run configurar-admin
```

Ingresá el correo del administrador y una clave nueva de al menos 12 caracteres. La clave no se muestra al escribirla. Si ya existe un administrador activo con ese correo, se cambia su clave; si no existe ningún administrador activo, se crea la cuenta inicial. El comando no convierte cuentas de operador en administradores.

La clave de ejemplo que creaban versiones anteriores puede seguir funcionando en una base existente. Cambiala antes de usar el sistema; actualizar el código no modifica contraseñas existentes. Las sesiones con la clave anterior dejan de ser válidas en su siguiente solicitud.

`npm run seed` solo incorpora los datos de ejemplo; ya no crea una cuenta ni asigna una clave.

## Administración de cuentas

Los administradores pueden crear y editar cuentas desde la sección **Usuarios**, asignar roles, desactivar cuentas y establecer una contraseña nueva. No se puede desactivar ni quitar el rol del último administrador activo.

Cada usuario puede cambiar su propia contraseña desde la barra de navegación indicando su contraseña actual. Al cambiar una contraseña se invalidan las demás sesiones de esa cuenta. Las claves deben tener al menos 12 caracteres y no superar 72 bytes en UTF-8.
