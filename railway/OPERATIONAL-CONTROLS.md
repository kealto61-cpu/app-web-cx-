# QX360 · Control operativo de cirugía

Adaptación del paquete de siete documentos de UROMÉDICOS IPS (guía V03 del 15/12/2026, pendiente de aprobación institucional). El FR-CE-013 sigue retirado: el resultado y la foto pertenecen a la verificación FR-CE-012. Este módulo no sustituye Programación, Operativo, PASP, Soporte técnico ni los protocolos de respuesta clínica.

| Código | Qué se conserva o cambia |
|---|---|
| FR-CE-009 y 015 | Dos mediciones diarias por ubicación, C y N. Fecha/hora de Colombia, °C, %HR, reporte de desvío y firma. A3 horizontal en calendario real, gráficas de ambas variables y límites superior/inferior registrados en cada medición. Sin interpolar ausencias ni declarar conformidad si faltan límites. |
| FR-CE-010 | Se conserva el listado por área, nombre de Servicios Generales, auxiliar que registró y firma del jefe asignado a la sede y fecha. Se distinguen el terminal diario y el profundo periódico. |
| FR-CE-011 | Se conserva el registro de aseo del carro firmado por el responsable autorizado. |
| FR-CE-012 | Verificación diaria C/N. Sello, criterios C/NC, observación, firma y referencia a la evidencia de ese turno. La foto se conserva privada y puede añadirse a la descarga autorizada. No sustituye la evaluación ni las instrucciones del fabricante. |
| FR-CE-014 | Se conserva el conteo periódico por referencia/unidad/lote, previsto vs. contado, vencimientos, próximo conteo, cambio de sellos, observaciones y firmas. La cantidad requerida no se duplica para diferentes lotes. |
| FR-CE-016 | Inventario diario del servicio en A3 horizontal: insumo/unidad, objetivo y cantidades por día/turno, con hora, observación y firma. No incorpora el inventario del carro ni suma unidades incompatibles. Los activos fijos continúan en Soporte técnico. |

## Puesta en marcha del simulador

1. **Control operativo → Configuración**. Mantiene las ubicaciones existentes. Crea áreas físicas adicionales o virtuales y carros por sede; las áreas adicionales no requieren puesto fijo. Selecciona los tipos de control de cada lugar.
2. Define permisos del perfil y, para ubicaciones restringidas, los usuarios y acciones autorizadas. El acceso se valida en el servidor también para detalles, firmas, alertas, evidencia y exportación. Un permiso de área no amplía las facultades del cargo. El perfil de auxiliar de control no recibe acceso a pacientes.
3. Registra los criterios institucionales de cada carro y, si están aprobados, los límites operativos de cada ubicación. No se precargan rangos, existencias ni instrucciones de prueba del equipo. Los límites ya usados no se recalculan al modificar la configuración. La Resolución 1633 de 2025 trata el [marco técnico de infraestructura y equipamiento](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/resolucion-1633-de-2025.pdf); como referencia de diseño no debe trasladarse automáticamente a otras áreas ni convertirse en validación institucional.
4. Asigna al enfermero jefe activo autorizado para la sede y la fecha. El servidor verifica la identidad, lo distingue de quien registró y conserva la evidencia original firmada. Un segundo participante del conteo, cuando lo hay, registra su propio trazo; no se le atribuye una sesión que no inició. En la foto no se incluyen pacientes ni su información.
5. Programa los días, horario y tolerancia por C o N. Las reglas antiguas de los tipos que ahora son por turno quedan para revisión; no se adjudican automáticamente a C ni N. Los registros históricos siguen consultables sin turno asignado. Los recordatorios y excepciones justificadas no bloquean pacientes, Operativo ni emergencias.
6. En **Registros y reportes**, elige mes, formato y ubicación para matrices diarias. Los informes indican sede, período, versión y usuario. Firma manual, rectificación, evidencia y exportación se mantienen privadas y auditadas. La firma no se presenta como firma digital certificada.

## Verificación

Las migraciones son aditivas por sede; no reescriben controles V02, pacientes, turnos ni resultados previos. Para las cuatro clases con C/N la clave es sede, área, fecha local, tipo y turno. La descarga usa 56, 58, 60 o 62 posiciones según el calendario real. Probar con datos ficticios: `bun test`, `bun tests/operational-controls-http.ts` (PGlite). La integración no acredita habilitación clínica. La [tabla 13 del CDC](https://www.cdc.gov/healthcare-associated-infections/hcp/cleaning-global/procedures.html) es una referencia técnica de la diferencia entre limpieza entre intervenciones, terminal diaria y profunda programada.
