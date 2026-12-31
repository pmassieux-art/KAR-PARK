import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {kassureLink} from '../employee-server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),base='http://127.0.0.1:14341';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6iHAAAAAASUVORK5CYII=','base64');
const pdf=n=>Buffer.from('%PDF-1.4\n% test '+n+'\n%%EOF');
const today=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris'}).format(new Date());

test('Lien K-assure : véhicule seulement, aucune donnée personnelle, code après le #',()=>{
 const u=new URL(kassureLink('https://k-assure.vercel.app/declaration',{vehicle:{plate:'AB-123-CD',brand:'Renault',model:'Kangoo'},code:'abc'}));
 assert.equal(u.pathname,'/declaration');assert.deepEqual([...u.searchParams.keys()],['source','immatriculation','vehicule']);
 assert.equal(u.searchParams.get('vehicule'),'Renault Kangoo');assert.equal(u.hash,'#kp=abc');
});

test('Espace salarié : comptes, documents, kilométrage, factures validées par le gestionnaire, cloisonnement',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'fleet-employee-test-'));let child;
 const request=async(route,payload,cookie='')=>{const r=await fetch(base+route,{method:payload===undefined?'GET':'POST',headers:{...(payload===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:payload===undefined?undefined:JSON.stringify(payload)});
  const data=r.headers.get('content-type')?.includes('application/json')?await r.json():Buffer.from(await r.arrayBuffer());return {status:r.status,data,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 try{
  child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:'14341',FLEET_DATA_DIR:dataDir,PUBLIC_ORIGIN:base},stdio:['ignore','pipe','pipe']});
  await new Promise((ok,ko)=>{child.stdout.once('data',ok);child.once('exit',c=>ko(Error('Serveur arrêté '+c)));});
  const admin=(await request('/api/setup',{name:'Admin',email:'admin@example.test',password:'Mot-de-passe-admin-1'})).cookie;
  let state=(await request('/api/state',undefined,admin)).data;
  state.drivers=[{id:'d1',name:'Alice Martin',site:'Pantin',email:'alice@example.test'},{id:'d2',name:'Bruno Petit',site:'Plaisir',email:''}];
  state.vehicles=[{id:'v1',plate:'AA-111-AA',brand:'Renault',model:'Kangoo',site:'Pantin',energy:'Diesel',km:10000,status:'En service',driverId:'d1',controlDate:'',vin:'VF1TEST'},{id:'v2',plate:'BB-222-BB',model:'Clio',site:'Plaisir',energy:'Essence',km:5000,status:'En service',driverId:'d2',controlDate:''}];
  state.contracts=[{id:'c1',vehicleId:'',title:'Flotte',supplier:'Assureur Flotte',reference:'POL-42',kind:'Assurance',start:'2026-01-01',end:'2026-12-31',status:'Actif',notes:''}];
  assert.equal((await request('/api/state',state,admin)).status,200);

  // Création des accès par l'administrateur
  assert.equal((await request('/api/employees/accounts',{driverId:'d1',email:'alice@example.test',password:'Provisoire-Alice-1'},admin)).status,200);
  assert.equal((await request('/api/employees/accounts',{driverId:'d2',email:'bruno@example.test',password:'Provisoire-Bruno-1'},admin)).status,200);
  assert.equal((await request('/api/employees/accounts',{driverId:'d1',email:'autre@example.test',password:'Provisoire-Alice-1'},admin)).status,400,'un seul compte par conducteur');
  const alice=(await request('/api/login',{email:'alice@example.test',password:'Provisoire-Alice-1'})).cookie;
  const bruno=(await request('/api/login',{email:'bruno@example.test',password:'Provisoire-Bruno-1'})).cookie;

  // Cloisonnement : le salarié n'accède qu'à son espace
  assert.equal((await request('/api/state',undefined,alice)).status,403);
  assert.equal((await request('/api/documents',undefined,alice)).status,403);
  assert.equal((await request('/api/employees',undefined,alice)).status,403);
  let me=(await request('/api/me',undefined,alice)).data;
  assert.equal(me.driver.name,'Alice Martin');assert.deepEqual(me.vehicles.map(v=>v.plate),['AA-111-AA']);
  assert.equal(me.vehicles[0].insurance.reference,'POL-42');
  // Passage vers K-assure : redirection avec un code à usage unique, réservé au véhicule du conducteur
  const go=(route,cookie)=>fetch(base+route,{redirect:'manual',headers:cookie?{Cookie:cookie}:{}});
  assert.equal(me.vehicles[0].kassure,'/api/me/kassure?vehicleId=v1');
  const jump=await go(me.vehicles[0].kassure,alice);assert.equal(jump.status,303);const target=new URL(jump.headers.get('location'));
  assert.equal(target.origin,'https://k-assure.vercel.app');assert.equal(target.searchParams.get('immatriculation'),'AA-111-AA');assert.doesNotMatch(target.href,/alice/i);
  const code=target.hash.slice('#kp='.length);
  for(const c of [code,'kassure:'+code])assert.equal((await request('/api/me',undefined,'fleet_session='+c)).status,401,'le code n’ouvre pas KAR-PARK');
  const ex=await request('/api/kassure/exchange',{code});assert.equal(ex.status,200);
  assert.deepEqual(ex.data,{email:'alice@example.test',name:'Alice Martin',site:'Pantin',vehicle:{plate:'AA-111-AA',label:'Renault Kangoo',parkNumber:'',site:'Pantin'}});
  assert.equal((await request('/api/kassure/exchange',{code})).status,410,'une seule utilisation');
  for(const c of ['',null,'%','a'.repeat(64)])assert.equal((await request('/api/kassure/exchange',{code:c})).status,410);
  assert.equal((await go('/api/me/kassure?vehicleId=v2',alice)).status,403,'véhicule d’un autre');
  assert.equal((await go('/api/me/kassure?vehicleId=v1')).headers.get('location'),'/espace');

  // Documents partagés par le gestionnaire
  let adm=(await request('/api/employees/documents',{category:'Carte grise',scope:'vehicle',vehicleId:'v1',file:{filename:'cg.pdf',mime:'application/pdf',base64:pdf('cg').toString('base64')}},admin));
  assert.equal(adm.status,200);
  adm=(await request('/api/employees/documents',{category:'Attestation d’assurance',scope:'fleet',file:{filename:'attestation.pdf',mime:'application/pdf',base64:pdf('att').toString('base64')}},admin)).data;
  const cg=adm.documents.find(d=>d.category==='Carte grise');
  me=(await request('/api/me',undefined,alice)).data;assert.equal(me.vehicles[0].documents.length,2);
  assert.equal((await request('/api/me/documents/'+cg.id,undefined,alice)).status,200);
  assert.equal((await request('/api/me/documents/'+cg.id,undefined,bruno)).status,404,'carte grise d’un autre véhicule');
  const bme=(await request('/api/me',undefined,bruno)).data;assert.equal(bme.vehicles[0].documents.length,1,'attestation flotte visible par tous');
  await request(`/api/employees/documents/${cg.id}/share`,{shared:false},admin);
  assert.equal((await request('/api/me/documents/'+cg.id,undefined,alice)).status,404,'document retiré');

  // Kilométrage
  assert.equal((await request('/api/me/mileage',{vehicleId:'v2',date:today,km:6000},alice)).status,403,'véhicule d’un autre conducteur');
  assert.equal((await request('/api/me/mileage',{vehicleId:'v1',date:today,km:9000},alice)).status,400,'compteur en baisse');
  assert.equal((await request('/api/me/mileage',{vehicleId:'v1',date:'2099-01-01',km:12000},alice)).status,400,'date future');
  me=(await request('/api/me/mileage',{vehicleId:'v1',date:today,km:12500},alice)).data;
  assert.equal(me.vehicles[0].km,12500);assert.equal(me.vehicles[0].readings[0].source,'Conducteur');

  // Facture de charge : dépôt puis validation gestionnaire
  me=(await request('/api/me/claims',{vehicleId:'v1',category:'Carburant',amount:72.4,date:today,supplier:'Station',liters:40,file:{filename:'ticket.png',mime:'image/png',base64:png.toString('base64')}},alice)).data;
  assert.equal(me.claims[0].status,'À valider');
  assert.equal((await request('/api/me/documents/'+me.claims[0].documentId,undefined,alice)).status,200,'le salarié revoit son justificatif');
  assert.equal((await request('/api/me/documents/'+me.claims[0].documentId,undefined,bruno)).status,404);
  me=(await request('/api/me/claims',{vehicleId:'v1',category:'Parking',amount:12,date:today,file:{filename:'parking.pdf',mime:'application/pdf',base64:pdf('pk').toString('base64')}},alice)).data;
  assert.equal((await request('/api/me/claims',{vehicleId:'v1',category:'Péage',amount:5,date:today},alice)).status,400,'justificatif obligatoire');
  const [parking,fuel]=me.claims;
  // Le justificatif ne peut pas être validé par l'écran Documents (évite la double dépense)
  const rev=(await request('/api/state',undefined,admin)).data.revision;
  assert.equal((await request(`/api/documents/${fuel.documentId}/review`,{confirmed:true,revision:rev,documentRevision:0,kind:'Facture',record:{vehicleId:'v1',date:today,amount:72.4,label:'x',type:'Carburant'}},admin)).status,400);
  adm=(await request('/api/employees/claims/'+fuel.id,{decision:'validate',type:'Carburant',amount:72.4},admin)).data;
  assert.equal(adm.claims.find(c=>c.id===fuel.id).status,'Validée');
  assert.equal((await request('/api/employees/claims/'+fuel.id,{decision:'validate'},admin)).status,409);
  assert.equal((await request('/api/employees/claims/'+parking.id,{decision:'refuse',reason:''},admin)).status,400);
  await request('/api/employees/claims/'+parking.id,{decision:'refuse',reason:'Ticket illisible'},admin);
  state=(await request('/api/state',undefined,admin)).data;
  const exp=state.expenses.find(e=>e.claimId===fuel.id);assert.equal(exp.amount,72.4);assert.equal(exp.vehicleId,'v1');assert.equal(exp.documentId,fuel.documentId);
  assert.equal(state.expenses.length,1);
  me=(await request('/api/me',undefined,alice)).data;assert.equal(me.claims.find(c=>c.id===parking.id).reason,'Ticket illisible');

  // Un lecteur consulte sans décider ; K-assure configurable par l'administrateur
  assert.equal((await request('/api/employees/config',{kassureUrl:'http://non-securise'},admin)).status,400);
  await request('/api/employees/config',{kassureUrl:'https://k-assure.vercel.app/declarer'},admin);
  assert.match((await go(me.vehicles[0].kassure,alice)).headers.get('location'),/^https:\/\/k-assure\.vercel\.app\/declarer\?/);
  // Bascule administrateur ↔ conducteur : l'administrateur rattache son compte à sa propre fiche
  assert.equal((await request('/api/me',undefined,admin)).data.driver,null);
  state=(await request('/api/state',undefined,admin)).data;state.drivers.push({id:'d3',name:'Admin Conducteur',site:'Pantin',email:'admin@example.test'});state.vehicles.push({id:'v3',plate:'CC-333-CC',model:'Megane',site:'Pantin',energy:'Hybride',km:100,status:'En service',driverId:'d3',controlDate:''});
  assert.equal((await request('/api/state',state,admin)).status,200);
  const adminId=(await request('/api/session',undefined,admin)).data.user.id;
  assert.equal((await request('/api/employees/link',{userId:adminId,driverId:'d3'},admin)).status,200);
  me=(await request('/api/me',undefined,admin)).data;assert.deepEqual(me.vehicles.map(v=>v.plate),['CC-333-CC']);
  assert.equal((await request('/api/state',undefined,admin)).status,200,'l’administrateur garde son espace de gestion');
  assert.equal((await request('/api/employees/link',{userId:adminId,driverId:'d3'},alice)).status,403);
  // Page de l'espace salarié servie
  const page=await request('/espace');assert.equal(page.status,200);assert.match(page.data.toString(),/Mon espace salarié/);
 }finally{if(child&&child.exitCode===null)await new Promise(ok=>{child.once('exit',ok);child.kill();});await rm(dataDir,{recursive:true,force:true});}
});
