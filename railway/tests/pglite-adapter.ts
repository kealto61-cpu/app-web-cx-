import {randomBytes} from 'node:crypto';
import {openPasp,decodeRecord} from '../record-vault';
// This module is exclusive to in-memory tests. No deployed credentials.
process.env.QX360_RECORD_KEY_V1=randomBytes(32).toString('hex');

// Match the JSONB decoding used by postgres.js. Raw engine.query bypasses
// this layer so tests can independently inspect stored ciphertext.
function readRows(rows:any[]){
  for(const row of rows)for(const key of Object.keys(row)){
    const item=row[key];
    if(item && typeof item==='object')row[key]=decodeRecord(openPasp(item));
  }
  return rows;
}
// Match the small postgres.js surface used by the application, backed by a real
// PostgreSQL engine in memory. Intended exclusively for simulated tests.
export function pgliteAdapter(connection: any): any {
  return {
    async unsafe(statement: string, params: unknown[] = []) {
      if (!params.length && statement.trim().split(';').filter(x => x.trim()).length > 1) {
        const results = await connection.exec(statement);
        return readRows(results[results.length - 1]?.rows || []);
      }
      return readRows((await connection.query(statement, params)).rows);
    },
    async begin(callback: (transaction: any) => Promise<unknown>) {
      return connection.transaction((transaction: any) => callback(pgliteAdapter(transaction)));
    },
    // Shared in-memory adapters must not close the engine after setupSql.end().
    async end() {},
  };
}
