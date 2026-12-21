# QX360 · Manual de códigos de error

En Railway: **Configuración → Usuarios y accesos → Acceso y respaldos → Manual de códigos de error**, o **Bandeja técnica** si el perfil ya tiene acceso.

Usa **Copiar código**. El código identifica una categoría y no un incidente ni un paciente. La contraseña o PIN incorrectos se muestran debajo del campo, sin código emergente.

Si escalas, indica fecha y hora local (HH:mm), módulo y acción. No envíes documentos, datos clínicos, contraseñas, PIN, códigos de verificación ni capturas con información privada. Antes de repetir un guardado, comprueba si quedó registrado.

## QX-AUTH-001 · Sesión vencida o no disponible

- **Módulo:** Acceso
- **Causa probable:** La sesión expiró, fue cerrada o ya no está vigente.
- **Qué revisar:** Vuelve a entrar desde el enlace institucional. Si se repite a mitad de una acción, anota la hora y el módulo.

## QX-AUTH-002 · No se validó el segundo factor

- **Módulo:** Acceso
- **Causa probable:** El código de autenticación o respaldo no se pudo validar.
- **Qué revisar:** Revisa la hora automática de tu dispositivo o usa el procedimiento institucional de recuperación. No compartas el código.

## QX-AUTH-003 · Límite temporal de intentos

- **Módulo:** Acceso
- **Causa probable:** Se alcanzó el límite de nuevas solicitudes.
- **Qué revisar:** Espera antes de intentar otra vez. No insistas ni solicites varios códigos seguidos. Si el bloqueo continúa, consulta a soporte.

## QX-PER-001 · Operación no autorizada

- **Módulo:** Permisos
- **Causa probable:** El rol, la sede activa o el alcance del perfil no incluyen la acción.
- **Qué revisar:** Confirma que elegiste la sede correcta y pide que revisen el rol existente. No uses cuentas ajenas.

## QX-RED-001 · No se recibió respuesta

- **Módulo:** Conexión
- **Causa probable:** La conexión se interrumpió, el navegador bloqueó una solicitud o el servidor no respondió. El guardado pudo haberse completado.
- **Qué revisar:** Verifica la conexión y consulta el registro o bandeja antes de volver a enviar para evitar duplicados.

## QX-VAL-001 · La aplicación no pudo aceptar la solicitud

- **Módulo:** Validación
- **Causa probable:** Falta un dato, hay un formato inválido o la operación no es válida para el estado actual.
- **Qué revisar:** Revisa el mensaje, los campos obligatorios y el estado del registro antes de corregir y reenviar.

## QX-VAL-002 · Archivo no admitido

- **Módulo:** Adjuntos
- **Causa probable:** El archivo supera el límite del módulo o no cumple con los tipos admitidos.
- **Qué revisar:** Haz una prueba con un archivo de ejemplo del tipo y tamaño indicados. No envíes adjuntos clínicos a soporte para reproducir el error.

## QX-DAT-001 · No se encontró el registro

- **Módulo:** Datos
- **Causa probable:** El registro no está en la vista, el alcance de sede cambió o se consultó una versión que ya no existe.
- **Qué revisar:** Actualiza el listado y revisa sede, filtros y fecha. No crees un registro duplicado.

## QX-DAT-002 · Conflicto de estado o de edición

- **Módulo:** Datos
- **Causa probable:** El registro cambió en otra sesión, ya existe una operación equivalente o hay una restricción por su estado.
- **Qué revisar:** Recarga la vista y verifica la versión vigente. Si ya figura la acción, no la repitas.

## QX-PRO-001 · Programa aún no publicado

- **Módulo:** Programación
- **Causa probable:** La fecha consultada no tiene una publicación disponible.
- **Qué revisar:** Revisa la fecha y la sede seleccionadas. Si corresponde y tienes autorización, publica el programa desde Programación.

## QX-OPS-001 · Falta enfermero responsable del turno

- **Módulo:** Operativo
- **Causa probable:** El movimiento requiere que haya un responsable de turno seleccionado.
- **Qué revisar:** Verifica la sede, el turno y quién está asignado en Operativo; no elijas a alguien solo para saltar el requisito.

## QX-SRV-001 · No se pudo completar la acción

- **Módulo:** Servicio
- **Causa probable:** Se produjo un error no clasificado en el navegador o en el servicio.
- **Qué revisar:** Consulta el resultado antes de repetir. Si persiste, entrega a soporte el código, módulo, hora y pasos sin datos de pacientes.

## QX-SRV-002 · Servicio temporalmente no disponible

- **Módulo:** Servicio
- **Causa probable:** El servidor, un servicio del que depende o el acceso al servicio no respondió correctamente.
- **Qué revisar:** Verifica con soporte el estado del servicio. Si la petición modificaba datos, comprueba primero el registro o bandeja antes de intentar de nuevo.
