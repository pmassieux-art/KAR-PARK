import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';
import {searchMemos,memoFor,memoPdf,plateKey} from '../attestations.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),base='http://127.0.0.1:14347';
const index=JSON.parse(readFileSync(path.join(root,'library/vehicules/index.json'),'utf8'));
// Filhet-Allard produit ses PDF en EBCDIC : conversion des lettres et des chiffres pour relire la plaque.
const ebcdic=c=>{const n=c.charCodeAt(0),r=n>>4,i=n&15;return i>9||(r<15&&!i)||(r===14&&i<2)?c:r===12?String.fromCharCode(64+i):r===13?String.fromCharCode(73+i):r===14?String.fromCharCode(81+i):String(i);};

test('Attestations : fichier intact et chaque PDF est bien celui de sa plaque',()=>{
 assert.equal(index.vehicles.length,1530);
 assert.equal(createHash('sha256').update(readFileSync(path.join(root,'library/vehicules/memos.pack'))).digest('hex'),index.sha256);
 for(const v of index.vehicles){const {bytes}=memoPdf(v.id),text=bytes.toString('latin1');assert.ok(text.startsWith('%PDF-')&&text.endsWith('%%EOF\n'));
  const start=Number(text.match(/startxref\n(\d+)\n%%EOF\n$/)[1]),obj=Number(text.slice(start).match(/\n(\d{10}) 00000 n /)[1]),at=text.indexOf('stream\n',obj)+7;
  const raw=[...inflateSync(bytes.subarray(at,at+v.len)).toString('latin1').matchAll(/\(([^()\n]*)\)/g)].map(m=>m[1]).join('');
  if(!v.generic)assert.ok(plateKey(v.theme==='vl-leasing'?raw:raw.replace(/[\xC1-\xF9]/g,ebcdic)).includes(v.id),v.plate);}
});
test('Attestations : rattachement par immatriculation, sans faux rapprochement',()=>{
 for(const p of ['AB507HT','ab-507-ht','AB 507 HT'])assert.equal(memoFor(p).plate,'AB-507-HT');
 for(const p of ['','SANS-IMMAT-123','non-designe-roulotte','AB507H'])assert.equal(memoFor(p),null);
 const r=searchMemos([{id:'v1',plate:'AB507HT',site:'Pantin'}],{});assert.equal(r.linked,1);assert.equal(r.unlinked,1529);assert.equal(r.items.length,50);assert.equal(r.items[0].off,undefined);
 assert.deepEqual(searchMemos([{id:'v1',plate:'AB507HT'}],{link:'linked'}).items.map(m=>m.vehicleId),['v1']);
});
test('Attestations : accès gestion, cloisonnement du conducteur',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'fleet-attestations-test-'));let child;
 const request=async(route,payload,cookie='')=>{const r=await fetch(base+route,{method:payload===undefined?'GET':'POST',headers:{...(payload===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:payload===undefined?undefined:JSON.stringify(payload)});
  return {status:r.status,type:r.headers.get('content-type'),data:r.headers.get('content-type')?.includes('json')?await r.json():Buffer.from(await r.arrayBuffer()),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 try{
  child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:'14347',FLEET_DATA_DIR:dataDir,PUBLIC_ORIGIN:base},stdio:['ignore','pipe','pipe']});
  await new Promise((ok,ko)=>{child.stdout.once('data',ok);child.once('exit',c=>ko(Error('Serveur arrêté '+c)));});
  const admin=(await request('/api/setup',{name:'Admin',email:'admin@example.test',password:'Mot-de-passe-admin-1'})).cookie;
  const state=(await request('/api/state',undefined,admin)).data;
  state.drivers=[{id:'d1',name:'Alice Martin',site:'Pantin',email:''}];
  state.vehicles=[['v1','HK606JH','d1'],['v2','AB507HT',''],['v3','ZZ-999-ZZ','d1']].map(([id,plate,driverId])=>({id,plate,model:'Test',site:'Pantin',energy:'Diesel',km:1,status:'En service',driverId,controlDate:''}));
  assert.equal((await request('/api/state',state,admin)).status,200);
  for(const r of ['/api/attestations','/api/attestations/hk606jh/pdf','/api/attestations/generique/pdf'])assert.equal((await request(r)).status,401);
  assert.equal((await request('/api/attestations?q=HK606JH',undefined,admin)).data.items[0].vehicleId,'v1');
  assert.equal((await request('/api/attestations/vehicle/v2',undefined,admin)).data.plate,'AB-507-HT');
  assert.equal((await request('/api/attestations/vehicle/v3',undefined,admin)).data,null);
  for(const r of ['hk606jh','generique']){const f=await request(`/api/attestations/${r}/pdf`,undefined,admin);assert.equal(f.type,'application/pdf');assert.equal(f.data.subarray(0,5).toString(),'%PDF-');}
  assert.equal((await request('/api/attestations/zz999zz/pdf',undefined,admin)).status,404);
  await request('/api/employees/accounts',{driverId:'d1',email:'alice@example.test',password:'Provisoire-Alice-1'},admin);
  const alice=(await request('/api/login',{email:'alice@example.test',password:'Provisoire-Alice-1'})).cookie,me=(await request('/api/me',undefined,alice)).data;
  assert.deepEqual(me.vehicles.find(v=>v.id==='v1').documents.map(d=>d.id),['attestation-hk606jh']);assert.equal(me.vehicles.find(v=>v.id==='v3').documents.length,0);
  assert.equal((await request('/api/me/documents/attestation-hk606jh',undefined,alice)).type,'application/pdf');
  assert.equal((await request('/api/me/documents/attestation-ab507ht',undefined,alice)).status,404,'véhicule d’un autre');
  assert.equal((await request('/api/attestations/hk606jh/pdf',undefined,alice)).status,403);
 }finally{child?.kill();await rm(dataDir,{recursive:true,force:true});}
});
