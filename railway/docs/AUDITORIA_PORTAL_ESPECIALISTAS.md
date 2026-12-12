# Auditoría del portal de especialistas y malla quirúrgica
**Fecha:** 12 de diciembre de 2026. **Ambiente:** servidor local, PostgreSQL desechable y casos ficticios. **Estado de entrega:** rama de revisión, sin despliegue.

## Matriz de controles

| Control | Comportamiento y verificación |
| --- | --- |
| Cuenta de especialista | El administrador registra nombre, especialidad y clave inicial. El sistema genera un usuario de acceso si no se envía uno y exige el cambio de la clave inicial. Acceso con la cuenta ficticia verificado en navegador. |
| Mes / Actualizar / Meses con pendientes | El mes gobierna franjas, solicitudes y programa. La bandeja puede abrir el mes con pendientes; el contador no se limita al mes seleccionado. Petición autenticada y listados por mes verificados. |
| Abrir franja / Cerrar franja | Son controles de Programación. Se validan fecha, rango y quirófano habilitado. Cerrar una franja no retira turnos aprobados ni decide automáticamente las solicitudes. Abrir dos salas y cerrar una verificado en navegador. |
| Repetir semanalmente | Conserva el mismo día semanal dentro del mes. La comprobación de reservas evita duplicados. |
| Postularme / Desde / Hasta / Enviar solicitud / Cerrar | El especialista solo recibe fecha y horas; no recibe quirófano ni identificador de la oferta. Una postulación requiere disponibilidad para todo el horario y no modifica la malla. Envío parcial, duplicados y alcance probados. |
| Notificaciones / Aprobar turno / Rechazar | Bandeja interna de Programación por sede. Para aprobar es obligatorio elegir sala. Se revalida disponibilidad y cruces. Lo aprobado entra a la malla; un rechazo no crea turno. La elección y aprobación se verificaron en navegador; concurrencia y rechazo, en pruebas de integración. |
| Solicitar cancelación | Requiere motivo y un turno propio por iniciar. El turno y el programa se mantienen mientras está pendiente. Se verifica autoría, permisos, segundo envío y recepción en bandeja. |
| Aprobar o rechazar cancelación | Aprobar retira el bloque solo si aún no inicia y no hay casos activos en la franja. Rechazar conserva turno y motivo de respuesta. La aprobación sin casos se probó en integración; el bloqueo con casos y rechazo, en navegador. |
| Mi programa publicado | Solo presenta casos del programa publicado que coinciden con un bloque aprobado de la cuenta y de la sede. Sin documentos, teléfonos ni tokens. Si no existe publicación, no muestra el borrador. |
| Tomar cirujano de la malla | Usa fecha, hora, duración, quirófano y sede. Se excluye anestesia. El lector guarda al médico ordenante aparte y no lo usa como cirujano. El programa conserva su historial de revisiones. |

## Trazabilidad y límites

- Solicitudes, decisiones y cancelaciones quedan asociadas a la cuenta, la sede, la hora y, si aplica, el motivo. No se envían avisos externos. Las publicaciones emitidas no se reescriben.
- Resultado de regresión: 93 pruebas pasaron fuera de PASP. La suite completa dio 114 aprobadas y 41 fallidas, todas las fallidas de PASP. Los archivos del módulo, su esquema y las pruebas coinciden con la versión anterior; entre las fallas observadas hay contratos de autenticación y respuestas 400 al registrar llamadas. No se modificó el flujo clínico para hacer pasar las pruebas.
- Esta revisión de navegador cubre el circuito de especialistas, no todos los botones de toda la plataforma. No constituye aprobación para producción.

## Seguimiento: corrección de PASP
Las 41 fallas reportadas en la primera ejecución se resolvieron sin abrir permisos ni habilitar datos reales. Los fixtures de llamadas históricas ahora documentan su fecha, los consumidores consultan el formulario según su perfil y las pruebas de trazabilidad verifican el historial con el permiso correspondiente. Los plazos permanecen calculados por el servidor. Se corrigieron el campo de motivo al cambiar la fecha, la descarga de las 70 columnas de la matriz con permiso y el envío involuntario de clasificaciones de seguridad sin cambios. Validación con datos ficticios; Railway no se modificó.
