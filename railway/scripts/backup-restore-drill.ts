/**
 * Verificación aislada de copia y restauración de PostgreSQL (PGlite).
 * Sin URL, credenciales, conexión a Railway ni escritura de archivos.
 * El fixture contiene únicamente datos sintéticos y no es una migración.
 */
import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const source = new PGlite();
const fingerprint = (data: ArrayBuffer) => createHash('sha256').update(new Uint8Array(data)).digest('hex');
const fixtures = `
  CREATE SCHEMA qx_drill_principal;
  CREATE SCHEMA qx_drill_secundaria;
  CREATE TABLE qx_drill_principal.caso (id text PRIMARY KEY, payload jsonb NOT NULL);
  CREATE TABLE qx_drill_secundaria.caso (id text PRIMARY KEY, payload jsonb NOT NULL);
  CREATE TABLE qx_drill_principal.intento_pasp (
    id int PRIMARY KEY, caso_id text NOT NULL REFERENCES qx_drill_principal.caso(id),
    payload jsonb NOT NULL
  );
  CREATE TABLE qx_drill_principal.programa_publicado (revision int PRIMARY KEY, payload jsonb NOT NULL);
  CREATE TABLE qx_drill_principal.adjunto (
    id int PRIMARY KEY, caso_id text NOT NULL REFERENCES qx_drill_principal.caso(id),
    contenido bytea NOT NULL
  );
  CREATE TABLE qx_drill_principal.auditoria (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, evento text NOT NULL
  );
  INSERT INTO qx_drill_principal.caso VALUES ('FICT-1', '{"estado":"OPERADO"}');
  INSERT INTO qx_drill_secundaria.caso VALUES ('FICT-1', '{"estado":"PROGRAMADO"}');
  INSERT INTO qx_drill_principal.intento_pasp VALUES (1, 'FICT-1', '{"orden":1}');
  INSERT INTO qx_drill_principal.programa_publicado VALUES (3, '{"sala":"QNO FICTICIO"}');
  INSERT INTO qx_drill_principal.adjunto VALUES (1, 'FICT-1', decode('ffe801','hex'));
  INSERT INTO qx_drill_principal.auditoria (evento) VALUES ('PUBLICADO');
`;
const evidence = async (db: PGlite) => (await db.query(`
  SELECT
    (SELECT payload->>'estado' FROM qx_drill_principal.caso WHERE id='FICT-1') AS principal,
    (SELECT payload->>'estado' FROM qx_drill_secundaria.caso WHERE id='FICT-1') AS secundaria,
    (SELECT payload->>'orden' FROM qx_drill_principal.intento_pasp WHERE caso_id='FICT-1') AS intento,
    (SELECT payload->>'sala' FROM qx_drill_principal.programa_publicado WHERE revision=3) AS sala,
    (SELECT encode(contenido,'hex') FROM qx_drill_principal.adjunto WHERE caso_id='FICT-1') AS adjunto,
    (SELECT evento FROM qx_drill_principal.auditoria WHERE id=1) AS auditoria
`)).rows;

const expected = [{
  principal:'OPERADO', secundaria:'PROGRAMADO', intento:'1',
  sala:'QNO FICTICIO', adjunto:'ffe801', auditoria:'PUBLICADO',
}];
try {
  await source.exec(fixtures);
  deepStrictEqual(await evidence(source), expected);
  const bytes = await (await source.dumpDataDir()).arrayBuffer();
  const hash = fingerprint(bytes);
  const backup = new Blob([bytes]);
  strictEqual(fingerprint(await backup.arrayBuffer()), hash);
  const changed = new Uint8Array(bytes.slice(0));
  changed[0] ^= 1;
  if (fingerprint(changed.buffer) === hash) throw new Error('No se detectó alteración del archivo.');
  // Simular una pérdida posterior a la captura. Nunca se toca un servicio externo.
  await source.exec("UPDATE qx_drill_principal.caso SET payload='{}'; DELETE FROM qx_drill_principal.intento_pasp");
  const restored = new PGlite({loadDataDir:backup});
  try {
    deepStrictEqual(await evidence(restored), expected);
    const next = await restored.query("INSERT INTO qx_drill_principal.auditoria (evento) VALUES ('ENSAYO') RETURNING id::text");
    ok(BigInt((next.rows[0] as {id: string}).id) > 1n); // PostgreSQL recovery may skip reserved IDs.
    const later = (await evidence(source))[0] as {principal: string | null};
    strictEqual(later.principal, null);
    console.log('OK: integridad, aislamiento de dos sedes, caso, intento PASP, programa publicado, adjunto, auditoría y secuencia.');
    console.log(`Copia sintética: ${bytes.byteLength} bytes, SHA-256 ${hash}.`);
  } finally {
    await restored.close();
  }
} finally {
  await source.close();
}
