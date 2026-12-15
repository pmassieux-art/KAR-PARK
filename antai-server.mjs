// Service ANTAI : propositions de conducteurs, paramétrage et connecteur « convention ANTAI ».
// L'ANTAI ne publie pas d'API ouverte. La transmission automatique n'est possible qu'après
// signature d'une convention (flottes de plus de 1 000 véhicules) ; le format d'échange est alors
// fourni par l'ANTAI. Ce connecteur dépose un lot normalisé (JSON + CSV) dans un dossier d'échange
// ou l'envoie à l'adresse HTTPS convenue. Il reste désactivé tant qu'un administrateur ne l'a pas activé.
import {mkdir,writeFile,readdir,readFile,rename} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {randomUUID} from 'node:crypto';
import {suggestDesignees,designationRows,designationCsv,designee} from './public/antai.js';

export function createAntaiService({db,dir,getState,setState,validate,audit}){
 db.exec(`CREATE TABLE IF NOT EXISTS antai_config (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS antai_transmissions (id TEXT PRIMARY KEY,date TEXT NOT NULL,user_name TEXT NOT NULL,mode TEXT NOT NULL,notices TEXT NOT NULL,status TEXT NOT NULL,detail TEXT NOT NULL);`);
 const exchangeDir=process.env.ANTAI_EXCHANGE_DIR||path.join(dir,'antai-echange');
 const defaults={rebillFee:0,conventionEnabled:false,transport:'dossier',endpoint:'',conventionReference:'',legalEntity:'',siret:'',updatedAt:'',updatedBy:''};
 const config=()=>({...defaults,...JSON.parse(db.prepare('SELECT payload FROM antai_config WHERE id=1').get()?.payload||'{}')});
 const publicConfig=()=>({...config(),exchangeDir,tokenConfigured:!!process.env.ANTAI_CONVENTION_TOKEN,clientCertificateConfigured:!!(process.env.ANTAI_CLIENT_CERT&&process.env.ANTAI_CLIENT_KEY)});
 const pool=()=>{try{const emails=new Map(db.prepare('SELECT id,email FROM users').all().map(u=>[u.id,u.email]));return db.prepare('SELECT payload FROM pool_reservations').all().map(r=>{const x=JSON.parse(r.payload);return {...x,requesterEmail:emails.get(x.requesterId)||''};});}catch{return [];}};
 const fail=(message,status=400)=>{const e=Error(message);e.status=status;throw e;};
 const canEdit=user=>['admin','manager'].includes(user.role);

 function post(url,payload){
  return new Promise((resolve,reject)=>{
   const body=JSON.stringify(payload);const options={method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},timeout:30000};
   if(process.env.ANTAI_CONVENTION_TOKEN)options.headers.Authorization='Bearer '+process.env.ANTAI_CONVENTION_TOKEN;
   if(process.env.ANTAI_CLIENT_CERT&&process.env.ANTAI_CLIENT_KEY){options.cert=readFileSync(process.env.ANTAI_CLIENT_CERT);options.key=readFileSync(process.env.ANTAI_CLIENT_KEY);}
   const req=https.request(url,options,res=>{let raw='';res.on('data',c=>{raw+=c;if(raw.length>1e6)req.destroy();});res.on('end',()=>res.statusCode>=200&&res.statusCode<300?resolve({status:res.statusCode,body:raw.slice(0,4000)}):reject(Error(`Réponse ${res.statusCode} du service convenu : ${raw.slice(0,300)}`)));});
   req.on('timeout',()=>req.destroy(Error('Délai dépassé.')));req.on('error',reject);req.end(body);
  });
 }

 async function transmit(user,p){
  const c=config();if(!c.conventionEnabled)fail('Le connecteur « convention ANTAI » n’est pas activé. Utilisez l’export pour l’Espace gestionnaire de flotte.',409);
  if(p.revision!==getState().revision)fail('Les données ont changé. Actualisez avant de transmettre.',409);
  if(!Array.isArray(p.ids)||!p.ids.length||p.ids.length>500)fail('Sélectionnez entre 1 et 500 avis.');
  const state=getState(),fines=p.ids.map(id=>state.fines.find(f=>f.id===id));
  if(fines.some(f=>!f))fail('Avis introuvable.');
  const blocked=fines.filter(f=>f.status!=='Dossier prêt'||f.driverConfirmed!=='Oui'||designee(state,f).missing?.length);
  if(blocked.length)fail('Seuls les dossiers « Dossier prêt » complets et confirmés sont transmis : '+blocked.map(f=>f.noticeNumber).join(', '));
  const id=randomUUID(),rows=designationRows(state,fines),at=new Date().toISOString();
  const lot={format:'DRON-FLOTTE-DESIGNATION-1',lotId:id,creeLe:at,emetteur:{entite:c.legalEntity,siret:c.siret,convention:c.conventionReference},designations:rows.map(({missing,...r})=>r)};
  let detail;
  if(c.transport==='https'){
   if(!/^https:\/\//.test(c.endpoint))fail('Adresse HTTPS du service convenu manquante.');
   const r=await post(c.endpoint,lot);detail=`HTTPS ${r.status} · ${r.body}`;
  }else{
   const outbox=path.join(exchangeDir,'depot');await mkdir(outbox,{recursive:true});const stamp=at.replace(/[:.]/g,'-');
   await writeFile(path.join(outbox,`designations-${stamp}.json`),JSON.stringify(lot,null,2),'utf8');
   await writeFile(path.join(outbox,`designations-${stamp}.csv`),designationCsv(rows),'utf8');
   detail='Lot déposé dans '+outbox;
  }
  const next=structuredClone(getState());
  for(const f of next.fines)if(p.ids.includes(f.id)){f.status='Envoi en cours';f.channel='Convention ANTAI (automatique)';f.submittedAt=at.slice(0,10);f.transmissionId=id;}
  const safe={...validate(next),revision:getState().revision+1};
  db.exec('BEGIN IMMEDIATE');
  try{db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(safe));db.prepare('INSERT INTO antai_transmissions VALUES (?,?,?,?,?,?,?)').run(id,at,user.name,c.transport,JSON.stringify(fines.map(f=>f.noticeNumber)),'Transmis',detail);audit(user,`ANTAI convention : lot ${id} (${fines.length} avis)`,safe.revision);db.exec('COMMIT');}
  catch(e){db.exec('ROLLBACK');throw e;}
  setState(safe);return {state:safe,transmission:{id,detail,count:fines.length}};
 }

 // Accusés de traitement déposés dans <dossier d'échange>/retour au format JSON :
 // [{"noticeNumber":"…","result":"Acceptée"|"Rejetée","reference":"…","date":"AAAA-MM-JJ","reason":"…"}]
 async function readAcks(user){
  const inbox=path.join(exchangeDir,'retour'),done=path.join(inbox,'traites');await mkdir(done,{recursive:true});
  const files=(await readdir(inbox)).filter(f=>f.toLowerCase().endsWith('.json'));
  const next=structuredClone(getState());let accepted=0,rejected=0,unknown=[];
  for(const file of files){
   let items;try{items=JSON.parse(await readFile(path.join(inbox,file),'utf8'));}catch{unknown.push(file+' (JSON illisible)');continue;}
   for(const a of Array.isArray(items)?items:[]){
    const f=next.fines.find(f=>f.noticeNumber===String(a.noticeNumber||''));if(!f){unknown.push(String(a.noticeNumber));continue;}
    if(a.result==='Acceptée'){f.status='Dépôt effectué';f.receipt=String(a.reference||'Accusé '+file).slice(0,200);f.submittedAt=/^\d{4}-\d{2}-\d{2}$/.test(a.date)?a.date:f.submittedAt;accepted++;}
    else if(a.result==='Rejetée'){f.status='À désigner';f.notes=[f.notes,`Rejet ANTAI (${a.date||''}) : ${a.reason||'motif non communiqué'}`].filter(Boolean).join('\n').slice(0,9000);rejected++;}
   }
  }
  if(accepted||rejected){const safe={...validate(next),revision:getState().revision+1};db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(safe));audit(user,`ANTAI accusés : ${accepted} accepté(s), ${rejected} rejet(s)`,safe.revision);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}setState(safe);}
  for(const file of files)await rename(path.join(inbox,file),path.join(done,file)).catch(()=>{});
  return {state:getState(),accepted,rejected,unknown,files:files.length};
 }

 async function handle({req,res,url,user,p,reply}){
  const m=url.pathname.match(/^\/api\/antai\/fines\/([a-z0-9-]+)\/suggestions$/);
  if(req.method==='GET'&&m){const fine=getState().fines.find(f=>f.id===m[1]);if(!fine)return reply(res,404,{error:'PV introuvable.'});return reply(res,200,{suggestions:suggestDesignees(getState(),fine,pool())});}
  if(url.pathname==='/api/antai/config'){
   if(req.method==='GET')return reply(res,200,publicConfig());
   if(req.method==='POST'){
    if(user.role!=='admin')return reply(res,403,{error:'Accès administrateur requis.'});
    const fee=p.rebillFee===''||p.rebillFee===undefined||p.rebillFee===null?0:Number(p.rebillFee);if(!Number.isFinite(fee)||fee<0||fee>1000)fail('Frais de gestion : montant entre 0 et 1 000 €.');
    const c={rebillFee:Math.round(fee*100)/100,conventionEnabled:p.conventionEnabled===true,transport:p.transport==='https'?'https':'dossier',endpoint:String(p.endpoint||'').trim(),conventionReference:String(p.conventionReference||'').trim().slice(0,120),legalEntity:String(p.legalEntity||'').trim().slice(0,200),siret:String(p.siret||'').replace(/\s/g,'')};
    if(c.siret&&!/^\d{14}$/.test(c.siret))fail('SIRET : 14 chiffres attendus.');
    if(c.endpoint&&!/^https:\/\/[^\s]+$/.test(c.endpoint))fail('L’adresse du service doit commencer par https://');
    if(c.conventionEnabled&&!c.conventionReference)fail('Indiquez la référence de la convention signée avec l’ANTAI avant d’activer le connecteur.');
    if(c.conventionEnabled&&c.transport==='https'&&!c.endpoint)fail('Indiquez l’adresse HTTPS communiquée par l’ANTAI.');
    db.prepare('INSERT INTO antai_config(id,payload) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(JSON.stringify({...c,updatedAt:new Date().toISOString(),updatedBy:user.name}));
    audit(user,'Paramètres ANTAI modifiés'+(c.conventionEnabled?' (convention active)':''));return reply(res,200,publicConfig());
   }
  }
  if(req.method==='GET'&&url.pathname==='/api/antai/transmissions')return reply(res,200,db.prepare('SELECT * FROM antai_transmissions ORDER BY date DESC LIMIT 50').all().map(r=>({...r,notices:JSON.parse(r.notices)})));
  if(req.method==='POST'&&url.pathname==='/api/antai/transmit'){if(!canEdit(user))return reply(res,403,{error:'Votre compte ne peut pas transmettre de désignation.'});return reply(res,200,await transmit(user,p));}
  if(req.method==='POST'&&url.pathname==='/api/antai/acks'){if(!canEdit(user))return reply(res,403,{error:'Lecture seule.'});return reply(res,200,await readAcks(user));}
  return reply(res,404,{error:'Introuvable.'});
 }
 return {handle};
}
