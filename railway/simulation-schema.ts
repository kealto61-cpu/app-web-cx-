// Only simulated deployments may choose an independent PASP/configuration schema.
const explicit=String(Bun.env.QX_PREVIEW_SCHEMA||'').trim();
if(explicit&&(!/^qx_preview_[a-z0-9_]{3,35}$/.test(explicit)||Bun.env.DATA_MODE!=='SIMULATED'||Bun.env.DB_SCHEMA!==explicit)){
 throw Error('QX_PREVIEW_SCHEMA requires SIMULATED mode and an identical DB_SCHEMA.');
}
// Keep shared configuration in the installation schema, apart from demo records.
const production=String(Bun.env.DATA_MODE||'').toUpperCase()==='PRODUCTION';
const live=String(Bun.env.DB_SCHEMA||'qx_app').trim();
if(production&&(!/^[a-z_][a-z0-9_]{0,62}$/.test(live)||live==='qx_simulation'||live.startsWith('qx_preview_'))){
 throw Error('Use a dedicated production schema.');
}
export const simulationSchema=production?live:(explicit||'qx_simulation');
export const simulationSql=(sql:string)=>simulationSchema==='qx_simulation'?sql:sql.replace(/\bqx_simulation\b/g,simulationSchema);

// The database origin is fixed at process start, never selected by a client.
export const paspOrigin=production?'INSTITUCIONAL':'SIMULADO';
