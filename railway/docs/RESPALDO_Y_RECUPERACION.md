# Respaldo y recuperación · Sistema Integral de Gestión Quirúrgica

**No activar frecuencias como parte de esta entrega.** Esta guía describe opciones para cuando la institución autorice producción; en el ensayo se usa el respaldo manual o simulado.

## Política propuesta para el piloto

| Control | Criterio inicial |
|---|---|
| Copia automática del volumen PostgreSQL | Diaria (cada 24 horas, 6 días de retención) y semanal (cada 7 días, 27 días). Activar mensual (89 días) si la política y el presupuesto institucional lo requieren. |
| Pérdida máxima objetivo (RPO) | Hasta 24 h con copias diarias exitosas; no es una garantía. Si la institución requiere minutos, evaluar PITR y verificar el atraso del archivo WAL. |
| Tiempo máximo objetivo (RTO) | Definir y medir con una restauración real aislada antes de operar. Registrar tiempo desde la decisión hasta la validación del servicio. |
| Seguimiento | Confirmar primera copia automática y fecha de última copia válida; escalar si no hay copia dentro de la ventana pactada. Ensayar recuperación mensualmente y después de cambios mayores. |

## Activación controlada en Railway

1. Verificar el proyecto, entorno y servicio PostgreSQL que tiene el volumen montado. No aplicar la configuración al servicio web ni modificar variables de la aplicación.
2. En el servicio PostgreSQL, abrir **Backups**, comprobar la copia manual y sus fechas de creación y expiración. Registrar el estado previo y la aprobación operativa/presupuestal.
3. Habilitar **Daily** y **Weekly**. Si Railway deja cambios por aplicar, verificar que el único efecto sea la programación del volumen; no confirmar ningún cambio ajeno. Releer la configuración, confirmar las dos frecuencias y comprobar posteriormente la primera copia automática. No considerar cerrado el hallazgo solo por haber habilitado el selector.
4. Revisar el consumo tras el primer ciclo. Railway factura los bloques exclusivos de los respaldos incrementales a la tarifa de volumen de **USD 0,15 por GB‑mes**, prorrateada por minuto. Ejemplo ilustrativo: mantener 1 GB de datos exclusivos durante un mes equivale a USD 0,15 de consumo, sin contar el volumen activo, almacenamiento externo, impuestos ni otros recursos. El monto real depende de cuánto cambia la base y cuánto se retiene.
5. Para uso clínico, acordar una copia independiente, cifrada y con accesos y retención aprobados por la institución. Guardar las llaves en el gestor de secretos institucional, no junto al archivo. Una copia del mismo volumen no protege contra su borrado completo. No copiar bases clínicas a carpetas de desarrollo.

## Restauración sin modificar producción

- **No pulsar «Restore» sobre PostgreSQL en producción como prueba:** el procedimiento nativo prepara otro volumen para el mismo servicio y, si se confirma, cambia el volumen activo y vuelve a desplegarlo. Railway limita esa restauración al mismo proyecto y entorno de la copia.
- Ensayar la restauración nativa con un PostgreSQL desechable, con datos ficticios y su propio respaldo, en un entorno de validación separado. Antes de aplicar cambios verificar que ningún servicio productivo depende del destino. Deshabilitar en la copia correos, alertas, tareas y servicios externos; no heredar credenciales de producción. Si ya se aprobó e inició PITR, su recuperación crea un servicio hermano; una eventual conmutación a él debe ser una decisión separada.
- Alternativa institucional: restaurar una **copia lógica cifrada** a otra base privada creada para el ensayo, usando herramientas de PostgreSQL compatibles; no cambiar la URL de base de ningún servicio activo. Autorizar antes cualquier réplica que pudiera contener datos clínicos. No confiar en que restaurar los datos restaure de forma segura secretos, sesiones o integraciones.
- Comprobar fecha del corte y RPO, tiempo de recuperación, presencia y conteos por esquema/sede, llaves y relaciones, programa publicado y revisiones, agenda, casos e historial, llamadas PASP, adjuntos y permisos. Confirmar que las escrituras posteriores a la copia no aparecen y que el origen no cambió. Retener evidencia únicamente agregada, sin datos identificables; eliminar el entorno desechable mediante el procedimiento aprobado.
- Si el resultado no coincide, conservar el respaldo, registrar la diferencia, probar otra copia y no conmutar. Solo una ventana aprobada de incidente puede autorizar conmutación o cambios productivos.

