# Simulacro de Sistema Integral de Gestión Quirúrgica

Ejecutar desde `railway/`, con Bun 1.3.6. Usar exclusivamente la base desechable de pruebas. No enlazar Railway ni introducir datos, PIN o correos reales.

```sh
bun install --frozen-lockfile --ignore-scripts --omit=optional
bun run vendor:prepare
DATA_MODE=SIMULATED bun test
bun run tests/quirurgico-simulation-http.ts
bun run tests/auth-security-http.ts
bun run scripts/backup-restore-drill.ts
```

El flujo HTTP usa un único caso ficticio: malla, asignación de cirujano, publicación, preparación, quirófano, recuperación, alta, dos intentos PASP y datos para ambos formatos. Verifica que el portal público no devuelva identificadores y que el consolidado PASP no incluya el documento. El mismo caso, su publicación y las llamadas se abren en otra base desde una copia cifrada; una alteración del archivo hace fallar la autenticación del cifrado.

El simulacro de acceso verifica PIN, recuperación por correo ficticio, autenticador y conservación del segundo factor. No se envía correo real.

Para reproducir el lector de órdenes con un PDF exclusivamente gráfico y el parser de XLSX, ver [lector local](LECTOR_LOCAL.md). La generación de los PDF PASP y la impresión del programa se comprueban en navegador de prueba. No es una prueba de impresora física.

En **Configuración → PASP → Plazos de llamadas**, el administrador con permiso PASP puede modificar 24 horas y día 5. La regla nueva se guarda con motivo y se aplica a episodios nuevos. En **Acceso y respaldos**, Superadmin consulta el estado del correo, accede a usuarios y encuentra la gestión de copias. El correo de recuperación y el autenticador se inscriben desde la cuenta de cada persona.

La copia cifrada del simulacro usa AES-GCM y una base desechable. No certifica `pg_dump`, el proveedor S3 ni la política de restauración en Railway. Para esos pasos, consultar [respaldo y recuperación](RESPALDO_Y_RECUPERACION.md).
