const CATALOG = [
  {
    "code": "QX-AUTH-001",
    "title": "Sesión vencida o no disponible",
    "module": "Acceso",
    "cause": "La sesión expiró, fue cerrada o ya no está vigente.",
    "review": "Vuelve a entrar desde el enlace institucional. Si se repite a mitad de una acción, anota la hora y el módulo."
  },
  {
    "code": "QX-AUTH-002",
    "title": "No se validó el segundo factor",
    "module": "Acceso",
    "cause": "El código de autenticación o respaldo no se pudo validar.",
    "review": "Revisa la hora automática de tu dispositivo o usa el procedimiento institucional de recuperación. No compartas el código."
  },
  {
    "code": "QX-AUTH-003",
    "title": "Límite temporal de intentos",
    "module": "Acceso",
    "cause": "Se alcanzó el límite de nuevas solicitudes.",
    "review": "Espera antes de intentar otra vez. No insistas ni solicites varios códigos seguidos. Si el bloqueo continúa, consulta a soporte."
  },
  {
    "code": "QX-PER-001",
    "title": "Operación no autorizada",
    "module": "Permisos",
    "cause": "El rol, la sede activa o el alcance del perfil no incluyen la acción.",
    "review": "Confirma que elegiste la sede correcta y pide que revisen el rol existente. No uses cuentas ajenas."
  },
  {
    "code": "QX-RED-001",
    "title": "No se recibió respuesta",
    "module": "Conexión",
    "cause": "La conexión se interrumpió, el navegador bloqueó una solicitud o el servidor no respondió. El guardado pudo haberse completado.",
    "review": "Verifica la conexión y consulta el registro o bandeja antes de volver a enviar para evitar duplicados."
  },
  {
    "code": "QX-VAL-001",
    "title": "La aplicación no pudo aceptar la solicitud",
    "module": "Validación",
    "cause": "Falta un dato, hay un formato inválido o la operación no es válida para el estado actual.",
    "review": "Revisa el mensaje, los campos obligatorios y el estado del registro antes de corregir y reenviar."
  },
  {
    "code": "QX-VAL-002",
    "title": "Archivo no admitido",
    "module": "Adjuntos",
    "cause": "El archivo supera el límite del módulo o no cumple con los tipos admitidos.",
    "review": "Haz una prueba con un archivo de ejemplo del tipo y tamaño indicados. No envíes adjuntos clínicos a soporte para reproducir el error."
  },
  {
    "code": "QX-DAT-001",
    "title": "No se encontró el registro",
    "module": "Datos",
    "cause": "El registro no está en la vista, el alcance de sede cambió o se consultó una versión que ya no existe.",
    "review": "Actualiza el listado y revisa sede, filtros y fecha. No crees un registro duplicado."
  },
  {
    "code": "QX-DAT-002",
    "title": "Conflicto de estado o de edición",
    "module": "Datos",
    "cause": "El registro cambió en otra sesión, ya existe una operación equivalente o hay una restricción por su estado.",
    "review": "Recarga la vista y verifica la versión vigente. Si ya figura la acción, no la repitas."
  },
  {
    "code": "QX-PRO-001",
    "title": "Programa aún no publicado",
    "module": "Programación",
    "cause": "La fecha consultada no tiene una publicación disponible.",
    "review": "Revisa la fecha y la sede seleccionadas. Si corresponde y tienes autorización, publica el programa desde Programación."
  },
  {
    "code": "QX-OPS-001",
    "title": "Falta enfermero responsable del turno",
    "module": "Operativo",
    "cause": "El movimiento requiere que haya un responsable de turno seleccionado.",
    "review": "Verifica la sede, el turno y quién está asignado en Operativo; no elijas a alguien solo para saltar el requisito."
  },
  {
    "code": "QX-SRV-001",
    "title": "No se pudo completar la acción",
    "module": "Servicio",
    "cause": "Se produjo un error no clasificado en el navegador o en el servicio.",
    "review": "Consulta el resultado antes de repetir. Si persiste, entrega a soporte el código, módulo, hora y pasos sin datos de pacientes."
  },
  {
    "code": "QX-SRV-002",
    "title": "Servicio temporalmente no disponible",
    "module": "Servicio",
    "cause": "El servidor, un servicio del que depende o el acceso al servicio no respondió correctamente.",
    "review": "Verifica con soporte el estado del servicio. Si la petición modificaba datos, comprueba primero el registro o bandeja antes de intentar de nuevo."
  }
] as const;
const TECHNICAL_ROLES = new Set(['SISTEMAS', 'MANTENIMIENTO', 'BIOMEDICOS']);
export function getErrorGuide(role: string, permissions: unknown): typeof CATALOG | null {
  if (role === 'SUPERADMIN') return CATALOG;
  return TECHNICAL_ROLES.has(role) && Array.isArray(permissions) &&
    (permissions.includes('TICKETS_GESTIONAR') || permissions.includes('*')) ? CATALOG : null;
}
