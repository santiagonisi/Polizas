# Preparación para la red local

En producción configurá `NODE_ENV=production`, un `SESSION_SECRET` aleatorio de al menos 32 bytes y `TRUST_PROXY_IP` con la IP del proxy HTTPS. El servidor rechaza solicitudes que no sean HTTPS según ese proxy y usa cookies marcadas como seguras. No compartas el secreto ni lo guardes en el repositorio.

El proxy debe presentar un certificado confiable para los equipos usuarios y reemplazar los encabezados `X-Forwarded-*` recibidos del cliente. Restringí con el cortafuegos el acceso al puerto de Node.js para que únicamente el proxy pueda conectarse. Verificá ambas restricciones en la infraestructura real.

**Pendiente antes de producción:** las sesiones todavía se guardan en memoria y se pierden al reiniciar. No se debe usar esta configuración con varias instancias. También falta configurar y comprobar un respaldo externo, aplicar la migración de numeración por aseguradora y validar el despliegue en la red real.
