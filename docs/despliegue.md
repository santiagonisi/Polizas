# Preparación para la red local

En producción configurá `NODE_ENV=production`, un `SESSION_SECRET` aleatorio de al menos 32 bytes y `TRUST_PROXY_IP` con la IP del proxy HTTPS. El servidor rechaza solicitudes que no sean HTTPS según ese proxy y usa cookies marcadas como seguras. No compartas el secreto ni lo guardes en el repositorio.

El proxy debe presentar un certificado confiable para los equipos usuarios y reemplazar los encabezados `X-Forwarded-*` recibidos del cliente. Restringí con el cortafuegos el acceso al puerto de Node.js para que únicamente el proxy pueda conectarse. Verificá ambas restricciones en la infraestructura real.

En producción las sesiones se guardan en una base SQLite separada (`database\sesiones.sqlite` por defecto; se puede cambiar con `SESSION_DB_STORAGE`). Protegé su acceso como el de la base principal. El respaldo de pólizas no incluye sesiones: al recuperar el sistema puede ser necesario iniciar sesión nuevamente. Esta configuración está pensada para una sola instancia; no se ha validado con varias.

Tras cinco intentos fallidos para el mismo correo e IP, el acceso queda bloqueado durante 15 minutos, incluso si se reinicia el servidor. Los registros de intentos se guardan en la base de sesiones de producción y no se incluyen en el respaldo de pólizas. El proxy debe informar la IP real del cliente; de lo contrario, varios equipos pueden compartir el mismo límite. En desarrollo los intentos se conservan solo en memoria.

**Pendiente antes de producción:** falta configurar y comprobar un respaldo externo, aplicar la migración de numeración por aseguradora y validar el despliegue en la red real. `npm audit --omit=dev` también informa vulnerabilidades en dependencias transitivas que deben evaluarse y resolverse.
