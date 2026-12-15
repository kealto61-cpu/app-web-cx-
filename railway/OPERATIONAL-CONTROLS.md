# QX360 · Control operativo de cirugía

Adaptación de los siete documentos V02 de UROMÉDICOS IPS (14/12/2026, propuesta). Los PDF salen de registros guardados y conservan sus códigos. El FR-CE-013 queda retirado del flujo activo: el resultado y la foto corresponden al chequeo FR-CE-012. Este módulo no sustituye programación, Operativo, PASP, mantenimiento ni protocolos de respuesta clínica.

| Código | Qué registra y exporta |
|---|---|
| FR-CE-009 y 015 | Ubicación y franja, fecha/hora Colombia, °C, %HR, reporte de desvío y trazo manual. Oficio horizontal con días reales y dos gráficas, sin rellenar datos ni asumir límites. |
| FR-CE-010 | Una fila por aseo de área. Nombre de Servicios Generales, auxiliar que registró, y revisión del profesional asignado para esa sede y fecha. Se distingue el terminal diario del profundo semanal; el semanal no sustituye el diario. |
| FR-CE-011 | Aseo del carro, firmado por un solo responsable autorizado. |
| FR-CE-012 | Matriz mensual C/NC por carro, sello o NC y motivo, firma y referencia por día a la evidencia privada del mismo registro. La foto no valida por sí sola el estado del equipo. |
| FR-CE-014 y 016 | Conteo por referencia/unidad/lote, previsto vs. contado, lote/vencimiento, observaciones y firmas. En el carro, próximo conteo y cambio de sellos. Si el insumo tiene varios lotes solo se imprime una vez su meta por unidad. Las instalaciones fijas siguen en Soporte técnico. |

## Puesta en marcha del simulador

1. Superadministrador → **Control operativo → Configuración**. Los quirófanos configurados, Preparación, Recuperación y Bodega vienen como ubicaciones; los demás lugares y carros se crean por sede. Bodegas y carros no requieren puesto fijo.
2. Registrar los criterios locales del carro y, si están aprobados, los rangos de cada lugar. Sin rangos se guarda la medición como **no evaluada**, no como conforme. El sistema no define parámetros, frecuencias obligatorias, existencias ni configuración del desfibrilador.
3. Autorizar los cargos con permisos específicos: registrar áreas, registrar carros, validar aseos, configurar o exportar. El perfil de auxiliar de control no recibe acceso a pacientes. Se requiere que el auxiliar firme personalmente. Un firmante adicional, cuando realmente comparte el conteo, se documenta como participante identificado por nombre y trazo capturado en presencia, no como una sesión autenticada aparte.
4. Asignar el jefe del día en la configuración del módulo. Debe ser enfermero profesional activo con sede autorizada. La revisión se verifica del lado del servidor, no permite validarse a sí mismo y preserva el registro devuelto. Las firmas manuscritas se asocian a la sesión y a la hora; la app no las presenta como firmas digitales certificadas.
5. Programar los días, hora y ventana. El aviso muestra pendientes y vencidos, y la opción de exigencia actúa solo en Control operativo para personal habilitado; la excepción exige motivo y deja registro. No bloquea pacientes, Operativo ni emergencias. La foto se guarda vinculada al chequeo; no debe incluir pacientes ni pantallas de historia clínica.
6. En **Registros y reportes**, seleccionar mes y formato. Para matrices diarias seleccionar también ubicación. El PDF identifica versión, sede, período y usuario; la vista de evidencia y la exportación están auditadas. El permiso para descargar no concede facultad para registrar.

## Verificación y referencias

Las migraciones son aditivas por sede. La lista de chequeo, el permiso de exportación, la foto, el segundo firmante y las aprobaciones no provienen de pacientes ni comparten sus tablas. Regresiones: `bun test`; recorrido HTTP de prueba: `bun tests/operational-controls-http.ts` con PGlite; prueba visual del PDF: `tests/operational-controls-pdf.test.ts`. Usar solo datos ficticios.

La [Resolución 2080 de 2026, art. 1 (Supersalud)](https://normograma.supersalud.gov.co/compilacion/docs/resolucion_minsaludps_2080_2026.htm) revocó la 1732 de 2026 y explica la continuidad del régimen anterior de habilitación. La [tabla 13 del CDC](https://www.cdc.gov/healthcare-associated-infections/hcp/cleaning-global/procedures.html) es referencia técnica para distinguir la limpieza entre procedimientos, la terminal diaria y la profunda programada. Los documentos exportados continúan en propuesta, sujetos a aprobación institucional; su integración no acredita cumplimiento ni habilitación clínica.
