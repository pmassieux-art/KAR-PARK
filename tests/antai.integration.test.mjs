import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const port=14391,base=`http://127.0.0.1:${port}`;
test('ANTAI : propositions, paramétrage, transmission par convention et accusés',async t=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'antai-test-'));let child;
 child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:String(port),FLEET_DATA_DIR:dataDir},stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('exit',c=>reject(Error('Serveur arrêté '+c)));});
 const request=async(route,payload,cookie='')=>{const res=await fetch(base+route,{method:payload?'POST':'GET',headers:{...(payload?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:payload?JSON.stringify(payload):undefined});return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};};
 try{
  const admin=(await request('/api/setup',{name:'Admin',email:'admin@example.test',password:'Test-password-2026'})).cookie;
  let state=(await request('/api/demo',{revision:0},admin)).data;
  assert.equal((await request('/api/users',{name:'Gestion',email:'g@example.test',password:'Test-password-2026',role:'manager'},admin)).status,200);
  const manager=(await request('/api/login',{email:'g@example.test',password:'Test-password-2026'})).cookie;
  Object.assign(state.drivers[0],{firstName:'Camille',lastName:'Martin',birthDate:'1990-01-01',address:'1 rue de Paris',postalCode:'93500',city:'Pantin',licenseNumber:'12AB34567'});
  state.rentals=[{id:'r1',vehicleId:'v1',contractRef:'BL-42',clientType:'Société',clientName:'BTP Durand',siret:'12345678901234',address:'2 av. X',postalCode:'75001',city:'Paris',start:'2026-11-27T08:00',end:'2026-11-29T18:00',status:'Restituée'}];
  state.fines=[{id:'f1',vehicleId:'v0',noticeNumber:'111',noticeDate:'2026-12-01',offenseAt:'2026-11-28T10:00',deadline:'2027-01-15',offenseClass:'4',designationRequired:'Oui',designeeType:'Conducteur salarié',driverId:'d0',driverConfirmed:'Oui',channel:'Espace gestionnaire ANTAI',status:'Dossier prêt'},
   {id:'f2',vehicleId:'v1',noticeNumber:'222',noticeDate:'2026-12-01',offenseAt:'2026-11-28T10:00',deadline:'2027-01-15',offenseClass:'4',designationRequired:'Oui',driverConfirmed:'Non',channel:'À définir',status:'À vérifier'}];
  const saved=await request('/api/state',state,manager);assert.equal(saved.status,200,JSON.stringify(saved.data));state=saved.data;
  await t.test('la location client couvrant les faits est proposée',async()=>{const r=await request('/api/antai/fines/f2/suggestions',null,manager);assert.equal(r.status,200);assert.equal(r.data.suggestions[0].rentalId,'r1');});
  await t.test('dossier : identité complète et calendrier de paiement',async()=>{const r=await request('/api/fines/f1/dossier',null,manager);assert.equal(r.status,200);assert.deepEqual(r.data.missing,[]);assert.equal(r.data.identity.nom,'Martin');assert.equal(r.data.schedule[0].amount,90);});
  await t.test('transmission refusée tant que la convention n’est pas activée',async()=>{assert.equal((await request('/api/antai/transmit',{ids:['f1'],revision:state.revision},manager)).status,409);});
  await t.test('paramètres réservés à l’administrateur et contrôlés',async()=>{assert.equal((await request('/api/antai/config',{conventionEnabled:true,conventionReference:'X'},manager)).status,403);assert.equal((await request('/api/antai/config',{conventionEnabled:true},admin)).status,400);const r=await request('/api/antai/config',{conventionEnabled:true,conventionReference:'CONV-2027-01',transport:'dossier',siret:'12345678901234',legalEntity:'DRON LOCATION'},admin);assert.equal(r.status,200);assert.equal(r.data.conventionEnabled,true);assert.equal(r.data.tokenConfigured,false);});
  await t.test('dossiers incomplets refusés à la transmission',async()=>{assert.equal((await request('/api/antai/transmit',{ids:['f2'],revision:state.revision},manager)).status,400);});
  await t.test('lot déposé, statut « Envoi en cours » puis accusé appliqué',async()=>{
   const r=await request('/api/antai/transmit',{ids:['f1'],revision:state.revision},manager);assert.equal(r.status,200,JSON.stringify(r.data));state=r.data.state;assert.equal(state.fines[0].status,'Envoi en cours');
   const files=await readdir(path.join(dataDir,'antai-echange','depot'));assert.equal(files.length,2);const lot=JSON.parse(await readFile(path.join(dataDir,'antai-echange','depot',files.find(f=>f.endsWith('.json'))),'utf8'));assert.equal(lot.designations[0].noticeNumber,'111');assert.equal(lot.emetteur.convention,'CONV-2027-01');
   await mkdir(path.join(dataDir,'antai-echange','retour'),{recursive:true});await writeFile(path.join(dataDir,'antai-echange','retour','ack.json'),JSON.stringify([{noticeNumber:'111',result:'Acceptée',reference:'ANTAI-ACK-1',date:'2026-12-10'}]));
   const a=await request('/api/antai/acks',{},manager);assert.equal(a.status,200);assert.equal(a.data.accepted,1);state=a.data.state;assert.equal(state.fines[0].status,'Dépôt effectué');assert.equal(state.fines[0].receipt,'ANTAI-ACK-1');
   assert.equal((await request('/api/antai/transmissions',null,admin)).data.length,1);
  });
  await t.test('paiement : dépense « Amende » acceptée par le serveur',async()=>{const next=structuredClone(state);Object.assign(next.fines[1],{designationRequired:'Non',paymentStatus:'Payé',paidAt:'2026-12-12',paidAmount:90,paymentReference:'TX-1',chargeTo:'Client locataire',rebillAmount:110,rebillStatus:'À refacturer',status:'Payé',expenseId:'x1'});next.expenses.push({id:'x1',vehicleId:'v1',date:'2026-12-12',type:'Amende',amount:90,label:'Amende avis 222',notes:''});const r=await request('/api/state',next,manager);assert.equal(r.status,200,JSON.stringify(r.data));});
 }finally{await new Promise(r=>{child.once('exit',r);child.kill();});await rm(dataDir,{recursive:true,force:true});}
});
test('Sauvegarde volumineuse : les caractères accentués coupés entre deux morceaux restent intacts',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'utf8-test-'));const port2=14392,base2=`http://127.0.0.1:${port2}`;
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:String(port2),FLEET_DATA_DIR:dataDir},stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('exit',c=>reject(Error('Serveur arrêté '+c)));});
 try{
  const r=await fetch(base2+'/api/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'A',email:'a@example.test',password:'Test-password-2026'})});const cookie=r.headers.get('set-cookie').split(';')[0];
  const state=await (await fetch(base2+'/api/state',{headers:{Cookie:cookie}})).json();
  for(let i=0;i<4000;i++)state.vehicles.push({id:'b'+i,plate:'SANS-IMMAT-'+i,model:'Roulotte de chantier équipée',site:'Agence Créteil',energy:'Non renseigné',km:null,status:'Disponible',driverId:'',controlDate:'',notes:'Société à vérifier',equipmentType:'Roulotte de chantier'});
  const save=await fetch(base2+'/api/state',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(state)});
  assert.equal(save.status,200,JSON.stringify(await save.clone().json()));const saved=await save.json();assert.ok(saved.vehicles.every(v=>v.model==='Roulotte de chantier équipée'));
 }finally{await new Promise(r=>{child.once('exit',r);child.kill();});await rm(dataDir,{recursive:true,force:true});}
});
