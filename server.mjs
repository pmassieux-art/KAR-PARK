import http from 'node:http';
import {createPoolService} from './pool-server.mjs';
import {createAntaiService} from './antai-server.mjs';
import {createEmployeeService} from './employee-server.mjs';
import {searchMemos,memoFor,memoKeys,memoPdf,genericPdf} from './attestations.mjs';
import {designee as antaiDesignee,designationDeadline,paymentSchedule,ANTAI_LINKS} from './public/antai.js';
import {readFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomUUID, randomBytes, scryptSync, timingSafeEqual, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {MODULES,EXTRA_COLLECTIONS,validateModules,isDate} from './public/modules.js';
import {taxFleet} from './public/tax.js';
import {extractDocument} from './public/extraction.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.FLEET_DATA_DIR || (process.env.VERCEL ? '/tmp/kar-park' : path.join(root, 'data'));
const pgMode = !!process.env.DATABASE_URL;
const port = Number(process.env.PORT || 4317);
const host = process.env.HOST || '127.0.0.1';
const origin = process.env.PUBLIC_ORIGIN || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL : `http://127.0.0.1:${port}`);
const empty = () => ({revision:0,schemaVersion:2, demo:false, vehicles:[], drivers:[], maintenance:[], expenses:[], incidents:[],...Object.fromEntries(EXTRA_COLLECTIONS.map(k=>[k,[]]))});
await mkdir(dir,{recursive:true});
// Base : PostgreSQL (Supabase) si DATABASE_URL est défini, sinon SQLite locale.
const db = pgMode ? new (await import('./pg-sync.mjs')).PgDatabaseSync(process.env.DATABASE_URL) : new DatabaseSync(path.join(dir,'fleet.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS fleet (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT,date TEXT NOT NULL,user_name TEXT NOT NULL,action TEXT NOT NULL,revision INTEGER);
CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY,filename TEXT NOT NULL,mime TEXT NOT NULL,sha TEXT NOT NULL UNIQUE,bytes BLOB NOT NULL,metadata TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tax_runs (id TEXT PRIMARY KEY,date TEXT NOT NULL,user_name TEXT NOT NULL,revision INTEGER NOT NULL,result TEXT NOT NULL);
`);
let state={...empty(),...JSON.parse(db.prepare('SELECT payload FROM fleet WHERE id=1').get()?.payload||JSON.stringify(empty())),schemaVersion:2};
db.prepare('INSERT OR IGNORE INTO fleet(id,payload) VALUES (1,?)').run(JSON.stringify(state));
const digest=v=>createHash('sha256').update(v).digest('hex');
function hashPassword(password){if(typeof password!=='string'||password.length<12||password.length>200)throw Error('Le mot de passe doit contenir entre 12 et 200 caractères.');const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');}
function verifyPassword(password,hash){if(typeof password!=='string'||password.length>200)return false;const [salt,key]=hash.split(':');return timingSafeEqual(Buffer.from(key,'hex'),scryptSync(password,salt,64));}
const publicUser=u=>({id:u.id,name:u.name,email:u.email,role:u.role,active:!!u.active,companyId:u.company_id||'',driverId:u.driver_id||''});
function currentUser(req){const token=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('fleet_session='))?.slice(14);if(!token)return null;return db.prepare('SELECT u.* FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1').get(digest(token),Date.now());}
function audit(user,action,revision=null){db.prepare('INSERT INTO audit(date,user_name,action,revision) VALUES (?,?,?,?)').run(new Date().toISOString(),user.name,action,revision);}
// Les morceaux sont assemblés en octets avant décodage UTF-8 : un caractère accentué peut être coupé entre deux morceaux.
async function body(req,limit=3_000_000){const parts=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Données trop volumineuses.');parts.push(chunk);}try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw Error('JSON invalide.');}}
const attempts=new Map();
let saving = Promise.resolve();
const categories = ['vehicles','drivers','maintenance','expenses','incidents',...EXTRA_COLLECTIONS];
const enums = {status:['Disponible','En service','Immobilisé','Indisponible','Stationné','Archivé','À qualifier'],energy:['Diesel','Essence','Hybride','Électrique','Autre','Non renseigné'],maintenanceStatus:['À planifier','Planifié','Terminé'],incidentStatus:['Ouvert','En cours','Clos'],expenseType:['Carburant','Recharge','Entretien','Assurance','Location','Péage','Amende','Autre'],incidentType:['Accident','Panne','Contravention','Autre']};
function validate(data) {
  if(!data || typeof data !== 'object' || typeof data.demo !== 'boolean') throw Error('Format de données invalide.');
  data={...empty(),...data};
  const ids = new Set();
  for(const key of categories) {
    if(!Array.isArray(data[key]) || data[key].length>10000) throw Error('Collection invalide : '+key);
    for(const row of data[key]) {
      if(!row || typeof row.id!=='string' || !row.id || ids.has(row.id)) throw Error('Identifiant invalide ou dupliqué.');
      ids.add(row.id);
      for(const value of Object.values(row)) if(typeof value==='string' && value.length>10000) throw Error('Texte trop long.');
    }
  }
  const required=(r,k)=>{if(typeof r[k]!=='string'||!r[k].trim())throw Error('Champ obligatoire : '+k);};
  const choice=(v,k)=>{if(!enums[k].includes(v))throw Error('Valeur invalide : '+k);};
  const number=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0)throw Error('Nombre invalide : '+k);};
  const date=(v)=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('Date invalide.');};
  const plates = new Set();
  for(const r of data.drivers){ required(r,'name'); required(r,'site'); }
  for(const r of data.vehicles){
    for(const k of ['plate','model','site']) required(r,k);
    const plate=r.plate.toUpperCase().replace(/[\s-]/g,'');
    if(plates.has(plate))throw Error('Cette immatriculation existe déjà.'); plates.add(plate);
    if(r.km!==null)number(r.km,'kilométrage'); choice(r.status,'status'); choice(r.energy,'energy');
    if(r.driverId&&!data.drivers.some(d=>d.id===r.driverId))throw Error('Conducteur introuvable.');

    if(r.controlDate)date(r.controlDate);
  }
  for(const key of ['maintenance','expenses','incidents'])for(const r of data[key]){
    if(!data.vehicles.some(v=>v.id===r.vehicleId))throw Error('Véhicule introuvable.');
    date(r.date);
    if(key==='maintenance'){required(r,'title');choice(r.status,'maintenanceStatus'); if(r.km!==null&&r.km!==undefined)number(r.km,'échéance kilométrique');}
    if(key==='expenses'){number(r.amount,'montant');choice(r.type,'expenseType');required(r,'label');}
    if(key==='incidents'){required(r,'title');choice(r.type,'incidentType');choice(r.status,'incidentStatus');}
  }
  validateModules(data);
  for(const key of categories)for(const row of data[key])for(const field of ['documentId','receiptDocumentId'])if(row[field]&&!db.prepare('SELECT id FROM documents WHERE id=?').get(row[field]))throw Error('Document lié introuvable.');
  for(const doc of db.prepare('SELECT metadata FROM documents').all()){const m=JSON.parse(doc.metadata);if(m.vehicleId&&!data.vehicles.some(v=>v.id===m.vehicleId))throw Error('Ce véhicule possède un document archivé.');}
  for(const v of data.vehicles){const readings=data.mileage.filter(r=>r.vehicleId===v.id).sort((a,b)=>a.date.localeCompare(b.date));for(let i=1;i<readings.length;i++)if(readings[i].km<readings[i-1].km)throw Error('Le compteur ne peut pas diminuer entre deux relevés.');const last=readings.at(-1);if(last)v.km=Math.max(v.km,last.km);}
  return {schemaVersion:2,...Object.fromEntries(['demo',...categories].map(k=>[k,data[k]]))};
}
function sample(){
 const d=(offset)=>{const v=new Date();v.setDate(v.getDate()+offset);return [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-');};
 const drivers=[['Camille Martin','Paris'],['Thomas Bernard','Lyon'],['Sarah Dubois','Paris'],['Nicolas Petit','Lille'],['Emma Laurent','Lyon']].map(([name,site],i)=>({id:'d'+i,name,site,email:'',phone:''}));
 const models=['Peugeot 3008','Renault Kangoo','Tesla Model 3','Citroën Berlingo','Renault Clio','Peugeot e-208','Ford Transit','Toyota Corolla'];
 const vehicles=models.map((model,i)=>({id:'v'+i,model,plate:['GX-248-LM','FW-916-BC','HB-032-KT','GE-781-NP','FT-453-RD','HC-209-VS','GD-627-JA','GY-864-EF'][i],site:['Paris','Lyon','Paris','Lille','Lyon','Paris','Lille','Lyon'][i],energy:['Hybride','Diesel','Électrique','Diesel','Essence','Électrique','Diesel','Hybride'][i],km:[28450,67280,18920,94310,41200,12600,112400,35700][i],status:i===3?'Immobilisé':i<5?'En service':'Disponible',driverId:i<5?'d'+i:'',controlDate:d(i===6?-5:i===1?18:180+i*21),notes:''}));
 const maintenance=[{id:'m0',vehicleId:'v3',title:'Révision et remplacement des freins',date:d(-3),status:'Planifié',km:95000,garage:'Garage du Centre',notes:''},{id:'m1',vehicleId:'v1',title:'Vidange et filtres',date:d(6),status:'À planifier',km:70000,garage:'',notes:''},{id:'m2',vehicleId:'v0',title:'Révision constructeur',date:d(14),status:'Planifié',km:30000,garage:'Atelier République',notes:''},{id:'m3',vehicleId:'v4',title:'Remplacement des pneumatiques',date:d(-12),status:'Terminé',km:null,garage:'Garage du Centre',notes:''}];
 const expenses=Array.from({length:30},(_,i)=>({id:'e'+i,vehicleId:'v'+(i%8),date:d(-i*5),type:['Carburant','Entretien','Assurance','Recharge','Location'][i%5],amount:[86.4,325,94.5,28.8,410][i%5]+i,label:['Plein de carburant','Intervention atelier','Prime mensuelle','Recharge publique','Loyer mensuel'][i%5],notes:''}));
 const incidents=[{id:'i0',vehicleId:'v3',title:'Bruit au freinage signalé',date:d(-4),type:'Panne',status:'En cours',notes:'Diagnostic prévu avec le garage.'},{id:'i1',vehicleId:'v0',title:'Impact sur le pare-brise',date:d(-8),type:'Accident',status:'Ouvert',notes:'Demande de devis à préparer.'}];
 return {...empty(),demo:true,drivers,vehicles,maintenance,expenses,incidents};
}
async function save(next,user,action){
 pool.validateConfig(next,state);
 const safe={...validate(next),revision:state.revision+1};
 db.exec('BEGIN IMMEDIATE');
 try{db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(safe));audit(user,action,safe.revision);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}state=safe;return state;
}
function reply(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));}
const pool=createPoolService({db,getState:()=>state,setState:next=>{state=next;},validate,audit});
const antai=createAntaiService({db,dir,getState:()=>state,setState:next=>{state=next;},validate,audit});
const employee=createEmployeeService({db,getState:()=>state,setState:next=>{state=next;},validate,audit});
// Avec plusieurs instances (Vercel), on relit la flotte si une autre instance l'a modifiée.
function refresh(){if(!pgMode)return;const r=db.prepare('SELECT revision FROM fleet WHERE id=1').get();if(r&&r.revision!==state.revision)state={...empty(),...JSON.parse(db.prepare('SELECT payload FROM fleet WHERE id=1').get().payload),schemaVersion:2};}
export const app=async(req,res)=>{
 try {
  refresh();
  const allowedOrigins=[origin,...(host==='127.0.0.1'?['http://127.0.0.1:'+port,'http://localhost:'+port]:[]),...[process.env.VERCEL_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL,process.env.VERCEL_BRANCH_URL].filter(Boolean).map(h=>'https://'+h)];
  if(!allowedOrigins.some(o=>new URL(o).host===req.headers.host))return reply(res,403,{error:'Hôte non autorisé.'});
  if(req.headers.origin&&!allowedOrigins.includes(req.headers.origin))return reply(res,403,{error:'Origine non autorisée.'});
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&url.pathname==='/api/health')return reply(res,200,{application:'dron-flotte',instance:digest(path.resolve(dir))});
  if(req.method==='POST'&&!req.headers['content-type']?.startsWith('application/json'))return reply(res,415,{error:'JSON requis.'});
  const setup=db.prepare('SELECT COUNT(*) AS n FROM users').get().n===0;
  const user=currentUser(req);
  if(req.method==='GET'&&url.pathname==='/api/session')return reply(res,200,{setup,user:user?publicUser(user):null});
  if(req.method==='POST'&&['/api/setup','/api/login'].includes(url.pathname)){
   const p=await body(req);
   if(url.pathname==='/api/setup'){
    if(!setup||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress))return reply(res,403,{error:'Initialisation uniquement sur le serveur local.'});
    if(typeof p.name!=='string'||!p.name.trim()||typeof p.email!=='string'||!/^\S+@\S+\.\S+$/.test(p.email))throw Error('Nom et adresse e-mail valides requis.');
    // Recheck after receiving the request body to prevent concurrent first-admin creation.
    if(db.prepare('SELECT COUNT(*) AS n FROM users').get().n) return reply(res,409,{error:'Espace déjà initialisé.'});
    db.prepare('INSERT INTO users(id,name,email,password,role) VALUES (?,?,?,?,?)').run(randomUUID(),p.name.trim(),p.email.trim().toLowerCase(),hashPassword(p.password),'admin');
   }
   // Sur Vercel, l'adresse du visiteur est fournie par x-forwarded-for (renseigné par Vercel lui-même).
   const ip=(process.env.VERCEL?String(req.headers['x-forwarded-for']||'').split(',')[0].trim():'')||req.socket?.remoteAddress||'inconnue';
   const rate=attempts.get(ip)||{count:0,until:Date.now()+900000};
   if(rate.until<Date.now()){rate.count=0;rate.until=Date.now()+900000;}
   if(rate.count>=10)return reply(res,429,{error:'Trop de tentatives. Réessayez dans 15 minutes.'});
   const found=db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(String(p.email||'').trim().toLowerCase());
   if(!found||!verifyPassword(p.password,found.password)){rate.count++;attempts.set(ip,rate);return reply(res,401,{error:'Identifiants incorrects.'});}
   attempts.delete(ip);const token=randomBytes(32).toString('hex');
   db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
   db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES (?,?,?)').run(digest(token),found.id,Date.now()+8*3600000);
   res.setHeader('Set-Cookie',`fleet_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${origin.startsWith('https:')?'; Secure':''}`);
   audit(found,'Connexion');return reply(res,200,{user:publicUser(found)});
  }
  // K-assure échange ici, de serveur à serveur, le code reçu du conducteur.
  if(req.method==='POST'&&url.pathname==='/api/kassure/exchange')return reply(res,200,employee.kassureExchange((await body(req,2000)).code));
  if(req.method==='GET'&&url.pathname==='/api/me/kassure'&&!user){res.writeHead(303,{Location:'/espace','Cache-Control':'no-store'});return res.end();}
  if(url.pathname.startsWith('/api/')&&!user)return reply(res,401,{error:'Connectez-vous pour accéder à votre flotte.'});
  // Espace salarié (/api/me) et son administration (/api/employees) ; un compte « Salarié conducteur » n'accède qu'à son espace.
  const employeeRoute=url.pathname==='/api/me'||url.pathname.startsWith('/api/me/')||url.pathname==='/api/employees'||url.pathname.startsWith('/api/employees/');
  if(user?.role==='driver'&&url.pathname.startsWith('/api/')&&!employeeRoute&&!['/api/logout','/api/password'].includes(url.pathname))return reply(res,403,{error:'Votre compte donne accès à votre espace salarié uniquement.',redirect:'/espace'});
  if(employeeRoute){
   const p=req.method==='POST'?await body(req,4_600_000):null;
   const run=async()=>{const out=await employee.handle({req,url,user,p,hashPassword,reply:(status,data)=>reply(res,status,data)});if(out?.redirect){res.writeHead(303,{Location:out.redirect,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();}if(out?.file){const name=out.file.filename.replace(/[\r\n"\\/]/g,'_');res.writeHead(200,{'Content-Type':out.file.mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(name)}`,'Content-Security-Policy':"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox"});res.end(out.file.bytes);}};
   if(req.method==='POST'){const op=saving.then(run);saving=op.catch(()=>{});return await op;}return await run();
  }
  if(url.pathname==='/api/pool'||url.pathname.startsWith('/api/pool/')){
   const p=req.method==='POST'?await body(req,12_000_000):null;
   const run=()=>pool.handle({req,res,url,user,p,reply});
   if(req.method==='POST'){const op=saving.then(run);saving=op.catch(()=>{});return await op;}return await run();
  }
  if(user?.role==='collaborator'&&url.pathname.startsWith('/api/')&&!['/api/state','/api/logout','/api/password','/api/model-photos'].includes(url.pathname)&&!url.pathname.startsWith('/api/model-photos/'))return reply(res,403,{error:'Votre espace collaborateur est dédié aux réservations de Pool.'});
  if(url.pathname.startsWith('/api/antai/')){
   const p=req.method==='POST'?await body(req):null;
   const run=()=>antai.handle({req,res,url,user,p,reply});
   if(req.method==='POST'){const op=saving.then(run);saving=op.catch(()=>{});return await op;}return await run();
  }
  if(req.method==='GET'&&(url.pathname==='/api/model-photos'||url.pathname.startsWith('/api/model-photos/'))){
   let catalog={models:{}};
   try{catalog=JSON.parse(await readFile(path.join(root,'public/vehicle-photos/catalog.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
   if(url.pathname==='/api/model-photos')return reply(res,200,catalog);
   const filename=url.pathname.slice('/api/model-photos/'.length);
   const allowed=/^[a-f0-9]{20}\.(jpg|png)$/.test(filename)&&Object.values(catalog.models||{}).some(entry=>entry.status==='verified'&&entry.photo?.file===filename);
   if(!allowed)return reply(res,404,{error:'Illustration introuvable.'});
   try{const bytes=await readFile(path.join(root,'public/vehicle-photos',filename));res.writeHead(200,{'Content-Type':filename.endsWith('.png')?'image/png':'image/jpeg','Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(bytes);}catch(e){if(e.code==='ENOENT')return reply(res,404,{error:'Illustration introuvable.'});throw e;}
  }
  if(req.method==='POST'&&url.pathname==='/api/logout'){
   const token=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('fleet_session='))?.slice(14);
   if(token)db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token));res.setHeader('Set-Cookie','fleet_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return reply(res,200,{ok:true});
  }
  if(req.method==='POST'&&url.pathname==='/api/password'){
   const p=await body(req);if(!verifyPassword(p.current,user.password))return reply(res,400,{error:'Mot de passe actuel incorrect.'});
   db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(p.password),user.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);audit(user,'Modification du mot de passe');return reply(res,200,{ok:true});
  }
  if(url.pathname==='/api/users'){
   if(user.role!=='admin')return reply(res,403,{error:'Accès administrateur requis.'});
   if(req.method==='GET')return reply(res,200,db.prepare('SELECT * FROM users ORDER BY name').all().map(publicUser));
   if(req.method==='POST'){
    const p=await body(req);
    if(p.action==='reset-password'){
     // Réinitialisation par un administrateur : mot de passe provisoire, sessions du compte fermées, trace au journal.
     if(p.id===user.id)throw Error('Pour votre propre compte, utilisez « Modifier mon mot de passe ».');
     const target=db.prepare('SELECT * FROM users WHERE id=?').get(p.id);if(!target)throw Error('Compte introuvable.');
     db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(p.password),target.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);audit(user,'Réinitialisation du mot de passe du compte '+target.email);
    }else if(p.action==='disable'){
     if(p.id===user.id)throw Error('Vous ne pouvez pas désactiver votre propre compte.');
     const target=db.prepare('SELECT * FROM users WHERE id=?').get(p.id);if(!target)throw Error('Compte introuvable.');
     pool.assertAccountChange(target.id,target.role,target.company_id,!target.active);
     db.prepare('UPDATE users SET active=? WHERE id=?').run(target.active?0:1,p.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(p.id);audit(user,(target.active?'Désactivation':'Réactivation')+' du compte '+target.email);
    }else{
     if(typeof p.name!=='string'||!p.name.trim()||typeof p.email!=='string'||!/^\S+@\S+\.\S+$/.test(p.email)||!['admin','manager','reader','collaborator'].includes(p.role))throw Error('Compte invalide.');
     if(db.prepare('SELECT id FROM users WHERE email=?').get(p.email.trim().toLowerCase()))throw Error('Cette adresse possède déjà un compte.');
     db.prepare('INSERT INTO users(id,name,email,password,role,company_id) VALUES (?,?,?,?,?,?)').run(randomUUID(),p.name.trim(),p.email.trim().toLowerCase(),hashPassword(p.password),p.role,pool.accountCompany(p.companyId||''));audit(user,'Création du compte '+p.email);
    }return reply(res,200,{ok:true});
   }
  }
  if(req.method==='GET'&&url.pathname==='/api/audit'){if(user.role!=='admin')return reply(res,403,{error:'Accès administrateur requis.'});return reply(res,200,db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all());}
  if(req.method==='GET'&&url.pathname==='/api/tax')return reply(res,200,taxFleet(state));
  if(url.pathname==='/api/tax-runs'){
   if(req.method==='GET')return reply(res,200,db.prepare('SELECT id,date,user_name,revision FROM tax_runs ORDER BY date DESC').all());
   if(req.method==='POST'){if(user.role==='reader')return reply(res,403,{error:'Lecture seule.'});const p=await body(req);if(p.revision!==state.revision)return reply(res,409,{error:'Actualisez les données avant de figer le calcul.'});const id=randomUUID(),result=taxFleet(state);db.prepare('INSERT INTO tax_runs VALUES (?,?,?,?,?)').run(id,new Date().toISOString(),user.name,state.revision,JSON.stringify(result));audit(user,'État fiscal 2026 figé '+id,state.revision);return reply(res,200,{id,...result});}
  }
  if(req.method==='GET'&&/^\/api\/tax-runs\/[a-z0-9-]+$/.test(url.pathname)){const row=db.prepare('SELECT * FROM tax_runs WHERE id=?').get(url.pathname.split('/')[3]);return row?reply(res,200,{...row,result:JSON.parse(row.result)}):reply(res,404,{error:'État introuvable.'});}
  if(req.method==='GET'&&/^\/api\/fines\/[a-z0-9-]+\/dossier$/.test(url.pathname)){
   const fine=state.fines.find(f=>f.id===url.pathname.split('/')[3]);if(!fine)return reply(res,404,{error:'PV introuvable.'});const v=state.vehicles.find(v=>v.id===fine.vehicleId),d=state.drivers.find(d=>d.id===fine.driverId);
   const identity=antaiDesignee(state,fine),missing=[...(fine.designationRequired==='Non'?[]:identity.missing||[])];
   if(fine.designationRequired!=='Non'&&fine.driverConfirmed!=='Oui')missing.push('Personne au volant à confirmer');
   return reply(res,200,{fine,vehicle:v,driver:d||null,rental:(state.rentals||[]).find(r=>r.id===fine.rentalId)||null,identity,missing,designationDeadline:designationDeadline(fine),schedule:paymentSchedule(fine),links:ANTAI_LINKS,transmitted:fine.channel==='Convention ANTAI (automatique)'&&['Envoi en cours','Dépôt effectué'].includes(fine.status),portal:ANTAI_LINKS.espace,message:'Dossier de désignation. Hors convention ANTAI activée, aucune transmission n’est effectuée par DRON Flotte : la saisie se fait sur l’Espace gestionnaire de flotte, puis la référence et le justificatif sont enregistrés ici.'});
  }
  // Attestations d'assurance des véhicules (mémos Filhet-Allard), réservées aux comptes de gestion ; le conducteur passe par /api/me.
  if(req.method==='GET'&&(url.pathname==='/api/attestations'||url.pathname.startsWith('/api/attestations/'))){
   if(url.pathname==='/api/attestations')return reply(res,200,searchMemos(state.vehicles,Object.fromEntries(['q','theme','link','offset'].map(k=>[k,(url.searchParams.get(k)||'').slice(0,100)]))));
   if(url.pathname==='/api/attestations/keys')return reply(res,200,memoKeys());
   const byVehicle=url.pathname.match(/^\/api\/attestations\/vehicle\/([^/]+)$/);
   if(byVehicle){const v=state.vehicles.find(v=>v.id===decodeURIComponent(byVehicle[1]));return v?reply(res,200,memoFor(v.plate)):reply(res,404,{error:'Véhicule introuvable.'});}
   const file=url.pathname.match(/^\/api\/attestations\/([a-z0-9-]+)\/pdf$/);if(!file)return reply(res,404,{error:'Introuvable.'});
   const out=file[1]==='generique'?genericPdf():memoPdf(file[1]);
   res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`inline; filename="${out.filename}"`,'Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(out.bytes);
  }
  if(url.pathname==='/api/documents'){
   if(req.method==='GET')return reply(res,200,db.prepare('SELECT id,filename,mime,metadata FROM documents ORDER BY rowid DESC').all().map(d=>({id:d.id,filename:d.filename,mime:d.mime,...JSON.parse(d.metadata)})));
   if(req.method==='POST'){
    if(user.role==='reader')return reply(res,403,{error:'Lecture seule.'});const p=await body(req,18_000_000);
    if(typeof p.base64!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(p.base64)||!['application/pdf','image/png','image/jpeg'].includes(p.mime))throw Error('PDF, PNG ou JPEG requis.');
    const bytes=Buffer.from(p.base64,'base64');if(!bytes.length||bytes.length>12_000_000)throw Error('Document vide ou supérieur à 12 Mo.');
    const signature=p.mime==='application/pdf'?bytes.subarray(0,5).toString()==='%PDF-':p.mime==='image/png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':bytes[0]===255&&bytes[1]===216&&bytes[2]===255;if(!signature)throw Error('Le contenu ne correspond pas au format annoncé.');
    const sha=digest(bytes);const existing=db.prepare('SELECT id FROM documents WHERE sha=?').get(sha);if(existing)return reply(res,409,{error:'Ce document est déjà enregistré. Utilisez Lire le document ou Relire le document sur sa ligne.',id:existing.id});
    if(typeof p.filename!=='string'||!p.filename.trim()||p.filename.length>240||typeof p.text!=='string'||p.text.length>100000)throw Error('Nom ou texte du document invalide.');
    const id=randomUUID(),meta={createdAt:new Date().toISOString(),createdBy:user.name,size:bytes.length,rawText:p.text,extraction:extractDocument(p.text),status:'À vérifier',revision:0,confidence:typeof p.confidence==='number'?Math.max(0,Math.min(100,p.confidence)):null,pages:p.pages||1};
    db.prepare('INSERT INTO documents VALUES (?,?,?,?,?,?)').run(id,p.filename,p.mime,sha,bytes,JSON.stringify(meta));audit(user,'Document ajouté : '+p.filename);return reply(res,200,{id,filename:p.filename,mime:p.mime,...meta});
   }
  }
  const docMatch=url.pathname.match(/^\/api\/documents\/([a-z0-9-]+)\/(file|review|recognition)$/);
  if(docMatch){
   const doc=db.prepare('SELECT * FROM documents WHERE id=?').get(docMatch[1]);if(!doc)return reply(res,404,{error:'Document introuvable.'});const meta=JSON.parse(doc.metadata);
   if(req.method==='GET'&&docMatch[2]==='file'){const filename=doc.filename.replace(/[\r\n"\\/]/g,'_');res.writeHead(200,{'Content-Type':doc.mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(filename)}`,'Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(Buffer.from(doc.bytes));}
   if(req.method==='POST'&&docMatch[2]==='recognition'){
    if(user.role==='reader')return reply(res,403,{error:'Lecture seule.'});
    const p=await body(req);
    if(typeof p.text!=='string'||!p.text.trim()||p.text.length>100000)throw Error('Texte reconnu vide ou trop long.');
    if(!Number.isInteger(p.pages)||p.pages<1||p.pages>20||!(p.confidence===null||(Number.isFinite(p.confidence)&&p.confidence>=0&&p.confidence<=100)))throw Error('Résultat de lecture invalide.');
    const op=saving.then(()=>{
     const current=JSON.parse(db.prepare('SELECT metadata FROM documents WHERE id=?').get(doc.id).metadata);
     if(current.status==='Validé')throw Error('Ce document a déjà été validé.');
     if(current.claimId)throw Error('Justificatif d’une note salarié : il se traite dans Espace salariés.');
     if(p.documentRevision!==current.revision){const e=Error('Document modifié : actualisez avant de relancer la lecture.');e.status=409;throw e;}
     const updated={...current,rawText:p.text,extraction:extractDocument(p.text),confidence:p.confidence,pages:p.pages,revision:current.revision+1,recognizedAt:new Date().toISOString(),recognizedBy:user.name};
     db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE documents SET metadata=? WHERE id=?').run(JSON.stringify(updated),doc.id);audit(user,'Document relu automatiquement : '+doc.filename);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
     return {id:doc.id,filename:doc.filename,mime:doc.mime,...updated};
    });saving=op.catch(()=>{});return reply(res,200,await op);
   }
   if(req.method==='POST'&&docMatch[2]==='review'){
    if(user.role==='reader')return reply(res,403,{error:'Lecture seule.'});const p=await body(req);if(p.confirmed!==true)throw Error('La relecture du document doit être confirmée.');
    const op=saving.then(async()=>{
     const current=JSON.parse(db.prepare('SELECT metadata FROM documents WHERE id=?').get(doc.id).metadata);
     if(current.status==='Validé')throw Error('Ce document a déjà été validé.');
     if(current.claimId)throw Error('Justificatif d’une note salarié : il se valide dans Espace salariés.');
     if(p.revision!==state.revision||p.documentRevision!==current.revision){const e=Error('Données modifiées : actualisez avant de valider.');e.status=409;throw e;}
     if(!['Facture','PV','Autre'].includes(p.kind))throw Error('Type de document invalide.');
     const next=structuredClone(state);let targetId=null,targetType=null;
     if(p.kind==='Facture'){targetId=randomUUID();targetType='expenses';if(!p.record||typeof p.record!=='object')throw Error('Facture incomplète.');next.expenses.push({id:targetId,documentId:doc.id,vehicleId:p.record.vehicleId,date:p.record.date,type:p.record.type||'Autre',amount:p.record.amount,label:p.record.label,reference:p.record.reference||'',supplier:p.record.supplier||'',notes:p.record.notes||''});}
     if(p.kind==='PV'){targetId=randomUUID();targetType='fines';if(!p.record||typeof p.record!=='object')throw Error('PV incomplet.');next.fines.push({...p.record,id:targetId,documentId:doc.id,status:'À vérifier',driverConfirmed:'Non',channel:'À définir',driverId:p.record.driverId||''});}
     if(p.kind==='Autre'&&p.record?.vehicleId&&!next.vehicles.some(v=>v.id===p.record.vehicleId))throw Error('Véhicule introuvable.');
     const safe={...validate(next),revision:state.revision+1};const updated={...current,status:'Validé',revision:current.revision+1,kind:p.kind,vehicleId:p.record?.vehicleId||'',reviewedBy:user.name,reviewedAt:new Date().toISOString(),targetId,targetType};
     db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(safe));db.prepare('UPDATE documents SET metadata=? WHERE id=?').run(JSON.stringify(updated),doc.id);audit(user,'Document vérifié : '+doc.filename+' → '+p.kind,safe.revision);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}state=safe;return {state,document:{id:doc.id,...updated}};
    });saving=op.catch(()=>{});return reply(res,200,await op);
   }
  }

  if(req.method==='GET'&&url.pathname==='/api/state')return reply(res,200,pool.stateFor(user));
  if(req.method==='POST'&&['/api/state','/api/demo','/api/empty'].includes(url.pathname)){
   if(!['admin','manager'].includes(user.role))return reply(res,403,{error:'Votre compte ne peut pas modifier le parc.'});
   if(url.pathname!=='/api/state'&&user.role!=='admin')return reply(res,403,{error:'Accès administrateur requis.'});
   if(!req.headers['content-type']?.startsWith('application/json'))return reply(res,415,{error:'JSON requis.'});
   const parts=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>30_000_000)return reply(res,413,{error:'Données trop volumineuses.'});parts.push(chunk);}const body=Buffer.concat(parts).toString('utf8');
   let payload;try{payload=JSON.parse(body);}catch{return reply(res,400,{error:'JSON invalide.'});}
   if(url.pathname==='/api/state'&&payload.schemaVersion!==2)return reply(res,409,{error:'La version de l’application a changé. Rechargez la page avant d’enregistrer.'});
   const operation=saving.then(async()=>{
    if(payload.revision!==state.revision){const e=Error('Les données ont changé dans une autre fenêtre. Actualisez avant de réessayer.');e.status=409;throw e;}
    if(url.pathname==='/api/state'&&payload.demo!==state.demo)throw Error('Le mode de données ne peut pas être modifié par cet écran.');
    const next=url.pathname==='/api/demo'?sample():url.pathname==='/api/empty'?empty():payload;
    let action=url.pathname==='/api/demo'?'Chargement des exemples':url.pathname==='/api/empty'?'Réinitialisation de la flotte':'';
    if(!action){const labels={vehicles:'véhicules',drivers:'conducteurs',maintenance:'entretiens',expenses:'dépenses',incidents:'incidents'};action=categories.filter(k=>JSON.stringify(next[k])!==JSON.stringify(state[k])).map(k=>{const before=new Map(state[k].map(r=>[r.id,r]));const after=new Map(next[k].map(r=>[r.id,r]));const added=next[k].filter(r=>!before.has(r.id)).length;const removed=state[k].filter(r=>!after.has(r.id)).length;const changed=next[k].filter(r=>before.has(r.id)&&JSON.stringify(r)!==JSON.stringify(before.get(r.id))).length;return `${labels[k]||MODULES[k]?.label||k} : ${added} ajout(s), ${changed} modification(s), ${removed} suppression(s)`;}).join(' ; ')||'Enregistrement sans modification';}
    return save(next,user,action);
   });saving=operation.catch(()=>{});
   return reply(res,200,await operation);
  }
  const vendor={
   '/vendor/tesseract.min.js':'tesseract.js/dist/tesseract.min.js',
   '/vendor/worker.min.js':'tesseract.js/dist/worker.min.js',
   '/vendor/lang/fra.traineddata.gz':'@tesseract.js-data/fra/4.0.0/fra.traineddata.gz',
   '/vendor/pdf.mjs':'pdfjs-dist/build/pdf.mjs',
   '/vendor/pdf.worker.mjs':'pdfjs-dist/build/pdf.worker.mjs'
  };
  let vendorFile=vendor[url.pathname];
  if(/^\/vendor\/core\/[a-z0-9.\-]+$/.test(url.pathname))vendorFile='tesseract.js-core/'+url.pathname.split('/').at(-1);
  if(/^\/vendor\/pdf-(fonts|cmaps|wasm)\/[a-zA-Z0-9_.-]+$/.test(url.pathname)){const [,kind,name]=url.pathname.match(/^\/vendor\/pdf-(fonts|cmaps|wasm)\/([a-zA-Z0-9_.-]+)$/);vendorFile='pdfjs-dist/'+({fonts:'standard_fonts',cmaps:'cmaps',wasm:'wasm'})[kind]+'/'+name;}
  if(req.method==='GET'&&vendorFile){try{const bytes=await readFile(path.join(root,'node_modules',vendorFile));res.writeHead(200,{'Content-Type':vendorFile.endsWith('.js')||vendorFile.endsWith('.mjs')?'text/javascript':vendorFile.endsWith('.wasm')?'application/wasm':'application/octet-stream','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(bytes);}catch{return reply(res,404,{error:'Composant OCR/PDF absent : installer les dépendances avec npm ci.'});}}
  const assets={'/favicon.ico':'dpa-icon-64.png','/espace':'salarie.html','/espace/':'salarie.html','/pool.js':'pool.js','/pool.css':'pool.css','/refonte.css':'refonte.css','/charte.css':'charte.css','/':'index.html','/brand-logo.png':'brand-logo.png','/dpa-logo.png':'dpa-logo.png','/signature.css':'signature.css','/experience.js':'experience.js','/experience-data.js':'experience-data.js','/experience.css':'experience.css','/photos.js':'photos.js','/photos.css':'photos.css','/app.js':'app.js','/csv.js':'csv.js','/antai.js':'antai.js','/antai-ui.js':'antai-ui.js','/equipment-ui.js':'equipment-ui.js','/tco.js':'tco.js','/tco-ui.js':'tco-ui.js','/modules.js':'modules.js','/pro.js':'pro.js','/tax.js':'tax.js','/extraction.js':'extraction.js','/ocr.js':'ocr.js','/dpa.css':'dpa.css','/pro.css':'pro.css','/style.css':'style.css'};
  // Fichiers du dossier public (racine uniquement) : un nouveau fichier de style ou une image est servi sans modifier cette liste.
  const assetName=assets[url.pathname]||(/^\/[a-z0-9-]+\.(js|css|png)$/.test(url.pathname)?url.pathname.slice(1):null);
  if(req.method==='GET'&&assetName){
   const name=assetName;let content;try{content=await readFile(path.join(root,'public',name));}catch(e){if(e.code==='ENOENT')return reply(res,404,{error:'Introuvable.'});throw e;}res.writeHead(200,{'Content-Type':name.endsWith('.png')?'image/png':name.endsWith('.js')?'text/javascript; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});return res.end(content);
  }
  reply(res,404,{error:'Introuvable.'});
 }catch(e){reply(res,e.status||400,{error:e.message});}
};
const server=http.createServer(app);
if(!process.env.VERCEL)server.listen(port,host,()=>console.log(`Atelier Flotte disponible sur ${origin}`));
