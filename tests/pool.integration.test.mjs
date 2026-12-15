import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),base='http://127.0.0.1:14327';
const at=offset=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(Date.now()+offset*60000)).replace(' ','T');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6iHAAAAAASUVORK5CYII=','base64');

test('Pool : sociétés, approbation, conflits, photos, retour et droits serveur',async t=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'fleet-pool-test-'));let child;
 const stop=async()=>{if(child&&child.exitCode===null)await new Promise(resolve=>{child.once('exit',resolve);child.kill();});};
 const start=async()=>{child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:'14327',FLEET_DATA_DIR:dataDir,PUBLIC_ORIGIN:base},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',code=>reject(Error('Serveur arrêté '+code)));});};
 async function request(route,payload,cookie=''){
  const r=await fetch(base+route,{method:payload===undefined?'GET':'POST',headers:{...(payload===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:payload===undefined?undefined:JSON.stringify(payload)});
  const data=r.headers.get('content-type')?.includes('application/json')?await r.json():Buffer.from(await r.arrayBuffer());
  return {status:r.status,data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 try{
  await start();
  const admin=(await request('/api/setup',{name:'Admin test Pool',email:'pool-admin@example.test',password:'Mot-de-passe-test-Pool'})).cookie;
  let state=(await request('/api/state',undefined,admin)).data;
  state.companies=[{id:'co-a',name:'Société A'},{id:'co-b',name:'Société B'}];
  state.vehicles=['a','b','normal','a2'].map((id,i)=>({id:'v-'+id,plate:'POOL-'+id,model:'Modèle de test',site:'Site de test',energy:'Essence',km:1000,status:'Disponible',driverId:'',controlDate:'',vin:'CONFIDENTIEL'}));
  assert.equal((await request('/api/state',state,admin)).status,200);
  const people={};
  for(const [key,role,companyId] of [['managerA','manager','co-a'],['managerB','manager','co-b'],['otherManager','manager','co-a'],['alice','collaborator','co-a'],['bob','collaborator','co-a'],['bea','collaborator','co-b'],['unset','collaborator','']]){
   const email=key.toLowerCase()+'@example.test',password='Mot-de-passe-test-Pool';
   assert.equal((await request('/api/users',{name:key,email,password,role,companyId},admin)).status,200);
   const login=await request('/api/login',{email,password});people[key]={cookie:login.cookie,user:login.data.user};
  }
  state=(await request('/api/state',undefined,admin)).data;
  for(const v of state.vehicles)if(v.id!=='v-normal'){v.isPool=true;v.companyId=v.id==='v-b'?'co-b':'co-a';v.poolManagerId=people[v.id==='v-b'?'managerB':'managerA'].user.id;}
  assert.equal((await request('/api/state',state,admin)).status,200);
  const alice=people.alice.cookie,bob=people.bob.cookie,bea=people.bea.cookie,ma=people.managerA.cookie;
  let r;
  await t.test('accès anonyme, société et compte collaborateur limités',async()=>{
   assert.equal((await request('/api/pool')).status,401);
   const home=(await request('/api/pool',undefined,alice)).data;
   assert.deepEqual(home.vehicles.map(v=>v.id).sort(),['v-a','v-a2']);
   const s=(await request('/api/state',undefined,alice)).data;
   assert.equal(s.vehicles.length,2);assert.equal(s.vehicles[0].vin,undefined);assert.equal(s.companies.length,1);
   for(const route of ['/api/documents','/api/users','/api/audit','/api/tax','/api/pool/config'])assert.equal((await request(route,undefined,alice)).status,403,route);
   assert.equal((await request('/api/state',s,alice)).status,403);
   assert.equal((await request('/api/pool/requests',{vehicleId:'v-b',start:at(60),end:at(120),purpose:'Test'},alice)).status,403);
   assert.equal((await request('/api/pool/requests',{vehicleId:'v-normal',start:at(60),end:at(120),purpose:'Test'},alice)).status,400);
   assert.equal((await request('/api/pool',undefined,people.unset.cookie)).data.vehicles.length,0);
  });
  await t.test('demande soumise au gestionnaire, identité et statut non falsifiables',async()=>{
   const created=await request('/api/pool/requests',{vehicleId:'v-a',start:at(-10),end:at(120),purpose:'Déplacement de test',status:'Confirmée',requesterId:people.bob.user.id,managerId:people.managerB.user.id},alice);
   assert.equal(created.status,200,created.data.error);r=created.data;
   assert.equal(r.status,'Demandée');assert.equal(r.requesterId,people.alice.user.id);assert.equal(r.managerId,people.managerA.user.id);
   assert.equal((await request('/api/pool',undefined,ma)).data.notifications.length,1);
   assert.equal((await request('/api/pool/reservations/'+r.id,undefined,bob)).status,403);
   assert.equal((await request('/api/pool/reservations/'+r.id+'/decision',{version:r.version,decision:'approve'},alice)).status,403);
   assert.equal((await request('/api/pool/reservations/'+r.id+'/decision',{version:r.version,decision:'approve'},people.otherManager.cookie)).status,403);
   assert.equal((await request('/api/pool/reservations/'+r.id+'/departure',{version:r.version,at:at(-5),km:1000,comments:''},alice)).status,409);
  });
  await t.test('chevauchements partiels, complets et créneaux adjacents',async()=>{
   for(const [begin,finish] of [[-10,120],[0,60],[-20,130],[100,140]])assert.equal((await request('/api/pool/requests',{vehicleId:'v-a',start:at(begin),end:at(finish),purpose:'Conflit'},bob)).status,409);
   const adjacent=await request('/api/pool/requests',{vehicleId:'v-a',start:r.end,end:at(180),purpose:'Adjacent'},bob);
   assert.equal(adjacent.status,200,adjacent.data.error);
   assert.equal((await request('/api/pool/reservations/'+adjacent.data.id+'/cancel',{version:adjacent.data.version,comment:'Test terminé'},bob)).status,200);
   const avail=(await request('/api/pool?'+new URLSearchParams({start:at(0),end:at(60)}),undefined,bob)).data;
   assert.equal(avail.vehicles.find(v=>v.id==='v-a').available,false);
   assert.equal((await request('/api/pool/requests',{vehicleId:'v-a2',start:'2026-02-31T12:00',end:at(180),purpose:'Date impossible'},alice)).status,400);
  });
  await t.test('demande concurrente : un seul créneau accepté',async()=>{
   const result=await Promise.all([alice,bob].map(cookie=>request('/api/pool/requests',{vehicleId:'v-a2',start:at(60),end:at(120),purpose:'Concurrence'},cookie)));
   assert.deepEqual(result.map(x=>x.status).sort(),[200,409]);
   const i=result.findIndex(x=>x.status===200),b=result[i].data;
   await request('/api/pool/reservations/'+b.id+'/cancel',{version:b.version,comment:'Fin du test'},[alice,bob][i]);
  });
  await t.test('validation et protection contre réécriture et réaffectation',async()=>{
   r=(await request('/api/pool/reservations/'+r.id+'/decision',{version:r.version,decision:'approve',comment:'Validé'},ma)).data;
   assert.equal(r.status,'Confirmée');
   assert.equal((await request('/api/pool/reservations/'+r.id+'/decision',{version:r.version-1,decision:'approve'},ma)).status,409);
   const s=(await request('/api/state',undefined,admin)).data;
   s.vehicles.find(v=>v.id==='v-a').isPool=false;
   assert.equal((await request('/api/state',s,admin)).status,400);
   const change=await request('/api/pool/users/'+people.alice.user.id,{role:'collaborator',companyId:'co-b'},admin);assert.equal(change.status,400);
   const bypass=(await request('/api/state',undefined,admin)).data;
   bypass.reservations.push({id:'bypass',vehicleId:'v-a',requester:'Faux',start:at(0),end:at(10),status:'Confirmée'});
   assert.equal((await request('/api/state',bypass,admin)).status,400);
  });
  async function upload(phase,view,index,owner=alice){
   return request('/api/pool/reservations/'+r.id+'/photo',{version:r.version,phase,view,mime:'image/png',filename:phase+'-'+view+'.png',base64:Buffer.concat([png,Buffer.from(String(index))]).toString('base64')},owner);
  }
  await t.test('photos protégées et brouillon enregistré sans transmission',async()=>{
   const noPhotos=await request('/api/pool/reservations/'+r.id+'/departure',{version:r.version,at:at(-5),km:1000,comments:''},alice);assert.equal(noPhotos.status,400);
   r=(await request('/api/pool/reservations/'+r.id+'/draft',{version:r.version,phase:'departure',at:at(-5),km:1000,comments:'Brouillon de test'},alice)).data;
   assert.equal(r.status,'Confirmée');assert.equal(r.departureDraft.comments,'Brouillon de test');
   assert.equal((await upload('departure','avd',1,bob)).status,403);
   const first=await upload('departure','avd',1);assert.equal(first.status,200,first.data.error);r=first.data;
   assert.equal((await upload('departure','arg',1)).status,400);
   const invalid=await request('/api/pool/reservations/'+r.id+'/photo',{version:r.version,phase:'departure',view:'arg',mime:'image/png',filename:'faux.png',base64:Buffer.from('texte').toString('base64')},alice);assert.equal(invalid.status,400);
   for(const [i,view] of ['arg','interieur','compteur'].entries()){const response=await upload('departure',view,i+2);assert.equal(response.status,200,response.data.error);r=response.data;}
   const photo=r.photos[0];
   assert.equal((await request('/api/pool/photos/'+photo.id,undefined,alice)).status,200);
   assert.equal((await request('/api/pool/photos/'+photo.id,undefined,ma)).status,200);
   assert.equal((await request('/api/pool/photos/'+photo.id,undefined,bob)).status,403);
   assert.equal((await request('/api/pool/photos/'+photo.id,undefined,bea)).status,403);
  });
  await t.test('départ contrôlé, compteur actualisé et photos figées',async()=>{
   assert.equal((await request('/api/pool/reservations/'+r.id+'/departure',{version:r.version,at:at(-5),km:999,comments:''},alice)).status,400);
   const response=await request('/api/pool/reservations/'+r.id+'/departure',{version:r.version,at:at(-5),km:1002,comments:'Départ vérifié'},alice);assert.equal(response.status,200,response.data.error);r=response.data;
   assert.equal(r.status,'En cours');assert.equal((await request('/api/state',undefined,admin)).data.vehicles.find(v=>v.id==='v-a').km,1002);
   assert.equal((await upload('departure','avd',30)).status,409);
   assert.equal((await request('/api/pool/reservations/'+r.id+'/cancel',{version:r.version,comment:'Impossible'},alice)).status,400);
  });
  await t.test('retour complet, photos distinctes, incident et notification ciblée',async()=>{
   assert.equal((await upload('return','avd',1)).status,400);
   for(const [i,view] of ['avd','arg','interieur','compteur'].entries()){const response=await upload('return',view,i+10);assert.equal(response.status,200,response.data.error);r=response.data;}
   const values={at:at(-1),km:1040,comments:'Retour vérifié',incident:true,incidentDetails:'Rayure constatée, test fictif'};
   assert.equal((await request('/api/pool/reservations/'+r.id+'/return',{version:r.version,...values,km:1001},alice)).status,400);
   assert.equal((await request('/api/pool/reservations/'+r.id+'/return',{version:r.version,...values,incidentDetails:''},alice)).status,400);
   const result=await request('/api/pool/reservations/'+r.id+'/return',{version:r.version,...values},alice);assert.equal(result.status,200,result.data.error);r=result.data;
   assert.equal(r.status,'Terminée');assert.equal(r.distanceKm,38);assert.equal(r.photos.length,8);assert.equal(r.managerReadAt,null);
   const s=(await request('/api/state',undefined,admin)).data;
   assert.equal(s.vehicles.find(v=>v.id==='v-a').km,1040);assert.equal(s.vehicles.find(v=>v.id==='v-a').status,'Indisponible');
   assert.equal(s.incidents.filter(i=>i.poolReservationId===r.id).length,1);assert.equal(s.mileage.filter(m=>m.poolReservationId===r.id).length,2);
   const managerInbox=(await request('/api/pool',undefined,ma)).data;
   assert.ok(managerInbox.notifications.some(n=>n.label.includes('INCIDENT SIGNALÉ')));
   assert.equal((await request('/api/pool',undefined,people.managerB.cookie)).data.notifications.length,0);
   assert.equal((await request('/api/pool/reservations/'+r.id+'/return',{version:r.version,...values},alice)).status,409);
  });
  await t.test('accusé de lecture du gestionnaire, refus motivé et annulation',async()=>{
   assert.equal((await request('/api/pool/reservations/'+r.id+'/acknowledge',{version:r.version,comment:''},alice)).status,403);
   r=(await request('/api/pool/reservations/'+r.id+'/acknowledge',{version:r.version,comment:'Incident pris en charge'},ma)).data;assert.ok(r.managerReadAt);
   const c=(await request('/api/pool/requests',{vehicleId:'v-a2',start:at(180),end:at(240),purpose:'Demande à refuser'},alice)).data;
   assert.equal((await request('/api/pool/reservations/'+c.id+'/decision',{version:c.version,decision:'refuse',comment:''},ma)).status,400);
   assert.equal((await request('/api/pool/reservations/'+c.id+'/decision',{version:c.version,decision:'refuse',comment:'Véhicule nécessaire à l’agence'},ma)).data.status,'Refusée');
   const next=(await request('/api/pool/requests',{vehicleId:'v-a2',start:at(180),end:at(240),purpose:'Créneau libéré'},bob)).data;
   assert.equal((await request('/api/pool/reservations/'+next.id+'/cancel',{version:next.version,comment:'Plus besoin'},bob)).data.status,'Annulée');
  });
  await t.test('réservations antérieures conservées, conflit et clôture encore possibles',async()=>{
   let s=(await request('/api/state',undefined,admin)).data;
   s.reservations.push({id:'legacy-normal',vehicleId:'v-normal',requester:'Ancienne demande',start:at(300),end:at(360),status:'Confirmée'});
   assert.equal((await request('/api/state',s,admin)).status,200);
   s=(await request('/api/state',undefined,admin)).data;
   Object.assign(s.vehicles.find(v=>v.id==='v-normal'),{isPool:true,companyId:'co-a',poolManagerId:people.managerA.user.id});
   assert.equal((await request('/api/state',s,admin)).status,200);
   assert.equal((await request('/api/pool/requests',{vehicleId:'v-normal',start:at(310),end:at(340),purpose:'Conflit avec historique'},alice)).status,409);
   s=(await request('/api/state',undefined,admin)).data;
   s.reservations.find(x=>x.id==='legacy-normal').status='Annulée';
   assert.equal((await request('/api/state',s,admin)).status,200);
   assert.equal((await request('/api/pool/requests',{vehicleId:'v-normal',start:at(310),end:at(340),purpose:'Après annulation historique'},alice)).status,200);
  });
  await t.test('administration et notifications protégées, incident bloquant la disponibilité',async()=>{
   assert.equal((await request('/api/pool/users/'+people.bob.user.id,{role:'admin',companyId:'co-a'},alice)).status,403);
   const notes=(await request('/api/pool',undefined,ma)).data.notifications;
   assert.equal((await request('/api/pool/notifications/'+notes[0].id+'/read',{},alice)).status,404);
   assert.equal((await request('/api/pool/notifications/'+notes[0].id+'/read',{},ma)).status,200);
   const availability=(await request('/api/pool?'+new URLSearchParams({start:at(500),end:at(600)}),undefined,alice)).data;
   assert.equal(availability.vehicles.find(v=>v.id==='v-a').available,false);
   assert.equal((await request('/api/pool/requests',{vehicleId:'v-a',start:at(500),end:at(600),purpose:'Véhicule incidenté'},alice)).status,400);
  });
  await t.test('persistance après redémarrage et migration idempotente',async()=>{
   const savedId=r.id;await stop();await start();
   const restored=(await request('/api/pool/reservations/'+savedId,undefined,ma)).data;
   assert.equal(restored.status,'Terminée');assert.equal(restored.photos.length,8);assert.equal(restored.return.km,1040);assert.ok(restored.managerReadAt);
   assert.equal((await request('/api/session',undefined,alice)).data.user.companyId,'co-a');
  });
 }finally{await stop();if(!path.resolve(dataDir).startsWith(path.resolve(tmpdir())+path.sep))throw Error('Répertoire temporaire hors périmètre');await rm(dataDir,{recursive:true,force:true});}
});
