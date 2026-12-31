// Espace salarié KAR-PARK : chaque conducteur retrouve son véhicule, ses documents (carte grise, assurance),
// saisit ses relevés kilométriques, dépose ses factures de charge (validées par un gestionnaire)
// et déclare un sinistre dans K-assure via un lien pré-rempli.
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {memoFor,memoFilename,memoPdf} from './attestations.mjs';

export const DRIVER_DOC_CATEGORIES=['Carte grise','Attestation d’assurance','Carte carburant','Autre document'];
export const CLAIM_CATEGORIES={Carburant:'Carburant',Recharge:'Recharge','Péage':'Péage',Parking:'Autre',Lavage:'Autre',Entretien:'Entretien',Autre:'Autre'};
export const DEFAULT_KASSURE_URL='https://k-assure.vercel.app/';
const MAX_FILE=3_200_000; // Vercel limite une requête à 4,5 Mo : base64 compris.
const fail=(message,status=400)=>{const e=Error(message);e.status=status;throw e;};
const text=(v,label,max=300,required=false)=>{if(v===undefined||v===null)v='';if(typeof v!=='string'||v.length>max)fail(label+' invalide.');v=v.trim();if(required&&!v)fail(label+' obligatoire.');return v;};
const isDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v).toISOString().slice(0,10)===v;
const todayParis=()=>new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris'}).format(new Date());
const KASSURE_CODE_MS=2*60_000;
const digest=b=>createHash('sha256').update(b).digest('hex');

// Lien vers K-assure : le véhicule en clair, l'identité jamais (code à usage unique après le #, absent des journaux des serveurs).
export function kassureLink(base,{vehicle,code=''}){
 let url;try{url=new URL(base||DEFAULT_KASSURE_URL);}catch{url=new URL(DEFAULT_KASSURE_URL);}
 url.searchParams.set('source','kar-park');url.searchParams.set('immatriculation',vehicle.plate);
 const label=[vehicle.brand,vehicle.model].filter(Boolean).join(' ');if(label)url.searchParams.set('vehicule',label);
 url.hash=code?'kp='+code:'';return url.toString();
}

