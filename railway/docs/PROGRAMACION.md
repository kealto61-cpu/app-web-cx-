# Programación quirúrgica en Railway

## Auditoría de partida

El servicio de cirugía publica la aplicación independiente en Railway desde el directorio `railway/`. No es GEO, ni el servicio de urgencias/hospitalizados. La versión de partida ya contaba con agenda diaria, formulario individual, importación masiva, tablero operativo y exportación CSV. No tenía un formato institucional de impresión para la agenda, una ficha reutilizable de paciente independiente, ni la malla mensual de bloques de especialistas. La edición genérica permitía cambiar fecha y sala sin un flujo específico de reprogramación.

El código del PASP ya contiene las 70 columnas de la matriz institucional, registros de seguimiento, indicadores y exportación de simulación. El acceso directo solo navega al módulo existente. El backend restringe este flujo a `DATA_MODE=SIMULATED`; este cambio **no activa PASP clínico, no migra historias, no cambia sus intervalos ni modifica el esquema original**. La validación del PASP para operación real requiere resolver los casos fallidos preexistentes, confirmar la versión institucional de la matriz y sus plazos, y probar un despliegue aislado antes de migrar datos.

## Uso

El calendario único está en el encabezado. La barra Agenda · Publicado · Pendientes · Malla reemplaza los paneles de navegación. El superadmin ajusta para todos los módulos el fondo, contraste, tipografía, escala y logotipo desde Configuración → Identidad. Los PDF institucionales se administran desde Imprimir → Formatos institucionales; también se puede cargar la plantilla de solicitud de compra.

La agenda se construye en la aplicación, caso por caso. No está disponible la carga masiva. El retiro no borra agendas, pacientes ni adjuntos históricos.

- **Programa publicado:** copia fija del borrador con revisión y fecha de emisión. Las revisiones anteriores siguen consultables. Las correcciones del borrador no cambian copias emitidas. La publicación documental no cambia los estados del tablero operativo.
- **Agenda diaria:** el selector general fija la fecha. Imprimir todos, seleccionar un quirófano para imprimirlo por separado, o sacar un PDF institucional. Sin plantilla, el navegador permite imprimir o guardar como PDF. Por defecto se excluyen cancelados y no se imprimen números de documento.
- **Base de pacientes:** buscar por documento completo, reutilizar datos de una ficha o de una cirugía anterior, o guardar/actualizar la ficha independientemente de la cirugía. Se guardan nombre, documento, teléfono y sexo; no se copia la edad de una cita anterior.
- **Pendientes:** retira un caso aún programado con motivo, sin borrarlo. Permite buscar por procedimiento o CUPS y devolver el mismo caso a una fecha, hora y sala válidas. Las revisiones ya emitidas no se modifican retroactivamente.
- **Insumos:** agrega instrumental, materiales e insumos por caso. Se registra cantidad, unidad, especificación y destino. Desde el caso o por fecha se imprime un reporte de requerimientos para Farmacia o Compras, o una solicitud interna para Compras. Los reportes para gestión omiten nombres, cédulas y teléfonos. El caso también ofrece los formatos históricos internos FR-CE-001 y FR-CE-002 con apertura confirmada; contienen datos del paciente y no se destinan a proveedores. La app no envía el documento ni realiza compras.
- **Malla de especialistas:** seleccionar mes, registrar bloques por sala, médico y hora; se puede repetir el mismo día de la semana hasta fin de mes. Un cruce en cualquiera de las fechas rechaza la serie completa. El botón Programar en un bloque prellena sala, médico, fecha y hora, sin crear el caso automáticamente.
- **Reprogramar:** desde un caso aún programado, seleccionar fecha, hora y sala. Valida choques de paciente, médico y sala. Si hay bloques de malla registrados para esa sala y fecha, el caso debe caber en un bloque del médico. Cambia el mismo registro, no duplica el caso ni mueve cita POP, seguimiento o adjuntos. Para validar cruces por duración, registrar los minutos estimados; los registros antiguos sin duración solo ocupan el minuto programado.
- **Quirófanos:** Superadmin habilita las salas desde Programación. Retirar una sala de la configuración no borra los casos ni la malla histórica; esos registros siguen visibles.
- **Identidad y formatos:** Superadmin administra título, institución, color, código, versión, fecha de publicación, papel, columnas y orden. Programa y malla pueden tener cada uno su propia plantilla PDF en blanco de una página (máximo 2 MiB por archivo). Los márgenes en milímetros ubican el contenido encima del PDF; no es un editor de campos libres. La generación se hace en el navegador, sin enviar los pacientes al proveedor de las librerías.
- **Lector de órdenes:** PDF o imagen con revisión previa al llenado. Señala faltantes y casos ambiguos, no toma la fecha de emisión como fecha quirúrgica, ni el número de historia como documento. Requiere confirmación antes de copiar los campos.

