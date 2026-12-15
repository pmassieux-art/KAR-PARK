import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('Documents, OCR relu et nouveaux modules : parcours serveur complet',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'atelier-docs-'));
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:'14318',FLEET_DATA_DIR:dir},stdio:['ignore','pipe','pipe']});let cookie;
 const request=async(route,data,auth=cookie)=>{const r=await fetch('http://127.0.0.1:14318'+route,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(auth?{Cookie:auth}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 try{
 await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',code=>reject(Error(String(code))));});
 cookie=(await request('/api/setup',{name:'Test',email:'test@example.test',password:'Test-password-2026'},null)).cookie;
 let state=(await request('/api/demo',{revision:0})).body;
 await t.test('migration : collections présentes et ancien client bloqué',async()=>{assert.equal(state.schemaVersion,2);assert.ok(Array.isArray(state.reservations));const old={...state};delete old.schemaVersion;assert.equal((await request('/api/state',old)).status,409);});
 const file={filename:'facture-test.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4\nTest documentaire synthétique\n%%EOF').toString('base64'),text:'FACTURE N° F-01\nDate de facture : 02/10/2026\nTotal TTC : 120,00 EUR'};
 let doc;
 await t.test('relecture d’un original archivé : même fichier, extraction et conflits contrôlés',async()=>{
  const original={...file,filename:'archive-sans-lecture.pdf',base64:Buffer.from('%PDF-1.4\nOriginal archive\n%%EOF').toString('base64'),text:''};
  const archived=(await request('/api/documents',original)).body;
  const route=`/api/documents/${archived.id}/recognition`,payload={documentRevision:0,text:file.text,pages:1,confidence:94};
  assert.equal((await request(route,payload,null)).status,401);
  assert.equal((await request(route,{...payload,text:' '})).status,400);
  assert.equal((await request(route,{...payload,pages:21})).status,400);
  const result=await request(route,payload);assert.equal(result.status,200);assert.equal(result.body.id,archived.id);assert.equal(result.body.extraction.fields.amount,120);assert.equal(result.body.revision,1);assert.equal(result.body.status,'À vérifier');
  assert.equal((await request(route,payload)).status,409);
  const bytes=await fetch(`http://127.0.0.1:14318/api/documents/${archived.id}/file`,{headers:{Cookie:cookie}});assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),Buffer.from(original.base64,'base64'));
  assert.equal((await request('/api/state')).body.revision,state.revision);
 });
 await t.test('original archivé, hash anti-doublon, fichier protégé',async()=>{const r=await request('/api/documents',file);assert.equal(r.status,200);doc=r.body;assert.equal(doc.extraction.fields.amount,120);assert.equal((await request('/api/documents',file)).status,409);assert.equal((await request(`/api/documents/${doc.id}/file`,null,null)).status,401);const r2=await fetch(`http://127.0.0.1:14318/api/documents/${doc.id}/file`,{headers:{Cookie:cookie}});assert.equal(r2.status,200);assert.equal((await r2.text()).startsWith('%PDF'),true);});
 await t.test('validation humaine obligatoire, puis dépense liée atomiquement',async()=>{const payload={revision:state.revision,documentRevision:0,kind:'Facture',record:{vehicleId:'v0',date:'2026-10-02',type:'Entretien',amount:120,label:'Facture F-01'}};assert.equal((await request(`/api/documents/${doc.id}/review`,payload)).status,400);const r=await request(`/api/documents/${doc.id}/review`,{...payload,confirmed:true});assert.equal(r.status,200);state=r.body.state;assert.equal(state.expenses.at(-1).documentId,doc.id);assert.equal((await request(`/api/documents/${doc.id}/review`,{...payload,revision:state.revision,confirmed:true})).status,400);});
 await t.test('lecture seule ne peut pas déposer de documents',async()=>{await request('/api/users',{name:'Lecteur',email:'reader@example.test',role:'reader',password:'Test-password-2026'});const c=(await request('/api/login',{email:'reader@example.test',password:'Test-password-2026'},null)).cookie;assert.equal((await request('/api/documents',{...file,filename:'autre.pdf'},c)).status,403);assert.equal((await request(`/api/documents/${doc.id}/recognition`,{text:file.text,pages:1,confidence:null,documentRevision:1},c)).status,403);});
 await t.test('document validé protégé contre une relecture automatique',async()=>{assert.equal((await request(`/api/documents/${doc.id}/recognition`,{text:file.text,pages:1,confidence:null,documentRevision:1})).status,400);});
 await t.test('changement de module et historique kilométrique',async()=>{state.tasks.push({id:'task',title:'Contrôler',owner:'Responsable',date:'2026-10-02',priority:'Haute',status:'À faire'});state.mileage.push({id:'km1',vehicleId:'v0',date:'2026-10-02',km:30000,source:'Conducteur'});const r=await request('/api/state',state);assert.equal(r.status,200);state=r.body;assert.equal(state.vehicles.find(v=>v.id==='v0').km,30000);});
 await t.test('calcul fiscal incomplet figé avec version et données manquantes',async()=>{const r=await request('/api/tax-runs',{revision:state.revision});assert.equal(r.status,200);assert.equal(r.body.total,null);const saved=await request('/api/tax-runs/'+r.body.id);assert.equal(saved.body.revision,state.revision);assert.equal(saved.body.result.missing,8);});
 }finally{await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);child.kill();});await rm(dir,{recursive:true,force:true});}
});
