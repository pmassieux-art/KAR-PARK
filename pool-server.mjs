import {randomUUID,createHash} from 'node:crypto';
import {isDate} from './public/modules.js';

export const PHOTO_VIEWS=['avd','arg','interieur','compteur'];
const ACTIVE=['Demandée','Confirmée','En cours'];
const fail=(message,status=400)=>{const e=Error(message);e.status=status;throw e;};
const clean=(value,label,max=3000)=>{if(typeof value!=='string'||value.length>max)fail(label+' invalide.');return value.trim();};
const required=(value,label,max)=>{const s=clean(value,label,max);if(!s)fail(label+' obligatoire.');return s;};
const dateTime=(value,label)=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)||!isDate(value.slice(0,10))||+value.slice(11,13)>23||+value.slice(14,16)>59)fail(label+' invalide.');return value;};
const interval=(start,end)=>{dateTime(start,'Date de départ');dateTime(end,'Date de retour');if(end<=start)fail('Le retour doit être postérieur au départ.');};
const overlap=(a,b,c,d)=>a<d&&b>c;
const km=(value,label)=>{if(!Number.isSafeInteger(value)||value<0||value>10_000_000)fail(label+' invalide.');return value;};
const nowParis=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
const canManage=(user,r)=>user.role==='admin'||(user.role==='manager'&&r.managerId===user.id);
const canSee=(user,r)=>r.requesterId===user.id||canManage(user,r);
const vehicleInfo=v=>({id:v.id,plate:v.plate,model:v.model,site:v.site,energy:v.energy,km:v.km,status:v.status,isPool:!!v.isPool,companyId:v.companyId||'',poolManagerId:v.poolManagerId||''});