export function createEmployeeService({db,getState,setState,validate,audit}){
 const cols=db.prepare('PRAGMA table_info(users)').all();
 if(cols.length&&!cols.some(c=>c.name==='driver_id'))db.exec("ALTER TABLE users ADD COLUMN driver_id TEXT NOT NULL DEFAULT ''");
 db.exec(['CREATE TABLE IF NOT EXISTS employee_claims (id TEXT PRIMARY KEY,payload TEXT NOT NULL)','CREATE TABLE IF NOT EXISTS employee_config (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL)'].join(';'));
 const config=()=>({kassureUrl:DEFAULT_KASSURE_URL,...JSON.parse(db.prepare('SELECT payload FROM employee_config WHERE id=1').get()?.payload||'{}')});
 const claims=()=>db.prepare('SELECT payload FROM employee_claims').all().map(r=>JSON.parse(r.payload)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 const getClaim=id=>{const r=db.prepare('SELECT payload FROM employee_claims WHERE id=?').get(id);if(!r)fail('Note introuvable.',404);return JSON.parse(r.payload);};
 const freshUser=u=>{const r=db.prepare('SELECT id,name,email,role,active,driver_id FROM users WHERE id=?').get(u.id);if(!r||!r.active)fail('Votre accès a changé. Reconnectez-vous.',401);return r;};
 const driverDocs=()=>db.prepare('SELECT id,filename,mime,metadata FROM documents').all().map(d=>({id:d.id,filename:d.filename,mime:d.mime,...JSON.parse(d.metadata)})).filter(d=>d.driverDoc);
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 // Écrit la flotte (révision suivante) et les tables annexes dans une seule transaction.
 function commit(next,user,action,extra=()=>{}){
  const state=getState();const safe={...validate(next),revision:state.revision+1};
  transaction(()=>{db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(safe));extra();audit(user,action,safe.revision);});
  setState(safe);return safe;
 }
 function storeFile(file,user,meta){
  if(!file||typeof file!=='object')fail('Justificatif requis (photo ou PDF).');
  if(typeof file.base64!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(file.base64)||!['application/pdf','image/png','image/jpeg'].includes(file.mime))fail('Justificatif : PDF, PNG ou JPEG requis.');
  const bytes=Buffer.from(file.base64,'base64');if(!bytes.length||bytes.length>MAX_FILE)fail('Justificatif vide ou trop lourd (3 Mo maximum).');
  const ok=file.mime==='application/pdf'?bytes.subarray(0,5).toString()==='%PDF-':file.mime==='image/png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':bytes[0]===255&&bytes[1]===216&&bytes[2]===255;if(!ok)fail('Le fichier ne correspond pas au format annoncé.');
  const sha=digest(bytes);if(db.prepare('SELECT id FROM documents WHERE sha=?').get(sha))fail('Ce fichier a déjà été déposé.',409);
  const filename=text(file.filename,'Nom du fichier',240,true);const id=randomUUID();
  const metadata={createdAt:new Date().toISOString(),createdBy:user.name,size:bytes.length,rawText:'',extraction:null,revision:0,confidence:null,pages:1,...meta};
  return {id,run:()=>db.prepare('INSERT INTO documents VALUES (?,?,?,?,?,?)').run(id,filename,file.mime,sha,bytes,JSON.stringify(metadata))};
 }
 const insuranceFor=(state,v)=>(state.contracts||[]).filter(c=>c.kind==='Assurance'&&(c.vehicleId===v.id||!c.vehicleId)&&c.status!=='Terminé').sort((a,b)=>(b.vehicleId?1:0)-(a.vehicleId?1:0))[0]||null;
 const myVehicles=(state,driverId)=>driverId?state.vehicles.filter(v=>v.driverId===driverId&&v.status!=='Archivé'):[];

 function space(user){
  const state=getState(),driver=state.drivers.find(d=>d.id===user.driver_id)||null,docs=driverDocs().filter(d=>d.shared!==false);
  const vehicles=myVehicles(state,driver?.id).map(v=>{
   const readings=(state.mileage||[]).filter(r=>r.vehicleId===v.id).sort((a,b)=>b.date.localeCompare(a.date));
   const next=(state.maintenance||[]).filter(m=>m.vehicleId===v.id&&m.status!=='Terminé').sort((a,b)=>a.date.localeCompare(b.date))[0]||null;
   const memo=memoFor(v.plate),insurance=insuranceFor(state,v)||(memo?{supplier:'SMA',reference:memo.contract,start:memo.from,end:'',title:'Flotte automobile'}:null); // attestation d'assurance trouvée par l'immatriculation, sans dépôt manuel
   return {id:v.id,plate:v.plate,brand:v.brand||'',model:v.model,site:v.site,energy:v.energy,status:v.status,km:v.km,vin:v.vin||'',firstRegistration:v.firstRegistration||'',year:v.year||'',co2:v.co2??'',fiscalCategory:v.fiscalCategory||'',category:v.category||'',parkNumber:v.parkNumber||'',controlDate:v.controlDate||'',contractEnd:v.contractEnd||'',
    readings:readings.slice(0,6).map(r=>({date:r.date,km:r.km,source:r.source})),
    documents:docs.filter(d=>d.vehicleId===v.id||d.scope==='fleet').map(d=>({id:d.id,category:d.driverDoc,filename:d.filename,mime:d.mime,scope:d.scope||'vehicle',createdAt:d.createdAt})).concat(memo?[{id:'attestation-'+memo.id,category:'Attestation d’assurance',filename:memoFilename(memo),mime:'application/pdf',scope:'vehicle',createdAt:memo.issued}]:[]),
    insurance:insurance?{supplier:insurance.supplier,reference:insurance.reference,start:insurance.start,end:insurance.end,title:insurance.title}:null,
    nextMaintenance:next?{title:next.title,date:next.date,km:next.km??null}:null,
    kassure:'/api/me/kassure?vehicleId='+encodeURIComponent(v.id)};
  });
  return {user:{id:user.id,name:user.name,email:user.email,role:user.role},driver:driver?{id:driver.id,name:driver.name,email:driver.email||'',phone:driver.phone||'',site:driver.site}:null,vehicles,
   claims:claims().filter(c=>c.userId===user.id).slice(0,50),categories:Object.keys(CLAIM_CATEGORIES),today:todayParis()};
 }
 function owns(user,vehicleId){const v=myVehicles(getState(),user.driver_id).find(v=>v.id===vehicleId);if(!v)fail('Ce véhicule ne vous est pas affecté.',403);return v;}

 // Passage vers K-assure : code aléatoire valable 2 minutes et une seule fois, conservé sous forme d'empreinte dans la table sessions.
 // Le préfixe « kassure: » empêche de l'utiliser comme session KAR-PARK.
 function kassureTicket(user,vehicleId){
  const v=owns(user,vehicleId),code=randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
  db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES (?,?,?)').run('kassure:'+digest(code)+':'+v.id,user.id,Date.now()+KASSURE_CODE_MS);
  audit(user,'Espace salarié · ouverture de K-assure pour '+v.plate);
  return kassureLink(config().kassureUrl,{vehicle:v,code});
 }
 /** Appelé par le serveur K-assure : rend l'identité du conducteur et son véhicule, puis détruit le code. */
 function kassureExchange(code){
  const refuse=()=>fail('Lien K-assure expiré ou déjà utilisé.',410);
  if(typeof code!=='string'||!/^[a-f0-9]{64}$/.test(code))refuse();
  const row=db.prepare('SELECT token,user_id,expires FROM sessions WHERE token LIKE ?').get('kassure:'+digest(code)+':%');if(!row)refuse();
  if(!db.prepare('DELETE FROM sessions WHERE token=?').run(row.token).changes||Number(row.expires)<Date.now())refuse();
  const u=freshUser({id:row.user_id}),v=owns(u,row.token.split(':').slice(2).join(':')),driver=getState().drivers.find(d=>d.id===u.driver_id);
  return {email:u.email,name:u.name,site:driver?.site||v.site||'',vehicle:{plate:v.plate,label:[v.brand,v.model].filter(Boolean).join(' '),parkNumber:v.parkNumber||'',site:v.site||''}};
 }

 function admin(){
  const state=getState(),accounts=db.prepare('SELECT id,name,email,role,active,driver_id FROM users ORDER BY name').all();
  return {drivers:state.drivers.map(d=>({id:d.id,name:d.name,email:d.email||'',site:d.site,vehicles:myVehicles(state,d.id).map(v=>({id:v.id,plate:v.plate,model:v.model})),account:(a=>a?{id:a.id,email:a.email,role:a.role,active:!!a.active}:null)(accounts.find(a=>a.driver_id===d.id))})).sort((a,b)=>a.name.localeCompare(b.name,'fr')),
   accounts:accounts.map(a=>({id:a.id,name:a.name,email:a.email,role:a.role,active:!!a.active,driverId:a.driver_id||''})),
   vehicles:state.vehicles.filter(v=>v.status!=='Archivé').map(v=>({id:v.id,plate:v.plate,model:v.model,driverId:v.driverId||''})),
   documents:driverDocs().map(d=>({id:d.id,filename:d.filename,category:d.driverDoc,vehicleId:d.vehicleId||'',scope:d.scope||'vehicle',shared:d.shared!==false,createdAt:d.createdAt,createdBy:d.createdBy})),
   claims:claims(),config:config(),categories:DRIVER_DOC_CATEGORIES,expenseTypes:['Carburant','Recharge','Entretien','Assurance','Location','Péage','Amende','Autre']};
 }

 async function handle({req,url,user,p,reply,hashPassword}){
  user=freshUser(user);const path=url.pathname,isManager=['admin','manager'].includes(user.role);
  // ---- Côté salarié ----
  if(path==='/api/me'&&req.method==='GET')return reply(200,space(user));
  if(path.startsWith('/api/me/')&&!user.driver_id)fail('Votre compte n’est rattaché à aucune fiche conducteur. Contactez le gestionnaire de flotte.',403);
  const fileMatch=path.match(/^\/api\/me\/documents\/([a-z0-9-]+)$/);
  if(fileMatch&&req.method==='GET'&&fileMatch[1].startsWith('attestation-')){
   const key=fileMatch[1].slice('attestation-'.length);if(!myVehicles(getState(),user.driver_id).some(v=>memoFor(v.plate)?.id===key))fail('Document introuvable.',404);
   const out=memoPdf(key);return {file:{mime:'application/pdf',filename:out.filename,bytes:out.bytes}};
  }
  if(fileMatch&&req.method==='GET'){
   const doc=db.prepare('SELECT * FROM documents WHERE id=?').get(fileMatch[1]);if(!doc)fail('Document introuvable.',404);const m=JSON.parse(doc.metadata);
   const mine=myVehicles(getState(),user.driver_id).map(v=>v.id);
   const allowed=(m.driverDoc&&m.shared!==false&&(m.scope==='fleet'||mine.includes(m.vehicleId)))||(m.claimId&&m.claimUserId===user.id);
   if(!allowed)fail('Document introuvable.',404);
   return {file:{mime:doc.mime,filename:doc.filename,bytes:Buffer.from(doc.bytes)}};
  }
  if(path==='/api/me/kassure'&&req.method==='GET')return {redirect:kassureTicket(user,url.searchParams.get('vehicleId'))};
  if(path==='/api/me/mileage'&&req.method==='POST'){
   const v=owns(user,p.vehicleId);if(!isDate(p.date)||p.date>todayParis())fail('Date du relevé invalide (pas de date future).');
   if(!Number.isInteger(p.km)||p.km<0||p.km>2_000_000)fail('Kilométrage invalide : nombre entier attendu.');
   if(Number.isFinite(v.km)&&p.km<v.km&&p.date>=((getState().mileage||[]).filter(r=>r.vehicleId===v.id).map(r=>r.date).sort().at(-1)||''))fail(`Le compteur ne peut pas être inférieur au dernier kilométrage connu (${v.km.toLocaleString('fr-FR')} km).`);
   const next=structuredClone(getState());next.mileage.push({id:randomUUID(),vehicleId:v.id,date:p.date,km:p.km,source:'Conducteur',notes:'Saisi par '+user.name+' (espace salarié)'});
   commit(next,user,'Espace salarié · relevé kilométrique '+v.plate+' : '+p.km+' km');
   return reply(200,space(user));
  }
  if(path==='/api/me/claims'&&req.method==='POST'){
   const v=owns(user,p.vehicleId);if(!isDate(p.date)||p.date>todayParis())fail('Date de la facture invalide.');
   if(!Object.hasOwn(CLAIM_CATEGORIES,p.category))fail('Nature de la charge invalide.');
   if(typeof p.amount!=='number'||!Number.isFinite(p.amount)||p.amount<=0||p.amount>100000)fail('Montant TTC invalide.');
   const liters=p.liters===null||p.liters===undefined||p.liters===''?null:Number(p.liters);if(liters!==null&&(!Number.isFinite(liters)||liters<0||liters>2000))fail('Quantité invalide.');
   const id=randomUUID(),file=storeFile(p.file,user,{kind:'Facture',status:'Note salarié',vehicleId:v.id,claimId:id,claimUserId:user.id});
   const claim={id,userId:user.id,userName:user.name,driverId:user.driver_id,vehicleId:v.id,plate:v.plate,date:p.date,category:p.category,type:CLAIM_CATEGORIES[p.category],amount:Math.round(p.amount*100)/100,liters,
    supplier:text(p.supplier,'Fournisseur',120),label:text(p.label,'Commentaire',300),documentId:file.id,status:'À valider',createdAt:new Date().toISOString()};
   transaction(()=>{file.run();db.prepare('INSERT INTO employee_claims(id,payload) VALUES (?,?)').run(id,JSON.stringify(claim));audit(user,'Espace salarié · facture déposée '+v.plate+' · '+claim.category+' '+claim.amount+' €');});
   return reply(200,space(user));
  }
  if(path.startsWith('/api/me'))fail('Introuvable.',404);

  // ---- Côté gestion ----
  if(!['admin','manager','reader'].includes(user.role))fail('Accès gestionnaire requis.',403);
  if(path==='/api/employees'&&req.method==='GET')return reply(200,admin());
  if(req.method!=='POST')fail('Introuvable.',404);
  if(!isManager)fail('Lecture seule.',403);
  if(path==='/api/employees/accounts'){
   if(user.role!=='admin')fail('Création de compte : accès administrateur requis.',403);
   const d=getState().drivers.find(d=>d.id===p.driverId);if(!d)fail('Conducteur introuvable.');
   if(db.prepare('SELECT id FROM users WHERE driver_id=?').get(d.id))fail('Ce conducteur possède déjà un compte.');
   const email=text(p.email,'Adresse e-mail',200,true).toLowerCase();if(!/^\S+@\S+\.\S+$/.test(email))fail('Adresse e-mail invalide.');
   if(db.prepare('SELECT id FROM users WHERE email=?').get(email))fail('Cette adresse possède déjà un compte : utilisez « Rattacher un compte existant ».');
   db.prepare('INSERT INTO users(id,name,email,password,role,company_id,driver_id) VALUES (?,?,?,?,?,?,?)').run(randomUUID(),d.name,email,hashPassword(p.password),'driver','',d.id);
   audit(user,'Espace salarié · création du compte de '+d.name+' ('+email+')');return reply(200,admin());
  }
  if(path==='/api/employees/link'){
   if(user.role!=='admin')fail('Accès administrateur requis.',403);
   const target=db.prepare('SELECT * FROM users WHERE id=?').get(p.userId);if(!target)fail('Compte introuvable.');
   const driverId=p.driverId||'';if(driverId&&!getState().drivers.some(d=>d.id===driverId))fail('Conducteur introuvable.');
   if(driverId&&db.prepare('SELECT id FROM users WHERE driver_id=? AND id<>?').get(driverId,target.id))fail('Ce conducteur est déjà rattaché à un autre compte.');
   db.prepare('UPDATE users SET driver_id=? WHERE id=?').run(driverId,target.id);audit(user,'Espace salarié · '+(driverId?'rattachement':'détachement')+' du compte '+target.email);return reply(200,admin());
  }
  if(path==='/api/employees/documents'){
   if(!DRIVER_DOC_CATEGORIES.includes(p.category))fail('Type de document invalide.');
   const scope=p.scope==='fleet'?'fleet':'vehicle';let vehicleId='';
   if(scope==='vehicle'){const v=getState().vehicles.find(v=>v.id===p.vehicleId);if(!v)fail('Véhicule introuvable.');vehicleId=v.id;}
   const file=storeFile(p.file,user,{kind:'Autre',status:'Validé',vehicleId,driverDoc:p.category,scope,shared:true,reviewedBy:user.name,reviewedAt:new Date().toISOString()});
   transaction(()=>{file.run();audit(user,'Espace salarié · document conducteur ajouté : '+p.category+(scope==='fleet'?' (toute la flotte)':''));});return reply(200,admin());
  }
  const docShare=path.match(/^\/api\/employees\/documents\/([a-z0-9-]+)\/share$/);
  if(docShare){
   const doc=db.prepare('SELECT metadata FROM documents WHERE id=?').get(docShare[1]);if(!doc)fail('Document introuvable.',404);const m=JSON.parse(doc.metadata);if(!m.driverDoc)fail('Ce document n’est pas un document conducteur.');
   m.shared=p.shared===true;db.prepare('UPDATE documents SET metadata=? WHERE id=?').run(JSON.stringify(m),docShare[1]);audit(user,'Espace salarié · document '+(m.shared?'partagé':'retiré')+' : '+m.driverDoc);return reply(200,admin());
  }
  const decide=path.match(/^\/api\/employees\/claims\/([a-z0-9-]+)$/);
  if(decide){
   const c=getClaim(decide[1]);if(c.status!=='À valider')fail('Cette note a déjà été traitée.',409);
   const now=new Date().toISOString(),docRow=db.prepare('SELECT metadata FROM documents WHERE id=?').get(c.documentId),meta=docRow?JSON.parse(docRow.metadata):null;
   if(p.decision==='refuse'){
    const reason=text(p.reason,'Motif du refus',300,true);Object.assign(c,{status:'Refusée',reason,decidedBy:user.name,decidedAt:now});
    transaction(()=>{db.prepare('UPDATE employee_claims SET payload=? WHERE id=?').run(JSON.stringify(c),c.id);if(meta)db.prepare('UPDATE documents SET metadata=? WHERE id=?').run(JSON.stringify({...meta,status:'Refusé',revision:meta.revision+1}),c.documentId);audit(user,'Espace salarié · note refusée '+c.plate+' ('+c.userName+')');});
    return reply(200,admin());
   }
   if(p.decision!=='validate')fail('Décision invalide.');
   const type=p.type||c.type,amount=p.amount===undefined?c.amount:p.amount;
   if(!['Carburant','Recharge','Entretien','Assurance','Location','Péage','Amende','Autre'].includes(type))fail('Type de dépense invalide.');
   if(typeof amount!=='number'||!Number.isFinite(amount)||amount<=0)fail('Montant invalide.');
   const state=getState();if(!state.vehicles.some(v=>v.id===c.vehicleId))fail('Le véhicule de cette note n’existe plus.');
   const expenseId=randomUUID(),next=structuredClone(state);
   next.expenses.push({id:expenseId,documentId:c.documentId,vehicleId:c.vehicleId,date:c.date,type,amount:Math.round(amount*100)/100,label:[c.category,c.label].filter(Boolean).join(' · ')||c.category,reference:'',supplier:c.supplier||'',notes:'Note salarié de '+c.userName+(c.liters?` · ${c.liters} L/kWh`:''),claimId:c.id});
   Object.assign(c,{status:'Validée',type,amount:Math.round(amount*100)/100,decidedBy:user.name,decidedAt:now,expenseId});
   commit(next,user,'Espace salarié · note validée '+c.plate+' · '+c.amount+' € ('+c.userName+')',()=>{db.prepare('UPDATE employee_claims SET payload=? WHERE id=?').run(JSON.stringify(c),c.id);if(meta)db.prepare('UPDATE documents SET metadata=? WHERE id=?').run(JSON.stringify({...meta,status:'Validé',revision:meta.revision+1,reviewedBy:user.name,reviewedAt:now,targetId:expenseId,targetType:'expenses'}),c.documentId);});
   return reply(200,admin());
  }
  if(path==='/api/employees/config'){
   if(user.role!=='admin')fail('Accès administrateur requis.',403);
   const kassureUrl=text(p.kassureUrl,'Adresse K-assure',500,true);if(!/^https:\/\//i.test(kassureUrl))fail('Adresse K-assure : lien https requis.');try{new URL(kassureUrl);}catch{fail('Adresse K-assure invalide.');}
   const payload=JSON.stringify({...config(),kassureUrl});
   if(db.prepare('SELECT id FROM employee_config WHERE id=1').get())db.prepare('UPDATE employee_config SET payload=? WHERE id=1').run(payload);else db.prepare('INSERT INTO employee_config(id,payload) VALUES (1,?)').run(payload);
   audit(user,'Espace salarié · adresse K-assure modifiée');return reply(200,admin());
  }
  fail('Introuvable.',404);
 }
 return {handle,kassureExchange};
}
