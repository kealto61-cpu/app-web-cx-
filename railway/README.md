# Railway · QX360 6.0.0 r6

El servicio existente publica este directorio desde GitHub `main`, con `Dockerfile`, Bun 1.3.6 y PostgreSQL. No necesita Apps Script ni una conexión a Google Drive.

## Variables privadas

Configure en Railway, sin guardarlas en Git:

- `DATABASE_URL`: conexión privada a PostgreSQL.
- `DATA_MODE=SIMULATED` para demostraciones. Conservar el piloto separado de la instalación institucional.
- `DATA_MODE=PRODUCTION` para la instalación institucional con esquema dedicado, por defecto `qx_app`. Configurar claves propias, credencial de arranque y dominio HTTPS. No reutilizar un esquema de prueba ni cambiar de modo sobre la misma base de datos.
- `DEMO_ADMIN_PIN`: PIN alfanumérico de 4 a 16 caracteres para la cuenta ficticia `demo` en su primera inicialización. El código valida el PIN y almacena su hash; no lo muestra en registros.
- `PORT`: Railway lo proporciona al contenedor.

`qx_simulation` se crea de forma aditiva. Al iniciar se conservan los registros y ediciones ya existentes en ese esquema. Se inicializan seis pacientes claramente ficticios, la cuenta `demo`, un catálogo educativo y series MCI simuladas. Las llamadas PASP se crean desde la página. No se leen tablas de pacientes reales ni se importan datos históricos.

La cuenta se conserva entre despliegues: cambiar `DEMO_ADMIN_PIN` no reemplaza un PIN que ya fue cambiado dentro de la aplicación.

## Ficha y seguimiento posoperatorio

La afiliación vigente se registra en la ficha del paciente por documento. Se cifra en el registro institucional y se edita con permiso de Programación. El rango lo registra el usuario según la información de la entidad, sin calcular tarifas ni inferir exenciones.

En producción PASP inicia sin episodios ni guías de ejemplo. La institución configura sus guías. El alta de una cirugía realizada genera un episodio si los datos son suficientes. La cola permite completar el registro desde una cirugía verificada de la sede. El servidor separa los orígenes por esquema. La creación de tablas es aditiva y no convierte pacientes ficticios.

Para comprobar la ruta institucional sin consultar servidores, ejecutar `bun tests/pasp-institutional.ts` en un proceso independiente con PGlite. En el entorno de destino, validar permisos, horarios, fichas, descargas y recuperación de respaldos con datos ficticios antes del uso asistencial.

## Ejecución local

```sh
bun install --frozen-lockfile
bun test
bun run server.ts
```

La ejecución normal necesita las variables anteriores y PostgreSQL. `tests/preview-server.ts` es una alternativa local con PostgreSQL en memoria y datos ficticios; no forma parte del contenedor publicado.

El contenedor instala únicamente dependencias de ejecución. Las pruebas usan PGlite para verificar transacciones, permisos, fichas por llamada, idempotencia, adendas, programación, configuración e indicadores.

## Publicación

El servicio web existente usa raíz `/railway`, `Dockerfile`, inicio `bun run server.ts` y comprobación `/health`. La integración nativa con GitHub despliega cada cambio en `main`. La definición de infraestructura en `../.railway/railway.ts` administra únicamente el servicio web y conserva las variables privadas; no administra ni elimina otros servicios.

## Uso

Entre con la cuenta de demostración. **Seguimiento postoperatorio** contiene dos submódulos independientes: **Seguimiento de llamadas** y **Cuidados POP**. La lista de llamadas incluye cirugías realizadas de cualquier fecha, incluso sin episodio registrado. Al iniciar la primera llamada se crea el episodio enlazado a esa cirugía; guardar la primera habilita la segunda. La tercera es opcional: se programa con fecha, hora opcional y motivo desde el formulario de la segunda, o después de registrar la segunda. Cada intento tiene su propia ficha e ID, y las adendas conservan el registro original. La agenda se puede reprogramar antes de registrar la tercera, con control de versión e historial; no sustituye llamadas ya registradas.

La lista muestra pendientes, pacientes sin llamadas, vencidos, pendientes para hoy y próximos; admite búsqueda por nombre/documento/teléfono/procedimiento, especialidad, estado del episodio, próxima llamada (1/2/3), último contacto y rangos independientes de fecha de cirugía o de llamada programada. La fecha del encabezado de la aplicación no limita esta lista. Las fechas de primera y segunda llamada respetan el calendario PASP configurado. La tabla tiene desplazamiento horizontal y vertical, encabezados fijos y acceso directo a cada llamada. Los episodios cerrados no generan pendientes y pueden consultarse con Todos los pacientes.