## Pruebas y publicación

- `bun test tests/programming-workspace.test.ts tests/programming-print-model.test.cjs tests/order-reader-browser.test.cjs tests/import.test.ts`.
- Preview en PostgreSQL en memoria: `tests/preview-server.ts`, con secretos sintéticos de sesión en el entorno. Nunca usar una base real para este preview.
- Las tablas nuevas son aditivas: `qx_program_patient` y `qx_program_slot`; se crean en el esquema de la app. El formato institucional reutiliza la configuración interna. No se modifica la máquina de estados de preparación, cirugía, recuperación, alta o acompañantes.
- La rama de producción se despliega automáticamente. Dejar los cambios en una rama de revisión hasta autorización explícita; validar primero con datos sintéticos. Para revertir código, volver al despliegue anterior; conservar las tablas nuevas hasta verificar el impacto de cualquier intervención de datos.

## Farmacia y Compras

- **Programación → Agenda → Insumos → Guardar y enviar a Farmacia.** Guardar sin enviar no genera una solicitud. Los requerimientos con destino Compras van a esa bandeja, independientemente del tipo. Central de Esterilización no se reenvía.
- **Configuración → Usuarios.** Asigne el perfil Compras a una cuenta autorizada. Solo ese rol lee las bandejas y el programa desde Farmacia; las solicitudes se consultan y gestionan como Nueva, En gestión o Atendida.
- **Farmacia → Activar sonido.** Se habilita con un clic por sesión. Con la página abierta, las solicitudes entrantes actualizan el contador y se anuncian con un tono cuando el navegador permite reproducirlo.
- La consulta de programa muestra exclusivamente la última revisión publicada para la fecha, sin modificarla ni incluir identificadores del paciente. Las fechas de los casos en las bandejas reflejan la agenda actual. No se envían correos ni se realizan compras automáticamente.

### Lotes, avisos y firmas de logística

- **Programación → Más → Órdenes de compra / Equipos para Central.** Seleccione el día en el calendario. La vista previa reúne los requerimientos guardados con destino Compras, o los equipos e instrumental marcados para Central y consignados en la ficha. **Firmar y enviar lote** envía los casos sin duplicar lo que ya llegó sin cambios.
- El administrador asigna cuentas individuales a **Programación**, **Farmacia**, **Compras** o **Central de Esterilización**. Cada área firma únicamente el recibido de sus propias bandejas. Compras conserva la consulta de las bandejas de Farmacia sin firmar en su nombre.
- **Mi firma** guarda una imagen asociada al usuario autenticado, con nombre, documento y cargo. Enviar y marcar recibido conservan una copia inmutable en el comprobante; editar la firma no cambia envíos anteriores.
- Una cancelación, reprogramación, cambio de sala o retiro a pendientes avisa a las áreas que recibieron requerimientos del caso. El aviso genera una nueva entrada con horario anterior y, cuando aplica, horario nuevo. Las entradas anteriores no se borran y no requieren un nuevo acuse si ya fueron sustituidas.
- **Ver / imprimir** abre el comprobante de la entrada seleccionada. Una notificación automática se identifica como del sistema; no se le asigna firma manuscrita de envío. El envío es interno y no ejecuta una compra.
- **Configuración → Identidad.** Cargar el logo propone colores legibles. El fondo y la paleta quedan editables; guardar aplica la identidad al ingreso y a los módulos internos.

### Disponibilidad de especialistas

