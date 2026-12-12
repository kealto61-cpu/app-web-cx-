// Only simulated deployments may choose an independent PASP/configuration schema.
const explicit=String(Bun.env.QX_PREVIEW_SCHEMA||'').trim();
if(explicit&&(!/^qx_preview_[a-z0-9_]{3,35}$/.test(explicit)||Bun.env.DATA_MODE!=='SIMULATED'||Bun.env.DB_SCHEMA!==explicit)){
 throw Error('QX_PREVIEW_SCHEMA requires SIMULATED mode and an identical DB_SCHEMA.');
}
export const simulationSchema=explicit||'qx_simulation';
export const simulationSql=(sql:string)=>simulationSchema==='qx_simulation'?sql:sql.replace(/\bqx_simulation\b/g,simulationSchema);
