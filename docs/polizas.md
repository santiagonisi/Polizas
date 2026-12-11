# Relaciones entre pólizas

Cuando se edita la obra o el tipo de una póliza con reemplazos, todas las relaciones de la cadena deben conservar la misma obra y avanzar hacia una etapa posterior. La validación incluye las pólizas anteriores y las sucesoras; si no se cumple, no se guarda la edición.

El cambio de otros campos no exige modificar las relaciones existentes. La comprobación no corrige automáticamente inconsistencias previas.

La fecha de emisión es obligatoria. Si se indica un vencimiento, debe ser una fecha válida igual o posterior a la emisión. Esta regla se aplica en la carga manual y en la revisión y confirmación de cargas asistidas.

El monto asegurado es obligatorio y puede ser cero, pero no negativo. La misma regla se aplica a la carga manual y a la asistida.

## Numeración por aseguradora

Se está preparando una migración para permitir el mismo número en aseguradoras distintas. Dentro de una aseguradora se comparará el número sin distinguir mayúsculas, espacios ni signos. Antes de aplicarla es necesario tener un respaldo externo y probar su restauración.

La migración preparada todavía no está conectada al inicio ni a un comando de producción. La aplicación continúa usando la restricción anterior hasta completar la integración y aplicar la migración de forma controlada.