- **Configuración → Usuarios:** crear una cuenta individual con perfil **Especialista**. Registrar el nombre completo y usar **Servicio** para la especialidad que aparecerá en la malla. El primer ingreso con el PIN temporal exige cambiarlo. Esta cuenta no puede abrir módulos clínicos, la agenda de pacientes ni la bandeja de otros especialistas.
- **Programación → Malla de especialistas → Solicitudes de especialistas:** habilitar fecha, quirófano y rango. La repetición semanal aplica únicamente al mes seleccionado. Cerrar una franja impide nuevas postulaciones y conserva los turnos aprobados.
- **Mis turnos:** consultar un mes, elegir una franja libre completa o ajustar la hora dentro de ella y enviar. Consultar el estado en la misma pantalla.
- **Aprobar:** vuelve a comprobar el quirófano, cruces del especialista y casos ya programados; inserta el bloque en la malla en la misma transacción. Las postulaciones que se cruzan con el nuevo bloque quedan no disponibles. La aprobación no republica el programa de pacientes. Para corregir un bloque aprobado, retirarlo de la malla (se informa en «Mis solicitudes») y recibir una nueva postulación.

### Sedes

- **Configuración → Gestionar sedes**: el superadministrador crea la sede con sus quirófanos iniciales o cambia su nombre. La sede principal conserva agenda e información previas. Los usuarios anteriores conservan acceso a la principal; en **Configuración → Usuarios**, marca las sedes autorizadas para cada cuenta.
- **Sede**, junto a la fecha, cambia el contexto completo y conserva el día al navegar. Las agendas y mallas, publicaciones, bandejas y seguimiento se consultan por sede; la ficha del paciente, el ingreso y la firma personal se comparten dentro de la misma institución.
- **Reprogramar → Sede destino** permite trasladar un caso programado o pendiente que aún no inició atención. Exige motivo, permiso en ambas sedes y quirófano habilitado. Comprueba cruces de sala, paciente y especialista. Se conserva el identificador del caso, los soportes, los requerimientos y el seguimiento; origen y destino registran el traslado. La publicación previa no se reescribe; se publica una nueva revisión explícitamente cuando corresponda.
- Las tablas operativas de cada sede viven en un espacio separado dentro del mismo PostgreSQL. El registro institucional de fichas y cuentas no se duplica. El traslado usa una sola transacción y no dispara una orden externa. Los avisos logísticos previos conservan su historial y generan un aviso de retiro en origen y reprogramación en destino si ya habían sido enviados.

### Formatos quirúrgicos aprobados

- **FR-CE-002 V05:** Imprimir todos o por quirófano. El programa sale horizontal, con una franja por sala y CUPS antes de procedimiento. Cada CUPS adicional tiene una línea propia bajo el mismo caso. Edad antes de cédula; G/R/L, duración en horas, instrumental/insumos/equipos separados y observaciones en la última línea. La revisión publicada fija los datos al publicar; no se completan retrospectivamente revisiones antiguas sin esos campos.
- **FR-CE-004 y FR-CE-005 V04:** mallas mensuales por especialidad y anestesiología. En la malla, seleccione la especialidad que quiere imprimir. Registre los bloques de anestesia con especialidad **Anestesiología**; la cobertura se muestra solo si el rango horario cubre al caso.
- **FR-CE-006 V03:** un consolidado por mes y sede, en A1 horizontal, por QNO y franja de 07:00 a 19:00. Las franjas quirúrgicas sin cobertura de anestesia muestran «Pendiente asignar anestesiólogo». Los demás horarios siguen disponibles en la malla de especialistas.
- **FR-CE-001 V02:** solicitud interna de compra/insumos, por caso, sin nombre ni documento del paciente. No constituye orden de compra. **FR-CE-003 V01:** las tres secciones del informe gerencial muestran «No evaluable» cuando no hay dato o el indicador de la aplicación tiene un denominador diferente.
- Los formatos nativos toman nombre, logo, colores y tipografía de **Identidad** al imprimir. Las plantillas PDF externas opcionales se imprimen por separado; los logotipos que ya forman parte de su imagen no pueden reemplazarse automáticamente. Los códigos y versiones de diseño no sustituyen la fecha oficial de publicación documental.
- Las **fichas de token** y el **afiche QR general** conservan el token y el QR, utilizan el logo institucional de Identidad y mantienen negro sobre blanco para escanear. También se aplica la marca a los reportes descargables anteriores.
