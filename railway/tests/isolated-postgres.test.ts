import {test,expect} from 'bun:test';
import {mkdtempSync,existsSync,rmSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
import postgres from 'postgres';
import {DATABASE_JSON_TYPES} from '../database-json';
import {checkVault,encodeCase,encodeFile,decodeFile} from '../record-vault';

// Only a disposable cluster on this machine. Never read a configured DSN.
async function port(){
 const s=createServer();
 await new Promise<void>((ok,fail)=>s.once('error',fail).listen(0,'127.0.0.1',ok));
 const number=(s.address() as {port:number}).port;
 await new Promise<void>(ok=>s.close(()=>ok()));
 return number;
}
const config=Bun.which('pg_config');
const bin=config?execFileSync(config,['--bindir'],{encoding:'utf8'}).trim():'';
const native=bin&&existsSync(join(bin,'initdb'))&&process.getuid?.()!==0;
(native?test:test.skip)('Bun + PostgreSQL nativo: arranque limpio, acceso, volcado y restauración cifrada',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'qx-qa-'));
 const serverPort=await port(),dbPort=await port();
 const rand=()=>randomBytes(32).toString('hex');
 const pass=rand(),secret=rand(),appKey=rand(),pepper=rand(),admin='Qa!4'+rand().slice(0,14);
 const env={PATH:process.env.PATH,HOME:dir,LANG:'C',LC_ALL:'C',PGUSER:'qxqa',PGPORT:String(dbPort),PGHOST:'127.0.0.1',PGPASSWORD:pass};
 const file=join(dir,'private'),data=join(dir,'data'),dump=join(dir,'copy.dump');
 const pg=(name:string,...args:string[])=>execFileSync(join(bin,name),args,{cwd:dir,env,stdio:'pipe',timeout:30000});
 const url=(db:string)=>'postgresql://qxqa:'+pass+'@127.0.0.1:'+dbPort+'/'+db;
 const before=process.env.QX360_RECORD_KEY_V1;
 let started=false;
 async function boot(db:string,initial:boolean){
  const svc=Bun.spawn([process.execPath,'run','server.ts'],{cwd:resolve('.'),env:{
   PATH:process.env.PATH,HOME:dir,DATABASE_URL:url(db),DATABASE_SSL:'disable',DATA_MODE:'PRODUCTION',DB_SCHEMA:'qx_app',
   SESSION_SECRET:secret,AUTH_PEPPER:pepper,QX360_RECORD_KEY_V1:appKey,PORT:String(serverPort),
   ...(initial?{BOOTSTRAP_ADMIN_USER:'qa.user',BOOTSTRAP_ADMIN_NAME:'QA local',BOOTSTRAP_ADMIN_PIN:admin}:{})
  },stdout:'ignore',stderr:'pipe'});
  const base='http://127.0.0.1:'+serverPort;
  try{
   let ready=false;
   for(let i=0;i<140&&svc.exitCode===null;i++){
    try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(800)});if(r.ok){ready=true;break}}catch{}
    await Bun.sleep(120);
   }
   if(!ready){
    if(svc.exitCode===null)svc.kill();
    const diagnostic=(await new Response(svc.stderr).text()).split('\n').filter(l=>/^(PostgresError|error|Error|TypeError|SyntaxError):|at .*server.ts:/.test(l)).map(l=>l.replace(/postgres(ql)?:[^ ]+|[a-f0-9]{28,}/gi,'[redacted]').slice(0,135)).slice(-4);
    throw Error('No inició el servicio de prueba. Estado '+svc.exitCode+' '+diagnostic.join(' '));
   }
   const login=await fetch(base+'/api/login',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({user:'qa.user',pin:admin})});
   expect(login.status).toBe(200);
   const cookie=login.headers.get('set-cookie')!.split(';')[0];
   const pasp=await fetch(base+'/api/pasp/episodes',{headers:{cookie,origin:base}});
   expect(pasp.status).toBe(503);
   expect(login.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Strict/);
  }finally{if(svc.exitCode===null)svc.kill();await svc.exited}
 }
 try{
  process.env.QX360_RECORD_KEY_V1=appKey;
  writeFileSync(file,pass+'\n',{mode:0o600});
  pg('initdb','-D',data,'-U','qxqa','--pwfile='+file,'--auth=scram-sha-256','--encoding=UTF8','--no-locale');
  pg('pg_ctl','-D',data,'-l',join(dir,'pg.log'),'-o','-k '+dir+' -h 127.0.0.1 -p '+dbPort,'-w','start');started=true;
  pg('createdb','qa_source');pg('createdb','qa_restore');
  await boot('qa_source',true);
  const obj={'ID CASO':'QA-1','PESO KG':70,'ALERGIAS REGISTRADAS':'ficticia','ESTADO ALERGIAS':'SI','TOKEN SEGUIMIENTO':'AA00AA00BB11BB11CC22'};
  const bytes=randomBytes(1000);
  const a=postgres(url('qa_source'),{max:1,types:DATABASE_JSON_TYPES,connection:{search_path:'qx_app'}});
  try{
   expect((await a.unsafe("select count(*)::int as n from qx_cases"))[0].n).toBe(0);
   expect((await a.unsafe("select to_regnamespace('qx_simulation')::text as name"))[0].name).toBeNull();
   await a.unsafe("insert into qx_cases(case_id,tracking_token,payload) values('QA-1','AA00AA00BB11BB11CC22',$1::jsonb)",[encodeCase(obj)]);
   await a.unsafe('create table qa_file(data text)');
   await a.unsafe('insert into qa_file values($1)',[encodeFile('doc',bytes,'QA-1')]);
   const [row]=await a.unsafe("select payload::text as raw from qx_cases where case_id='QA-1'");
   expect(row.raw).not.toContain('ficticia');expect(row.raw).toContain('_qxClinicalV1');
  }finally{await a.end()}
  pg('pg_dump','-Fc','--file='+dump,'qa_source');
  pg('pg_restore','--exit-on-error','--no-owner','--dbname=qa_restore',dump);
  await boot('qa_restore',false);
  const b=postgres(url('qa_restore'),{max:1,types:DATABASE_JSON_TYPES,connection:{search_path:'qx_app'}});
  try{
   await checkVault(b);
   const [r]=await b.unsafe("select payload from qx_cases where case_id='QA-1'");
   expect(r.payload).toEqual(obj);
   const [f]=await b.unsafe('select data from qa_file');
   expect(decodeFile('doc',f.data,'QA-1').equals(bytes)).toBe(true);
  }finally{await b.end()}
  console.log('QA PostgreSQL OK',pg('postgres','--version').toString().trim());
 }finally{
  if(before===undefined)delete process.env.QX360_RECORD_KEY_V1;else process.env.QX360_RECORD_KEY_V1=before;
  if(started)pg('pg_ctl','-D',data,'-m','fast','-w','stop');
  rmSync(dir,{recursive:true,force:true});
 }
},100000);
