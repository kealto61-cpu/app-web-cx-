import {randomUUID} from 'node:crypto';

const prefix = 'PLANTILLA ENFERMERIA:';
const maxTemplates = 100;
const coordinatorRoles = new Set(['COORDINADOR','COORDINADORA','COORDINACION']);

export async function handleNursingNoteTemplates(req: Request, ctx) {
  const {sql, s, permissions, hasPermission, json, body, audit, norm} = ctx;
  const allowed = (permission: string) => hasPermission(permissions, permission);
  const role = norm(s.role);
  const canCreate = role === 'SUPERADMIN' || (coordinatorRoles.has(role) && allowed('COORDINACION_VER'));
  const canView = canCreate || ['OPERACION_VER','OPERACION_FLUJO','OPERACION_GESTIONAR'].some(allowed);

  if (!canView || (req.method === 'POST' && !canCreate)) {
    return json({error:'No tiene permiso para esta acción.'}, 403);
  }
  if (req.method === 'GET') {
    const rows = await sql.unsafe(
      'select param, payload from qx_system_config where param like $1 order by updated_at, param limit $2',
      [prefix + '%', maxTemplates]
    );
    return json({canCreate, templates: rows.map(({param, payload}) => ({
      id: param.slice(prefix.length), title: payload.title, text: payload.text
    }))});
  }
  if (req.method !== 'POST') return json({error:'Método no permitido.'}, 405);

  const data = await body(req);
  const title = typeof data?.title === 'string' ? data.title.trim() : '';
  const text = typeof data?.text === 'string' ? data.text.replace(/\r\n?/g,'\n').trim() : '';
  if (!title || title.length > 100 || /[\u0000-\u001f\u007f]/.test(title) ||
      !text || text.length > 6000 || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(text)) {
    return json({error:'Ingrese un título de hasta 100 caracteres y un texto de hasta 6000.'}, 400);
  }

  const [limits] = await sql.unsafe(
    "select count(*)::int as total, coalesce(bool_or(lower(payload->>'title')=lower($2)),false) as duplicate from qx_system_config where param like $1",
    [prefix + '%', title]
  );
  if (limits.duplicate) return json({error:'Ya existe una plantilla con ese título.'}, 409);
  if (limits.total >= maxTemplates) return json({error:'Esta sede alcanzó el máximo de 100 plantillas.'}, 409);
  const id = randomUUID();
  await sql.unsafe('insert into qx_system_config(param,payload,updated_at) values($1,$2::jsonb,now())', [
    prefix + id, JSON.stringify({title, text})
  ]);
  await audit(s, 'CREAR PLANTILLA', 'NOTAS DE ENFERMERÍA', id, '');
  return json({template:{id,title,text}}, 201);
}
