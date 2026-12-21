(function (root) {
  'use strict';
  const statuses = {400:'QX-VAL-001',401:'QX-AUTH-001',403:'QX-PER-001',404:'QX-DAT-001',409:'QX-DAT-002',413:'QX-VAL-002',415:'QX-VAL-002',422:'QX-VAL-001',429:'QX-AUTH-003'};
  const codes = new Set([...Object.values(statuses),'QX-AUTH-002','QX-RED-001','QX-PRO-001','QX-OPS-001','QX-SRV-001','QX-SRV-002']);
  function classify(message, status, explicit) {
    if (codes.has(explicit)) return explicit;
    const s=String(message||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if (status>=500) return 'QX-SRV-002';
    if (status===429) return statuses[429];
    if (/responsable del turno|jefe de turno/.test(s)&&/seleccion|registr|falta/.test(s)) return 'QX-OPS-001';
    if (/programa.*(?:no publicad|no se ha publicad)|no hay (?:un )?programa publicad|sin programa publicad|programa aun no publicad/.test(s)) return 'QX-PRO-001';
    if (/archivo.*(?:no admitido|no permitido|supera|demasiado grande)|tipo de archivo|formato de archivo/.test(s))return 'QX-VAL-002';
    if (/failed to fetch|networkerror|no se recibio respuesta|no fue posible conectar|load failed/.test(s)) return 'QX-RED-001';
    if (/sesion.*(?:vencid|no autorizad|no valid|ya no|cambio)|inicie sesion/.test(s)) return 'QX-AUTH-001';
    return statuses[status]||'QX-SRV-001';
  }
  const generic = {
    'QX-AUTH-003':'Espera antes de intentar de nuevo.',
    'QX-RED-001':'No se recibió respuesta. Revisa la conexión y comprueba si la acción quedó registrada.',
    'QX-SRV-002':'El servicio no respondió correctamente. Comprueba el resultado antes de volver a intentar.'
  };
  function safeText(message,code) {
    if (generic[code]) return generic[code];
    const s=String(message||'');
    if (s.length>450 || /\b(?:Bearer\s|[A-Z_]+_TOKEN=|TypeError:|ReferenceError:|SyntaxError:|postgres:|SQLSTATE\b|stack trace)|\bat\s+\S+\s*\(/i.test(s))
      return 'No se pudo completar la acción. Consulta a soporte si persiste.';
    return s;
  }
  root.QxErrorNotices=Object.freeze({classify,safeText});
})(globalThis);