## Ensayo reproducible y resultado

Desde `railway/`, tras instalar dependencias:

```sh
bun run scripts/backup-restore-drill.ts
```

Crea en memoria dos esquemas sintéticos en PGlite, captura una copia, verifica SHA-256 y que un archivo alterado no pase el control, aplica una pérdida simulada **posterior** a la captura y abre la copia en otro motor. Comprueba separación por sede, caso quirúrgico, historial PASP, programa publicado, adjunto binario y auditoría/secuencia, sin archivos persistentes ni conexión a Railway. Ensayo ejecutado el 12 de diciembre de 2026: **aprobado**. No sustituye una restauración nativa del proveedor.

La última auditoría del servicio PostgreSQL observó una copia manual del 12 de diciembre (05:30 h de Colombia) y ninguna frecuencia programada. En este trabajo no se modificó Railway ni se restauró un volumen del proyecto. Antes de cerrar el hallazgo de producción, verificar la frecuencia, la primera copia automática y el acta de restauración nativa o lógica en infraestructura aislada.

Referencias verificadas el 12 de diciembre de 2026: [Copias de Railway](https://docs.railway.com/volumes/backups), [precios y consumo](https://docs.railway.com/pricing/plans#resource-usage-pricing), [recuperación a un punto en el tiempo](https://docs.railway.com/volumes/point-in-time-recovery).

## Copia externa cifrada si el plan no habilita programación nativa

El respaldo externo utiliza `scripts/external-backup.sh` y funciona sin depender de la función de copias programadas de Railway. **No se ha configurado destino, activado tarea ni transferido una copia**. El destino debe estar fuera del proyecto Railway y ser aprobado por la institución (cuenta, región, retención, evaluación de proveedor y costo). La plataforma de almacenamiento y el ejecutor se facturan según proveedor; no habilitar ni contratar por defecto.

### Preparación única

1. **Almacenamiento:** elegir bucket S3 o compatible privado, con bloqueo de acceso público, versionamiento y preferiblemente retención inmutable según política. Validar que admite `PutObject` con `If-None-Match: *` y metadatos; la herramienta no ignora un rechazo. Limitar el emisor a escritura en el prefijo; dar lectura solo a otra identidad para recuperación. No otorgar eliminación, cambios de políticas o permisos de bloqueo al emisor. Registrar el hostname exacto del proveedor, bucket y prefijo aprobados. No sirven URLs con credenciales, parámetros, rutas de objetos, IP ni HTTP.
2. **Cifrado:** generar un par `age` X25519 **en el equipo autorizado de recuperación** con `age-keygen`. Custodiar la llave privada y su copia de contingencia fuera del ejecutor de respaldo y fuera del bucket. El ejecutor recibe exclusivamente la llave pública `age1…`. El dump pasa directamente de `pg_dump` a `age`; el original sin cifrar no se escribe en disco. El SHA-256 valida los bytes recuperados; no sustituye una firma del emisor, por lo que el bucket y los permisos de escritura son parte de la confianza.
3. **PostgreSQL:** usar un ejecutor con red privada hacia PostgreSQL y salida HTTPS al destino. No abrir un proxy público. Usar un rol de respaldo dedicado con lectura de datos y objetos del esquema requeridos, sin escritura ni permisos de administración; comprobar permisos de lectura en tablas y secuencias de todas las sedes, incluidos nuevos esquemas. El script exige TLS `verify-full`; el hostname y la CA deben corresponder al certificado presentado por el servidor. Si el certificado de la red privada no se puede validar, corregir certificado/CA o usar un intermediario privado autorizado que garantice TLS; no cambiar a `require`/sin verificación para hacer pasar la tarea. Usar un `pg_dump` de igual versión mayor a la del servidor, o una posterior compatible.
4. **Secretos:** las credenciales S3 se inyectan por identidad de ejecución o gestor de secretos; no usar parámetros visibles. El archivo libpq y su `passfile` deben tener permiso 0600, sin enlazar archivos editables por terceros. El nombre de servicio y la llave **pública** se pueden inyectar por configuración; nunca publicar el `passfile` ni llaves privadas.
5. **Retención y vigilancia:** configurar en el proveedor la retención, versionado, bloqueo y alertas. Configurar una ejecución diaria sin simultaneidad, con límite de tiempo y alerta por código distinto de cero. Confirmar primer ID/hash y que la cuenta de recuperación puede descargar el objeto y restaurarlo; probar el procedimiento de manera periódica sin producción. Corregir la causa del fallo antes de repetir una subida incierta; un objeto podría haberse recibido antes de perderse la respuesta.

Ejemplo de archivo **privado** `PGSERVICEFILE` (valores de muestra):

```ini
[qx_respaldo]
host=postgres.railway.internal
port=5432
dbname=railway
user=qx_backup_reader
sslmode=verify-full
sslrootcert=/run/secrets/postgres-ca.pem
passfile=/run/secrets/qx-backup.pgpass
connect_timeout=10
```

Ejecutor (cargar las credenciales AWS de forma privada; necesita AWS CLI v2, `age`, Python 3, cliente PostgreSQL y GNU coreutils):

```sh
export PGSERVICE=qx_respaldo PGSERVICEFILE=/run/secrets/qx-pg-service.conf
export QX_BACKUP_ENDPOINT=https://s3.dominio-del-proveedor.example
export QX_BACKUP_BUCKET=nombre-privado-seleccionado QX_BACKUP_PREFIX=qx/entorno
export QX_BACKUP_RECIPIENT='clave-publica-age-real'
bash scripts/external-backup.sh backup
```

El sufijo privado por defecto es `.railway.internal`; otro sufijo privado y aprobado puede configurarse con `QX_BACKUP_DB_PRIVATE_SUFFIX`. El script solo admite objetos de hasta 5 GB por operación, y reserva ese espacio temporal para el archivo cifrado. Si se supera, no sube la copia; ampliar el procedimiento a transferencia multipartes conservando integridad, autenticación y controles de retención.

### Ensayo con la copia externa

- Preparar un PostgreSQL independiente en el equipo autorizado, **sin túneles, reenvíos ni credenciales productivas**, accesible solo en `127.0.0.1`, con una cuenta local de ensayo capaz de crear bases pero que no sea superusuario. La cuenta de almacén debe tener solo lectura. La instancia se marca previamente, **solo en el servidor desechable**, como administrador local: `ALTER DATABASE postgres SET qx.restore_drill = 'isolated';`. El marcador reduce errores operativos, no reemplaza la separación de red.
- Pasar el puerto con `QX_RESTORE_LOCAL_PORT` si no es 5432; las credenciales locales van en un `PGPASSFILE` dedicado. Usar `QX_RESTORE_TMPDIR` sobre RAM o volumen temporal cifrado con espacio suficiente: solo ahí se crea el dump descifrado, y se elimina tras la ejecución (el borrado no equivale a borrado seguro en disco).
- Cargar los mismos valores de destino, el ID informado por el emisor, y ejecutar:

```sh
export QX_BACKUP_IDENTITY_FILE=/run/secrets/qx-age-identity.txt
export QX_RESTORE_LOCAL_CONFIRM=POSTGRES_LOCAL_DESECHABLE
bash scripts/external-backup.sh restore-drill ID_COPIA
```

Se verifica la marca local primero; luego se descarga, comprueba el hash, autentica el descifrado completo y valida el archivo **antes** de crear una base aleatoria nueva con `template0`. Restaura en una sola transacción sin importar roles ni permisos del origen. Solo imprime el número de tablas, nunca filas. La comprobación funcional, administración de claves, traslados de datos y cualquier conmutación siguen requiriendo el procedimiento anterior. El operador limpia la base de prueba una vez validada; el script nunca borra bases ni objetos remotos.

Verificación del flujo del script con dobles locales de las herramientas: rechazó HTTP, origen sin sufijo privado, sobreescritura y destino no marcado; restauró el fixture a un nombre nuevo y no creó base con bytes alterados. No fue una prueba real del proveedor, de `age` ni de `pg_dump`; conservar como prueba distinta del ensayo PGlite de arriba. [Escrituras condicionales de S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html).
