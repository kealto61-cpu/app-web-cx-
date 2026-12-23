// Run with Node 24 from railway/. No database or network is required.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {stripTypeScriptTypes} from 'node:module'
import {Script,runInNewContext} from 'node:vm'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {adminRailwayPage} from '../admin-railway-page.ts'
import {analyticsPage} from '../analytics-page.ts'
import {cancellationModulePage} from '../cancellation-module-page.ts'
import {documentManagementPage} from '../document-management-page.ts'
import {programmingIntakePage} from '../intake-page.ts'
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const page=analyticsPage(programmingIntakePage(documentManagementPage(cancellationModulePage(adminRailwayPage(html)))))
const server=readFileSync(new URL('../server.ts',import.meta.url),'utf8')
function part(src,start,end){
 const i=src.indexOf(start),j=src.indexOf(end,i+1)
 assert(i>=0&&j>i,start)
 return src.slice(i,j)
}
const context={URL,createHash,PAGE:page}
runInNewContext(stripTypeScriptTypes([
 part(server,'function staticScriptPolicy','function withSecurity'),
 part(server,'function sameAuthOrigin','function officialProfileIdentity'),
 part(server,'function validPin(','function hashRailwayPin('),
 readFileSync(new URL('../auth-security.ts',import.meta.url),'utf8').split('\n').find(x=>x.startsWith('export const validPinShape=')).replace('export ',''),
 'const '+part(server,'SESSION_TTL=',';\nconst SESSION_SECRET'),
 'this.headers=SECURITY_HEADERS'
].join('\n')),context)
test('CSP covers every inline script in the assembled site',()=>{
 const csp=context.headers['content-security-policy']
 assert(!csp.split(';').find(x=>x.trim().startsWith('script-src ')).includes('unsafe-inline'))
 assert(csp.includes("script-src-attr 'none'"))
 assert(!/\son(?:click|change|error|load|input|submit)\s*=\s*["']/i.test(page))
 let count=0
 for(const m of page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){
  if(!m[1].trim())continue
  new Script(m[1]);count++
  assert(csp.includes(createHash('sha256').update(m[1].replace(/\r\n?/g,'\n')).digest('base64')))
 }
 assert(count>=3)
 for(const id of ['qxRailwayRecovery','qxConfigOpenUsers','lp','companionLogin','trackCode'])assert.equal(page.split('id="'+id+'"').length,2)
 assert.match(page,/id="trackCode"[^>]*maxlength="6"/)
})
test('Same-origin policy distinguishes public hosts and local development',()=>{
 const allow=(url,origin,site)=>context.sameAuthOrigin({headers:new Headers({origin,'sec-fetch-site':site})},new URL(url))
 assert(allow('https://clinic.example/api','https://clinic.example','same-origin'))
 assert(!allow('https://clinic.example/api','https://other.example','cross-site'))
 assert(!allow('https://clinic.example/api','http://clinic.example','same-site'))
 assert(allow('http://localhost:3456/api','http://localhost:3456','same-origin'))
})
test('Session renewal is bounded by idle and absolute deadlines',()=>{
 const now=1800000000000
 assert.equal(context.sessionWindow(now,now).maxAge,3600)
 assert(page.includes('now-last>=3600000'))
 assert(page.includes('now-last>=3300000'))
 assert.equal(context.sessionWindow(now+14*3600000-12000,now).maxAge,12)
 assert.equal(context.sessionWindow(now+14*3600000,now).maxAge,0)
})
test('Existing credentials stay readable and new credentials follow the new policy',()=>{
 for(const bad of ['Ab3!x','Abc!xy','123!45','Ab3 xy','Abb1! y','Abcde9'])assert(!context.newPasswordAllowed(bad))
 for(const good of ['Ab3!xy','abc1_d','5Jk9#b'])assert(context.newPasswordAllowed(good))
 assert(context.validPin('Corta47'))
 assert(!context.newPasswordAllowed('Corta47'))
 assert(!context.newPasswordAllowed('12345678901234567890'))
 assert(context.newPasswordAllowed('Clave-Sintetica-2026'))
})
test('Operational controls deliver only registered actions and keep data separate',()=>{
 const actions=['directQno','moveCase','finishCase','openCompanionNotify','openCancel','copyTrackingCode','openEditRole','removeConfigQno','removeCompanionMessage','openEditUser','openResetPin']
 const listeners={},calls=[]
 const fixture={document:{addEventListener:(name,f)=>listeners[name]=f}}
 for(const action of actions){
  assert(page.includes('function '+action+'('),action)
  fixture[action]=(...args)=>calls.push([action,...args])
 }
 runInNewContext(part(page,'const qxCommands=new Map','function opIcon('),fixture)
 for(const action of actions)listeners.click({target:{closest:()=>({dataset:{qxCommand:JSON.stringify([action,"Sala 'A'"])}})}})
 assert.equal(calls.length,actions.length)
 assert.equal(calls.at(-1)[1],"Sala 'A'")
})
