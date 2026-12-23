import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {encodeCase,decodeRecord,encodeFile,decodeFile,checkVault} from '../record-vault.ts'
import {caseClinicalFields,stripClinicalFields} from '../patient-clinical.ts'
globalThis.Bun={env:{}}
const {parseDatabaseJson}=await import('../database-json.ts')
const key=()=>randomBytes(32).toString('hex')
const root=key()
process.env.QX360_RECORD_KEY_V1=root
const sample={'ID CASO':'case-synthetic','PESO KG':73,'TALLA CM':168,'FECHA NACIMIENTO':'1990-01-01','ESTADO ALERGIAS':'SI','ALERGIAS REGISTRADAS':'Caso sintético','SALA / QNO':'3'}
test('clinical projection, legacy read, authorised round trip and update',()=>{
 const text=encodeCase(sample)
 assert.notEqual(text,encodeCase(sample))
 assert(!text.includes('sintético')&&!text.includes('1990-01-01')&&!text.includes('PESO KG'))
 assert.deepEqual(parseDatabaseJson(text),sample)
 assert.deepEqual(parseDatabaseJson(JSON.stringify(sample)),sample)
 assert.equal(caseClinicalFields(parseDatabaseJson(text),'2026-12-22').alergias,'Caso sintético')
 assert.deepEqual(stripClinicalFields(parseDatabaseJson(text)),{'ID CASO':'case-synthetic','SALA / QNO':'3'})
 assert.deepEqual(parseDatabaseJson(encodeCase(parseDatabaseJson(text))),sample)
})
test('reject crossed cases, substitution and invalid values',()=>{
 const row=JSON.parse(encodeCase(sample))
 assert.throws(()=>decodeRecord({...row,'ID CASO':'other'}))
 assert.throws(()=>decodeRecord({...row,'PESO KG':25}))
 assert.throws(()=>decodeRecord({...row,_qxClinicalV1:'qx.v1:...'}))
 assert.throws(()=>encodeCase(row))
})
test('documents, case attachments, substitutions and recovery',()=>{
 const bytes=randomBytes(18000),file=encodeFile('ABC',bytes,'case-1')
 assert(!file.includes(bytes.toString('base64')))
 assert.deepEqual(decodeFile('abc',file,'case-1'),bytes)
 assert.deepEqual(decodeFile('abc',bytes.toString('base64'),'case-1'),bytes)
 assert.deepEqual(decodeFile('abc',encodeFile('abc',bytes)),bytes)
 assert.throws(()=>decodeFile('abc',file))
 assert.throws(()=>decodeFile('abc',file,'case-2'))
 assert.throws(()=>decodeFile('xyz',file,'case-1'))
 const record=encodeCase(sample)
 try{
  for(const k of [key(),'']){
   process.env.QX360_RECORD_KEY_V1=k
   assert.throws(()=>parseDatabaseJson(record))
   assert.throws(()=>decodeFile('abc',file,'case-1'))
  }
 }finally{process.env.QX360_RECORD_KEY_V1=root}
 assert.deepEqual(parseDatabaseJson(record),sample)
 assert.deepEqual(decodeFile('abc',file,'case-1'),bytes)
})
test('startup guard rejects replacement keys',async()=>{
 let marker
 const db={unsafe:async(sql,args)=>{if(sql.startsWith('insert'))marker??=args[0];return [{marker}]}}
 await checkVault(db)
 try{process.env.QX360_RECORD_KEY_V1=key();await assert.rejects(checkVault(db))}
 finally{process.env.QX360_RECORD_KEY_V1=root}
 await checkVault(db)
})
import {encodeSafety,openSafety,encodePasp} from '../record-vault.ts'
test('PASP routing remains queryable and bound to the private data',()=>{
 const p={id:'case1',sourceCaseId:'A',surgeryDate:'2026-12-20',call1:{name:'Synthetic test'},status:'ACTIVO'}
 const s=encodePasp(p)
 assert(!s.includes('Synthetic test'))
 assert.equal(JSON.parse(s).sourceCaseId,p.sourceCaseId)
 assert.deepEqual(parseDatabaseJson(s),p)
 assert.throws(()=>parseDatabaseJson(s.replace('ACTIVO','LISTO')))
})
test('patient safety reports and history stay bound to their site and report',()=>{
 const detail={patient:'Synthetic'},history=[{note:'demo'}]
 const row={detail:JSON.parse(encodeSafety('site1','report1',detail)),history:JSON.parse(encodeSafety('site1','report1',history))}
 assert(!JSON.stringify(row).includes('Synthetic'))
 assert.throws(()=>openSafety('site2','report1',row))
 assert.throws(()=>openSafety('site1','report2',row))
 openSafety('site1','report1',row)
 assert.deepEqual(row,{detail,history})
})
