# Soporte técnico de QX360

- El personal con permiso de reportar selecciona destino, sede/área y elemento. El nombre del reportante se toma de la sesión. El catálogo reconoce instalaciones fijas, equipos e insumos, sin alterar el inventario diario ni la programación quirúrgica.
- Los roles Sistemas, Biomédicos y Mantenimiento gestionan únicamente los tickets de su departamento en sus sedes autorizadas y los propios que hayan reportado. Cada técnico usa su cuenta individual. No se crean cuentas ni se comparten claves al desplegar.
- Se conserva folio, hora, responsable, estado e historial. La gestión externa es una anotación; no envía correos ni otra comunicación externa. Cuando se remite un ticket a Compras, ese perfil puede recibirlo y dejar constancia sin desplazar al responsable técnico.
- Cada ticket se descarga como PDF desde su ficha. No debe contener datos de pacientes. La señal visual aparece en navegación; el sonido, si se activa y el navegador lo permite, funciona mientras la aplicación está abierta. No es un sistema de alarma clínica.
- Permisos independientes: `TICKETS_REPORTAR`, `TICKETS_GESTIONAR`, `TICKETS_CATALOGO`, `TICKETS_INDICADORES`. El indicador es agregado y no otorga acceso a tickets individuales.
- Cada sede conserva sus datos en el esquema ya creado por QX360. La inicialización solo añade tablas e inserta roles nuevos si no existen; no modifica usuarios, tickets, inventarios previos ni datos asistenciales.

Prueba HTTP desechable: `cd railway && bun run tests/technical-ticket-http.ts`.

### Distribución de accesos
Soporte técnico abre el reporte al escoger la tarjeta de destino. Cerrar sin enviar conserva las tarjetas. La bandeja general es solo para Sistemas, Mantenimiento y Biomédicos, y cada perfil lista su propia dependencia. El sonido está dentro de esa bandeja. Compras conserva sus remisiones en su propio módulo, sin acceso a las demás bandejas. Catálogo e indicadores van a Configuración e Indicadores respectivamente, con sus permisos previos.