export function createPoolService({db,getState,setState,validate,audit}){
 if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='company_id'))db.exec("ALTER TABLE users ADD COLUMN company_id TEXT NOT NULL DEFAULT ''");
 db.exec([
  'CREATE TABLE IF NOT EXISTS pool_reservations (id TEXT PRIMARY KEY,payload TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS pool_photos (id TEXT PRIMARY KEY,reservation_id TEXT NOT NULL REFERENCES pool_reservations(id),phase TEXT NOT NULL,view TEXT NOT NULL,filename TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,sha TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(reservation_id,phase,view))',
  'CREATE TABLE IF NOT EXISTS pool_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),reservation_id TEXT NOT NULL REFERENCES pool_reservations(id),label TEXT NOT NULL,created_at TEXT NOT NULL,read_at TEXT)',
  'CREATE INDEX IF NOT EXISTS pool_notifications_user ON pool_notifications(user_id,created_at)',
  'CREATE INDEX IF NOT EXISTS pool_photos_reservation ON pool_photos(reservation_id)'
 ].join(';'));
 const all=()=>db.prepare('SELECT payload FROM pool_reservations ORDER BY rowid DESC').all().map(r=>JSON.parse(r.payload));
 const get=id=>{const row=db.prepare('SELECT payload FROM pool_reservations WHERE id=?').get(id);if(!row)fail('Réservation introuvable.',404);return JSON.parse(row.payload);};
 const users=()=>db.prepare('SELECT id,name,role,active,company_id FROM users ORDER BY name').all();
 const freshUser=user=>{const u=db.prepare('SELECT id,name,role,active,company_id FROM users WHERE id=?').get(user.id);if(!u?.active)fail('Votre accès a changé. Reconnectez-vous.',401);return u;};
 const company=id=>getState().companies.find(c=>c.id===id);
 const getVehicle=id=>{const v=getState().vehicles.find(v=>v.id===id);if(!v)fail('Véhicule introuvable.');return v;};
 function managerFor(v){
  const m=users().find(u=>u.id===v.poolManagerId&&u.active&&['admin','manager'].includes(u.role));
  if(!m||(m.role!=='admin'&&m.company_id!==v.companyId))fail('Le gestionnaire de ce véhicule doit être configuré pour sa société.');
  return m;
 }
 function readyVehicle(v){
  if(!v.isPool||!company(v.companyId))fail('Ce véhicule n’est pas ouvert à la réservation de Pool.');
  if(!['Disponible','Stationné','En service'].includes(v.status))fail('Ce véhicule est actuellement indisponible.');
  managerFor(v);
 }
 function conflict(vehicleId,start,end,except='',bookings=all()){
  const pending=bookings.find(r=>r.id!==except&&r.vehicleId===vehicleId&&ACTIVE.includes(r.status)&&(
   overlap(start,end,r.departure?.at&&r.departure.at<r.start?r.departure.at:r.start,r.end)||
   (r.status==='En cours'&&r.end<nowParis()&&end>nowParis())
  ));
  if(pending)return {start:pending.start,end:pending.end,status:pending.status};
  const legacy=getState().reservations.find(r=>r.vehicleId===vehicleId&&ACTIVE.includes(r.status)&&overlap(start,end,r.start,r.end));
  return legacy?{start:legacy.start,end:legacy.end,status:legacy.status}:null;
 }
 function assertFree(vehicleId,start,end,except=''){
  if(conflict(vehicleId,start,end,except))fail('Ce véhicule est déjà réservé sur tout ou partie de ce créneau, ou son retour est en retard. Choisissez un autre véhicule ou un autre horaire.',409);
 }
 function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 function notify(userId,r,label){db.prepare('INSERT INTO pool_notifications VALUES (?,?,?,?,?,NULL)').run(randomUUID(),userId,r.id,label,new Date().toISOString());}
 function store(r,user,event,recipient,label){
  r.version++;r.updatedAt=new Date().toISOString();r.history.push({at:r.updatedAt,by:user.name,event});
  db.prepare('UPDATE pool_reservations SET payload=? WHERE id=?').run(JSON.stringify(r),r.id);
  audit(user,'Pool · '+event+' · '+r.vehicle.plate);
  if(recipient)notify(recipient,r,label);
 }
 const photoList=id=>db.prepare('SELECT id,phase,view,filename,mime,sha,created_at FROM pool_photos WHERE reservation_id=? ORDER BY phase,view').all(id);
 function detail(r,user){if(!canSee(user,r))fail('Accès à cette réservation refusé.',403);return {...r,photos:photoList(r.id),canManage:canManage(user,r),isOwner:r.requesterId===user.id};}
 function completePhotos(r,phase){
  const list=photoList(r.id).filter(p=>p.phase===phase);
  if(!PHOTO_VIEWS.every(view=>list.some(p=>p.view===view)))fail('Ajoutez les quatre photos : trois-quarts AVD, trois-quarts ARG, intérieur et compteur.');
 }
 function draft(p,phase){
  const d={at:p.at||'',km:p.km===null||p.km===undefined?null:p.km,comments:clean(p.comments??'','Commentaires',5000)};
  if(d.at)dateTime(d.at,'Date et heure réelles');
  if(d.km!==null)km(d.km,'Kilométrage');
  if(phase==='return'){
   if(typeof p.incident!=='boolean')fail('Précisez si un incident est à signaler.');
   d.incident=p.incident;d.incidentDetails=clean(p.incidentDetails??'','Description de l’incident',5000);
  }
  return d;
 }
 function validateConfig(next,previous){
  const active=all().filter(r=>ACTIVE.includes(r.status));
  for(const v of next.vehicles){
   if(v.isPool!==undefined&&typeof v.isPool!=='boolean')fail('L’option Véhicule de Pool est invalide.');
   if(v.companyId&&!next.companies.some(c=>c.id===v.companyId))fail('Société du véhicule introuvable.');
   if(v.isPool){if(!v.companyId)fail('Choisissez la société du véhicule de Pool.');managerFor(v);}
  }
  for(const r of active){
   const before=previous.vehicles.find(v=>v.id===r.vehicleId),after=next.vehicles.find(v=>v.id===r.vehicleId);
   if(!after||!after.isPool||after.companyId!==before?.companyId||after.poolManagerId!==before?.poolManagerId)fail('Une réservation de Pool est active : terminez ou annulez-la avant de retirer le véhicule du Pool ou de modifier son rattachement.');
  }
  for(const u of users())if(u.company_id&&!next.companies.some(c=>c.id===u.company_id))fail('Cette société est encore rattachée à un compte utilisateur.');
  for(const r of next.reservations){
   const before=previous.reservations.find(x=>x.id===r.id);
   if(next.vehicles.find(v=>v.id===r.vehicleId)?.isPool&&JSON.stringify(r)!==JSON.stringify(before)){
    const legacyClosure=before&&['Terminée','Annulée','Refusée'].includes(r.status)&&['vehicleId','requester','start','end','driverId','purpose'].every(k=>(r[k]??'')===(before[k]??''));
    if(!legacyClosure)fail('Utilisez l’onglet Réservation pour les nouvelles demandes. Une réservation antérieure peut seulement être clôturée ou annulée sur cet écran.');
   }
  }
 }
 function stateFor(user){
  const state=getState();
  if(user.role!=='collaborator')return {...state,poolPlanning:all().filter(r=>canSee(user,r)).map(r=>({id:r.id,vehicleId:r.vehicleId,requester:r.requester,start:r.start,end:r.end,status:r.status}))};
  const projected={revision:state.revision,schemaVersion:state.schemaVersion,demo:state.demo};
  for(const [k,v] of Object.entries(state))if(Array.isArray(v))projected[k]=[];
  projected.vehicles=state.vehicles.filter(v=>v.isPool&&v.companyId===user.company_id).map(vehicleInfo);
  projected.companies=state.companies.filter(c=>c.id===user.company_id).map(c=>({id:c.id,name:c.name}));
  return projected;
 }
 function assertAccountChange(id,nextRole,nextCompany,active=true){
  for(const r of all().filter(r=>ACTIVE.includes(r.status))){
   if(r.requesterId===id&&(!active||nextCompany!==r.companyId))fail('Ce collaborateur a une réservation active ; terminez ou annulez-la avant de modifier son accès ou sa société.');
   if(r.managerId===id&&(!active||!['admin','manager'].includes(nextRole)||(nextRole==='manager'&&nextCompany!==r.companyId)))fail('Ce gestionnaire suit une réservation active ; terminez-la ou annulez-la avant de modifier son accès.');
  }
  for(const v of getState().vehicles.filter(v=>v.isPool&&v.poolManagerId===id))if(!active||!['admin','manager'].includes(nextRole)||(nextRole==='manager'&&nextCompany!==v.companyId))fail('Réaffectez les véhicules de Pool de ce gestionnaire avant de modifier son accès.');
 }
 function accountCompany(id){if(id!==''&&!company(id))fail('Choisissez une société existante.');return id;}
 function overview(user,query){
  let start=query.get('start')||'',end=query.get('end')||'';
  if(start||end)interval(start,end);
  const bookings=all(),visible=bookings.filter(r=>canSee(user,r));
  const vehicles=getState().vehicles.filter(v=>v.isPool&&v.companyId===user.company_id).map(v=>{
   let reason='';try{readyVehicle(v);}catch(e){reason=e.message;}
   const busy=start&&end?conflict(v.id,start,end,'',bookings):null;
   return {...vehicleInfo(v),companyName:company(v.companyId)?.name||'',managerName:users().find(u=>u.id===v.poolManagerId)?.name||'À renseigner',available:!reason&&!busy,unavailableReason:reason||(busy?'Créneau déjà réservé ou retour en retard.':''),conflict:busy};
  });
  return {range:{start,end},user:{id:user.id,name:user.name,role:user.role,companyId:user.company_id,companyName:company(user.company_id)?.name||''},demo:getState().demo,
   vehicles,reservations:visible.map(r=>({...r,photos:undefined,departureDraft:undefined,returnDraft:undefined,canManage:canManage(user,r),isOwner:r.requesterId===user.id})),
   notifications:db.prepare('SELECT id,reservation_id AS reservationId,label,created_at AS createdAt,read_at AS readAt FROM pool_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(user.id),
   legacy:['admin','manager'].includes(user.role)?getState().reservations:[],serverNow:nowParis()};
 }
 async function handle({req,res,url,user,p,reply}){
  user=freshUser(user);
  if(req.method==='GET'&&url.pathname==='/api/pool')return reply(res,200,overview(user,url.searchParams));
  if(url.pathname==='/api/pool/config'){
   if(!['admin','manager'].includes(user.role))fail('Accès gestionnaire requis.',403);
   if(req.method==='GET')return reply(res,200,{companies:getState().companies.map(c=>({id:c.id,name:c.name})),managers:users().filter(u=>u.active&&['admin','manager'].includes(u.role)).map(u=>({id:u.id,name:u.name,role:u.role,companyId:u.company_id})),users:user.role==='admin'?users().map(u=>({...u,companyId:u.company_id})):[]});
  }
  const accountMatch=url.pathname.match(/^\/api\/pool\/users\/([a-z0-9-]+)$/);
  if(req.method==='POST'&&accountMatch){
   if(user.role!=='admin')fail('Accès administrateur requis.',403);
   const target=users().find(u=>u.id===accountMatch[1]);if(!target)fail('Compte introuvable.',404);
   if(!['admin','manager','reader','collaborator'].includes(p.role))fail('Rôle invalide.');
   if(target.id===user.id&&p.role!=='admin')fail('Vous ne pouvez pas retirer votre propre rôle administrateur.');
   const c=accountCompany(clean(p.companyId??'','Société',100));
   assertAccountChange(target.id,p.role,c,!!target.active);
   transaction(()=>{db.prepare('UPDATE users SET company_id=?,role=? WHERE id=?').run(c,p.role,target.id);audit(user,'Pool · rattachement du compte '+target.name);});
   return reply(res,200,{ok:true});
  }
  if(req.method==='POST'&&url.pathname==='/api/pool/requests'){
   const v=getVehicle(p.vehicleId);readyVehicle(v);
   if(!user.company_id||v.companyId!==user.company_id)fail('Vous pouvez réserver uniquement les véhicules de votre société de rattachement.',403);
   interval(p.start,p.end);if(p.end<=nowParis())fail('Choisissez un créneau à venir.');
   assertFree(v.id,p.start,p.end);
   const purpose=required(p.purpose,'Motif de la réservation',2000),manager=managerFor(v);
   const r={id:randomUUID(),version:0,vehicleId:v.id,vehicle:vehicleInfo(v),companyId:v.companyId,companyName:company(v.companyId).name,managerId:manager.id,managerName:manager.name,requesterId:user.id,requester:user.name,start:p.start,end:p.end,purpose,status:'Demandée',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),history:[]};
   transaction(()=>{db.prepare('INSERT INTO pool_reservations VALUES (?,?)').run(r.id,JSON.stringify(r));store(r,user,'Demande de réservation',manager.id,'Nouvelle demande · '+v.plate+' · '+user.name);});
   return reply(res,200,detail(r,user));
  }
  const notificationMatch=url.pathname.match(/^\/api\/pool\/notifications\/([a-z0-9-]+)\/read$/);
  if(req.method==='POST'&&notificationMatch){
   const result=db.prepare('UPDATE pool_notifications SET read_at=? WHERE id=? AND user_id=?').run(new Date().toISOString(),notificationMatch[1],user.id);
   if(!result.changes)fail('Notification introuvable.',404);return reply(res,200,{ok:true});
  }
  const photoMatch=url.pathname.match(/^\/api\/pool\/photos\/([a-z0-9-]+)$/);
  if(req.method==='GET'&&photoMatch){
   const photo=db.prepare('SELECT * FROM pool_photos WHERE id=?').get(photoMatch[1]);if(!photo)fail('Photo introuvable.',404);
   const r=get(photo.reservation_id);if(!canSee(user,r))fail('Accès à cette photo refusé.',403);
   res.writeHead(200,{'Content-Type':photo.mime,'Content-Length':photo.bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});
   return res.end(Buffer.from(photo.bytes));
  }
  const match=url.pathname.match(/^\/api\/pool\/reservations\/([a-z0-9-]+)(?:\/(decision|cancel|draft|photo|departure|return|acknowledge))?$/);
  if(!match)fail('Action Pool introuvable.',404);
  const r=get(match[1]);if(!canSee(user,r))fail('Accès à cette réservation refusé.',403);
  if(req.method==='GET'&&!match[2])return reply(res,200,detail(r,user));
  if(req.method!=='POST')fail('Action non autorisée.',405);
  if(p.version!==r.version)fail('Cette réservation a changé. Fermez puis rouvrez son dossier avant de réessayer.',409);
  const action=match[2],owner=r.requesterId===user.id;
  if(action==='decision'){
   if(!canManage(user,r))fail('Seul le gestionnaire concerné peut valider cette demande.',403);
   if(r.status!=='Demandée')fail('Cette demande a déjà été traitée.',409);
   if(!['approve','refuse'].includes(p.decision))fail('Décision invalide.');
   r.decisionNote=clean(p.comment??'','Commentaire',2000);
   if(p.decision==='approve'){
    readyVehicle(getVehicle(r.vehicleId));assertFree(r.vehicleId,r.start,r.end,r.id);
    if(r.end<=nowParis())fail('Le créneau est passé : refusez la demande et invitez le collaborateur à la renouveler.');
    r.status='Confirmée';
   }else {if(!r.decisionNote)fail('Précisez le motif du refus.');r.status='Refusée';}
   transaction(()=>store(r,user,r.status==='Confirmée'?'Demande validée':'Demande refusée',r.requesterId,'Réservation '+r.status.toLowerCase()+' · '+r.vehicle.plate));
  }else if(action==='cancel'){
   if(!['Demandée','Confirmée'].includes(r.status))fail('Cette réservation ne peut plus être annulée.');
   r.cancellationNote=required(p.comment,'Motif d’annulation',2000);r.status='Annulée';
   transaction(()=>store(r,user,'Réservation annulée',owner?r.managerId:r.requesterId,'Réservation annulée · '+r.vehicle.plate));
  }else if(['draft','photo','departure','return'].includes(action)){
   if(!owner)fail('Seul le collaborateur demandeur peut compléter le départ et le retour.',403);
   const phase=action==='departure'?'departure':action==='return'?'return':p.phase;
   if(!['departure','return'].includes(phase)||r.status!==(phase==='departure'?'Confirmée':'En cours'))fail('Ce formulaire n’est pas disponible à cette étape.',409);
   if(action==='photo'){
    if(!PHOTO_VIEWS.includes(p.view)||!['image/jpeg','image/png'].includes(p.mime)||typeof p.base64!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(p.base64))fail('Photo JPEG ou PNG requise.');
    const bytes=Buffer.from(p.base64,'base64');
    if(!bytes.length||bytes.length>8_000_000)fail('Photo vide ou supérieure à 8 Mo.');
    const valid=p.mime==='image/png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if(!valid)fail('Le contenu ne correspond pas au format de la photo.');
    const filename=required(p.filename,'Nom du fichier',240),sha=createHash('sha256').update(bytes).digest('hex');
    const duplicate=db.prepare('SELECT id FROM pool_photos WHERE reservation_id=? AND sha=? AND NOT (phase=? AND view=?)').get(r.id,sha,phase,p.view);
    if(duplicate)fail('Cette photo est déjà utilisée pour une autre vue. Ajoutez une prise de vue distincte.');
    transaction(()=>{
     db.prepare('INSERT INTO pool_photos VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(reservation_id,phase,view) DO UPDATE SET filename=excluded.filename,mime=excluded.mime,bytes=excluded.bytes,sha=excluded.sha,created_at=excluded.created_at').run(randomUUID(),r.id,phase,p.view,filename,p.mime,bytes,sha,new Date().toISOString());
     store(r,user,'Photo '+(phase==='departure'?'départ':'retour')+' · '+p.view);
    });
   }else{
    const d=draft(p,phase);
    if(action==='draft'){
     r[phase+'Draft']=d;transaction(()=>store(r,user,'Brouillon '+(phase==='departure'?'départ':'retour')+' enregistré'));
    }else{
     dateTime(d.at,'Date et heure réelles');km(d.km,'Kilométrage');completePhotos(r,phase);
     if(d.at>nowParis())fail('L’heure réelle ne peut pas être dans le futur.');
     const next=structuredClone(getState()),v=next.vehicles.find(v=>v.id===r.vehicleId);
     if(phase==='departure'){
      readyVehicle(v);if(d.at>=r.end)fail('Le créneau est terminé. Demandez une nouvelle réservation.');
      if(d.at<r.start)fail('Le départ est prévu à partir du '+r.start.replace('T',' à ')+'.');
      if(all().some(x=>x.id!==r.id&&x.vehicleId===r.vehicleId&&x.status==='En cours'))fail('Le précédent utilisateur n’a pas encore transmis son retour.',409);
      assertFree(r.vehicleId,d.at,r.end,r.id);
      if(v.km!==null&&d.km<v.km)fail('Le kilométrage de départ ne peut pas être inférieur au compteur enregistré.');
      r.departure=d;r.status='En cours';delete r.departureDraft;
     }else{
      if(d.at<r.departure.at)fail('Le retour ne peut pas précéder le départ.');
      if(d.km<r.departure.km||(v.km!==null&&d.km<v.km))fail('Le kilométrage de retour ne peut pas être inférieur au départ ou au compteur enregistré.');
      if(d.incident&&!d.incidentDetails)fail('Décrivez l’incident signalé.');
      if(d.at>r.end)r.lateReturn=true;
      r.return=d;r.distanceKm=d.km-r.departure.km;r.status='Terminée';r.managerReadAt=null;delete r.returnDraft;
      if(d.incident){r.incidentId=randomUUID();next.incidents.push({id:r.incidentId,vehicleId:v.id,date:d.at.slice(0,10),type:'Autre',status:'Ouvert',title:'Incident au retour · '+v.plate,notes:d.incidentDetails,poolReservationId:r.id});v.status='Indisponible';}
     }
     next.mileage.push({id:randomUUID(),vehicleId:v.id,date:d.at.slice(0,10),km:d.km,source:'Conducteur',notes:'Pool · '+r.id+' · '+(phase==='departure'?'départ':'retour'),poolReservationId:r.id});
     v.km=d.km;
     const safe={...validate(next),revision:getState().revision+1};
     transaction(()=>{
      db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(safe));
      store(r,user,phase==='departure'?'Départ transmis':'Retour transmis',r.managerId,(phase==='departure'?'Départ enregistré':'Retour à examiner')+' · '+v.plate+(d.incident?' · INCIDENT SIGNALÉ':''));
     });setState(safe);
    }
   }
  }else if(action==='acknowledge'){
   if(!canManage(user,r))fail('Accès gestionnaire requis.',403);
   if(r.status!=='Terminée'||r.managerReadAt)fail('Ce retour est déjà traité ou n’a pas encore été transmis.');
   r.managerReadAt=new Date().toISOString();r.managerComment=clean(p.comment??'','Commentaire du gestionnaire',3000);
   transaction(()=>store(r,user,'Retour examiné',r.requesterId,'Retour examiné par le gestionnaire · '+r.vehicle.plate));
  }else fail('Action inconnue.',404);
  return reply(res,200,detail(r,user));
 }
 return {handle,stateFor,validateConfig,assertAccountChange,accountCompany};
}