**Cuidados POP** conserva el buscador educativo por procedimiento y anestesia. Revise los eventos en **Coordinación** y los campos, listas, reglas y cuidados en **Configuración**. El portal de acompañantes consulta un token individual y recibe avisos mientras está abierto; esta versión no activa servicios de notificación de pago.

Los episodios nuevos proponen la primera llamada 24 horas después del fin real de cirugía cuando hay hora verificable y la segunda en el quinto día calendario posoperatorio, habilitada tras registrar la primera. Sin hora verificable se programa la fecha sin asignar una hora. No se reescriben fichas ni fechas ya registradas. En Configuración → PASP → Plazos de llamadas, un administrador con permiso PASP puede cambiar las horas y el día posoperatorio, con motivo y auditoría. Cada episodio conserva la regla con la que fue creado.

La exportación de matriz mantiene los 70 campos originales para las primeras dos llamadas. **Consolidado PDF** (FR-CE-007) y **Ficha PDF** (FR-CE-008) se generan desde Seguimiento con la identidad de la sede activa y permiso de descarga. El consolidado usa códigos PASP, no nombres, documentos ni teléfonos. Las fichas adicionales y adendas permanecen en el historial por episodio. Los indicadores incluyen los intentos y llamadas adicionales según el denominador documentado de cada medida.

El seguimiento admite únicamente cirugías realizadas. Al crear el episodio puede seleccionar un caso operado de la fecha de cirugía visible o registrar manualmente una cirugía ya realizada. La carga masiva y el formulario de paciente conservan `FECHA CITA POP` y `HORA CITA POP`, editables antes de importar; los campos se trasladan al seleccionar el caso operado. Los datos ausentes permanecen vacíos. Un caso quirúrgico tiene un episodio y cada llamada o intento tiene su propia ficha.

Las descargas admiten `RANGO` (`from` y `to` inclusivos), `MES` (`month=AAAA-MM`), `ANIO` (`year=AAAA`) y `DIA`. Los indicadores se calculan sobre el periodo completo; MCI usa los registros diarios, muestra desglose mensual y no promedia porcentajes. Las fuentes faltantes y revisiones heredadas sin registro verificable se presentan como no evaluables. Configuración incorpora listas, fichas técnicas/metas, presentación, actualización del portal y criterio de cita POP, con revisión concurrente y trazabilidad.

Productividad por enfermero jefe: KPI y descarga KPI_ENFERMERIA desglosan cirugías realizadas por responsable preservado al registrar OPERADO. La evidencia histórica de Auditoría puede identificar registros anteriores; los que no tienen evidencia quedan sin atribuir. PASP_PRODUCTIVIDAD_ENFERMERIA mide fichas e intentos, contactos efectivos y pacientes contactados por autor autenticado y por fecha real de llamada. Adendas y guardados repetidos no suman actividad; sin horas trabajadas verificables la productividad por hora es No evaluable. Se mantienen 70 medidas vigentes y 19 reportes agregados.

KPI incorpora productividad, cancelaciones y tasas por especialista registrado. Realización = realizadas / programadas netas; cancelación = canceladas / programadas brutas. Denominador cero e inconsistencias operado/cancelado se muestran como No evaluable según corresponda. Cada medida por especialista tiene su descarga por período.

La tarjeta intraoperatoria se configura en **Configuración → Operativo**: ingreso a QNO, salida de QNO y cierre de Recuperación. El selector permite diligenciamiento Electivo u Obligatorio (inicialmente Electivo). En modo Obligatorio se exige el registro completo antes de salir de QNO o cerrar Recuperación. En modo Electivo, «Continuar sin completar» permite avanzar y «Registro QX» guarda observaciones parciales sin trasladar al paciente. Los datos ausentes no equivalen a respuestas negativas. Los mensajes para acompañantes son editables y ninguno es obligatorio, incluidos Alta y Hospitalización. «Habilitar todos» activa la lista antes de guardar; los borradores sin texto no se envían.

El indicador de cancelaciones agrupa exclusivamente por el motivo seleccionado en la lista. La tabla y la descarga KPI_CANCELACIONES asocian ese motivo a cada motivo específico y su conteo. Las observaciones generales se conservan como notas y no crean categorías. Los registros históricos se consultan desde qx_cancellations; si no existe selección verificable, se informa SIN MOTIVO SELECCIONADO sin inferirla del texto libre.
