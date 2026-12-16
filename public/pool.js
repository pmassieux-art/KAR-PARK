const VIEWS=[['avd','Trois-quarts avant droit (AVD)'],['arg','Trois-quarts arrière gauche (ARG)'],['interieur','Intérieur'],['compteur','Compteur kilométrique']];
const ROLES=[['collaborator','Collaborateur · Pool'],['manager','Gestionnaire'],['reader','Lecture seule'],['admin','Administrateur']];
export function createPoolWorkspace(ctx){
 const {esc,icon,api,toast}=ctx,$=s=>document.querySelector(s);
 let data=null,config=null,tab='reserve',start='',end='',booking=null,mode='',busy=false,loading=false,generation=0,accountId='',error='',vehicleQuery='',availableOnly=false,vehiclePage=1;
 const manager=()=>['admin','manager'].includes(ctx.getUser()?.role);
 const dt=value=>value?esc(value.slice(0,10).split('-').reverse().join('/')+' à '+value.slice(11,16)):'—';
 const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const stateBadge=status=>'<span class="badge '+(['Demandée','En cours'].includes(status)?'orange':['Refusée','Annulée'].includes(status)?'red':'')+'">'+esc(status)+'</span>';
 const button=(action,label,attrs='',primary=false)=>'<button type="button" class="btn '+(primary?'primary':'')+'" data-pool="'+action+'" '+attrs+'>'+label+'</button>';
 const opts=(list,value,empty='À renseigner')=>'<option value="">'+empty+'</option>'+list.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(l)+'</option>').join('');
 const textField=(name,label,type,value='',attrs='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value??'')+'" '+attrs+'></label>';
 const dialog=document.createElement('dialog');dialog.id='pool-dialog';dialog.setAttribute('aria-labelledby','pool-title');
 dialog.innerHTML='<form id="pool-form"><div class="modal-header"><div><span class="eyebrow">DPA · VÉHICULES DE POOL</span><h2 id="pool-title"></h2></div>'+button('close','×','class="icon-btn" aria-label="Fermer le dossier"')+'</div><div id="pool-fields"></div><p id="pool-form-error" role="alert"></p><div id="pool-form-actions" class="modal-footer"></div></form>';
 document.body.append(dialog);
 function errorAt(e){const target=dialog.open?$('#pool-form-error'):$('#pool-error');if(target)target.textContent=e.message;else toast(e.message);}
 function reset(){generation++;data=null;config=null;booking=null;accountId='';tab='reserve';start='';end='';vehicleQuery='';availableOnly=false;vehiclePage=1;loading=false;error='';dialog.close();$('.pool-alert-link')?.remove();}
 async function loadConfig(){config=await api('/api/pool/config');return config;}
 function companyField(value){const list=(ctx.getState()?.companies?.length?ctx.getState().companies:config?.companies)||[];return '<label>Société de rattachement<select name="companyId">'+opts(list.map(c=>[c.id,c.name]),value,list.length?'À renseigner':'Aucune société créée')+'</select>'+(list.length?'':'<small class="help-note" data-pool-companies-help>Aucune société n’est encore créée. <button type="button" class="btn" data-action="seed-companies">Créer Dron Location, Groupe Poisson et Groupe Alto</button> ou ajoutez-les dans <a href="#companies">Entreprises</a>.</small>')+'</label>';}
 function vehicleFields(v){return '<div class="full pool-field-title"><h3>Réservation de Pool</h3><p>Une société et un gestionnaire sont nécessaires pour ouvrir les réservations.</p></div><label class="check-label full"><input type="checkbox" name="isPool" '+(v.isPool?'checked':'')+'> Véhicule de Pool</label>'+companyField(v.companyId||'')+'<label>Gestionnaire du Pool<select name="poolManagerId">'+opts((config?.managers||[]).map(m=>[m.id,m.name+(m.role==='admin'?' · Administrateur':' · '+(config?.companies.find(c=>c.id===m.companyId)?.name||'Société à renseigner'))]),v.poolManagerId||'')+'</select></label>';}
 function updateAlert(){
  if(!ctx.getUser())return;
  let link=$('.pool-alert-link');if(!link){link=document.createElement('a');link.className='pool-alert-link';link.href='#reservations';link.dataset.pool='notifications';$('.top-right')?.prepend(link);}
  const count=(data?.notifications||[]).filter(n=>!n.readAt).length;
  link.innerHTML=icon('clock')+'<span>Pool'+(count?' · '+count:'')+'</span>';link.setAttribute('aria-label',count+' notification(s) de réservation de Pool');
 }
 function paint(){if(ctx.getView()==='reservations'&&$('#pool-workspace'))$('#pool-workspace').innerHTML=content();updateAlert();}
 async function refresh(repaint=true){
  if(!ctx.getUser())return;if(loading)return;
  const id=ctx.getUser().id,token=generation;loading=true;
  try{
   const result=await api('/api/pool'+(start&&end?'?'+new URLSearchParams({start,end}):''));
   if(token!==generation||ctx.getUser()?.id!==id)return;
   data=result;accountId=id;error='';if(repaint)paint();else updateAlert();
  }catch(e){if(token===generation){error=e.message;if(repaint)paint();}}finally{loading=false;}
 }
 function render(){return '<section id="pool-workspace">'+content()+'</section>';}
 function tabs(){
  const managed=data.reservations.filter(r=>r.canManage&&(r.status==='Demandée'||(r.status==='Terminée'&&!r.managerReadAt))).length;
  const labels=[['reserve','Réserver'],['mine','Mes réservations'],...(manager()?[['manage','À gérer'+(managed?' · '+managed:'')]]:[]),['notifications','Notifications'],...(manager()?[['config','Paramétrage']]:[])];
  return '<nav class="pool-tabs" aria-label="Espace réservation">'+labels.map(([id,label])=>button('tab',label,'data-tab="'+id+'" '+(id===tab?'aria-current="page"':''))).join('')+'</nav>';
 }
 function content(){
  if(!data||data.user.id!==ctx.getUser()?.id)return '<header class="pro-header"><div><span class="eyebrow">VÉHICULES DE POOL</span><h1>Réservation</h1><p>Vos trajets professionnels, du départ au retour.</p></div></header><p id="pool-error" role="alert">'+esc(error)+'</p><p role="status">'+(error?'': 'Chargement de votre espace…')+'</p>'+button('refresh','Actualiser');
  return (data.demo?'<div class="demo-banner">ESPACE DE DÉMONSTRATION · Données fictives.</div>':'')+'<header class="pro-header"><div><span class="eyebrow">DPA · VÉHICULES DE POOL</span><h1>Réservation</h1><p>'+esc(data.user.companyName||'Société de rattachement à renseigner')+' · Demande, validation, départ et retour.</p></div>'+button('refresh','Actualiser')+'</header>'+tabs()+'<p id="pool-error" role="alert">'+esc(error)+'</p>'+(tab==='reserve'?availability():tab==='mine'?bookingList(false):tab==='manage'?bookingList(true):tab==='config'?configuration():notifications());
 }
 function availability(){
  const searched=!!start&&!!end&&data.range?.start===start&&data.range?.end===end;
  const filtered=data.vehicles.filter(v=>normalize(v.plate+' '+v.model+' '+v.site).includes(normalize(vehicleQuery))&&(!availableOnly||v.available));
  const pages=Math.max(1,Math.ceil(filtered.length/12));vehiclePage=Math.max(1,Math.min(vehiclePage,pages));
  const list=filtered.slice((vehiclePage-1)*12,vehiclePage*12);
  if(!data.user.companyId)return '<section class="panel pool-empty"><h2>Rattachez votre compte à une société</h2><p>Les véhicules réservables sont ceux de votre société. '+(ctx.getUser().role==='admin'?'Ouvrez Paramétrage pour compléter votre compte.':'Un administrateur peut compléter ce rattachement dans le paramétrage du Pool.')+'</p></section>';
  return '<section id="pool-availability"><form id="pool-search" class="pool-period panel">'+textField('start','Départ souhaité *','datetime-local',start,'required')+textField('end','Retour prévu *','datetime-local',end,'required')+'<button class="btn primary" type="submit">Voir les disponibilités</button><p class="help-note">Horaires de Paris. Les demandes en attente bloquent aussi le créneau.</p><label class="pool-query">Véhicule ou agence<input type="search" name="vehicleQuery" value="'+esc(vehicleQuery)+'" placeholder="Modèle, immatriculation, agence…"></label><label class="check-label"><input type="checkbox" name="availableOnly" '+(availableOnly?'checked':'')+'> Disponibles uniquement</label></form>'+(!data.vehicles.length?'<section class="panel pool-empty"><h2>Aucun véhicule de Pool pour votre société</h2><p>Le gestionnaire doit cocher « Véhicule de Pool » dans les fiches concernées et définir leur société et leur gestionnaire.</p></section>':'<div class="pool-vehicle-grid">'+list.map(v=>'<article class="panel pool-vehicle">'+icon('car')+'<div><h2>'+esc(v.model)+'</h2><p class="pool-plate">'+esc(v.plate)+'</p><p>'+esc(v.site)+' · '+esc(v.energy)+'</p><p>Gestionnaire : '+esc(v.managerName)+'</p></div><span class="badge '+(v.available?'':'red')+'">'+(v.available?(searched?'Disponible sur ce créneau':'Créneau à choisir'):'Indisponible')+'</span>'+(v.unavailableReason?'<p class="pool-reason">'+esc(v.unavailableReason)+'</p>':'')+button('request',searched?'Demander ce véhicule':'Choisissez les dates ci-dessus','data-id="'+esc(v.id)+'" '+(!v.available||!searched?'disabled':''),true)+'</article>').join('')+'</div>')+(!filtered.length&&data.vehicles.length?'<section class="panel pool-empty"><h3>Aucun véhicule ne correspond</h3><p>Modifiez les dates ou les filtres pour élargir la recherche.</p></section>':'')+'<div class="pool-pagination"><span>'+filtered.length+' véhicule(s) · Page '+vehiclePage+' / '+pages+'</span><div class="actions">'+button('vehicles-previous','Précédent',vehiclePage===1?'disabled':'')+button('vehicles-next','Suivant',vehiclePage===pages?'disabled':'')+'</div></div></section>';
 }
 function bookingList(managed){
  if(managed&&!manager())return '';
  const rows=data.reservations.filter(r=>managed?r.canManage:r.isOwner);
  const sorted=rows.slice().sort((a,b)=>{const priority=r=>r.status==='Demandée'?0:r.status==='Terminée'&&!r.managerReadAt?1:r.status==='En cours'?2:r.status==='Confirmée'?3:4;return priority(a)-priority(b)||b.createdAt.localeCompare(a.createdAt);});
  return '<section id="pool-bookings"><div class="pool-list-heading"><h2>'+(managed?'Demandes et retours à examiner':'Mes demandes et utilisations')+'</h2><p>'+rows.length+' dossier(s)</p></div>'+(sorted.length?sorted.map(r=>'<article class="panel pool-booking"><div><div class="pool-booking-heading"><h3>'+esc(r.vehicle.plate)+' · '+esc(r.vehicle.model)+'</h3>'+stateBadge(r.status)+'</div><p>'+dt(r.start)+' → '+dt(r.end)+'</p><p>'+esc(r.purpose)+'</p><small>'+(managed?'Demandeur : '+esc(r.requester):'Gestionnaire : '+esc(r.managerName))+'</small>'+(r.return?.incident?'<p class="pool-incident">Incident signalé au retour</p>':'')+(r.status==='Terminée'?'<p class="help-note">'+(r.managerReadAt?'Retour examiné':'Retour transmis · en attente de lecture')+'</p>':'')+'</div>'+button('detail',r.isOwner&&r.status==='Confirmée'?'Préparer le départ':r.isOwner&&r.status==='En cours'?'Compléter le retour':r.status==='Demandée'&&r.canManage?'Examiner la demande':'Ouvrir le dossier','data-id="'+r.id+'"',true)+'</article>').join(''):'<section class="panel pool-empty"><h3>Aucune réservation</h3><p>'+(managed?'Les demandes qui vous sont confiées apparaîtront ici.':'Choisissez un véhicule et un créneau dans Réserver.')+'</p></section>')+(managed&&data.legacy.length?'<details class="panel pool-legacy"><summary>Réservations antérieures · '+data.legacy.length+'</summary><p>Historique conservé avant le parcours de validation de Pool. Les anciennes réservations restent modifiables ; pour un véhicule désormais en Pool, vous pouvez les clôturer ou les annuler.</p>'+data.legacy.map(r=>'<p>'+esc(ctx.getState().vehicles.find(v=>v.id===r.vehicleId)?.plate||r.vehicleId)+' · '+dt(r.start)+' → '+dt(r.end)+' · '+esc(r.status)+' <button class="btn" type="button" data-pro="edit" data-type="reservations" data-id="'+esc(r.id)+'">Ouvrir l’ancienne réservation</button></p>').join('')+'</details>':'')+'</section>';
 }
 function notifications(){
  return '<section class="panel pool-notifications"><h2>Notifications de réservation</h2><p class="help-note">Demandes, décisions et retours transmis dans l’application. Aucun e-mail automatique.</p>'+(data.notifications.length?data.notifications.map(n=>'<article class="'+(!n.readAt?'unread':'')+'"><div><h3>'+esc(n.label)+'</h3><small>'+esc(new Date(n.createdAt).toLocaleString('fr-FR',{timeZone:'Europe/Paris'}))+'</small></div>'+button('notification','Ouvrir le dossier','data-id="'+n.id+'" data-booking="'+n.reservationId+'"')+'</article>').join(''):'<p>Aucune notification pour le moment.</p>')+'</section>';
 }
 function configuration(){
  if(!manager())return '';
  return '<section class="panel pool-config"><h2>Mettre le Pool à disposition</h2><ol><li>Créez les sociétés dans <a href="#companies">Entreprises</a>.</li><li>Rattachez les comptes à leur société ci-dessous. Le rôle Collaborateur donne accès à la réservation et au suivi personnel.</li><li>Dans <a href="#vehicles">Véhicules</a>, modifiez chaque fiche concernée : cochez « Véhicule de Pool », choisissez la société et le gestionnaire.</li></ol><p>Un gestionnaire est rattaché à la même société que ses véhicules. Un administrateur peut gérer plusieurs sociétés.</p><div class="actions"><a href="#companies" class="btn">Gérer les sociétés</a><a href="#vehicles" class="btn">Configurer les véhicules</a><a href="#settings" class="btn">Créer un compte</a></div></section>'+(ctx.getUser().role==='admin'?'<section class="panel pool-config"><h2>Rattachement des comptes</h2>'+(config?config.users.map(u=>'<form class="pool-user-form" data-pool-user="'+esc(u.id)+'"><div><strong>'+esc(u.name)+'</strong><small>'+(u.active?'Compte actif':'Compte désactivé')+'</small></div><label>Société<select name="companyId">'+opts(config.companies.map(c=>[c.id,c.name]),u.companyId)+'</select></label><label>Rôle<select name="role">'+ROLES.map(([value,label])=>'<option value="'+value+'" '+(u.role===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label><button type="submit" class="btn">Enregistrer</button><p class="pool-user-error" role="alert"></p></form>').join(''):'<p>Chargement des comptes…</p>')+'</section>':'<p class="notice">Le rattachement des comptes est réservé aux administrateurs.</p>');
 }
 function account(){return '<header class="pro-header"><div><h1>Mon compte</h1><p>Votre espace de réservation personnel.</p></div></header><section class="panel pool-config"><h2>'+esc(ctx.getUser().name)+'</h2><p>'+esc(ctx.getUser().email)+'</p><p>Rôle : Collaborateur · Pool</p><div class="actions"><button class="btn" data-action="password">Modifier mon mot de passe</button><button class="btn" data-action="logout">Se déconnecter</button></div></section>';}
 function open(title,html,actions){
  $('#pool-title').textContent=title;$('#pool-fields').innerHTML=html;$('#pool-form-actions').innerHTML=button('close','Fermer')+(actions||'');$('#pool-form-error').textContent='';
  if(!dialog.open)dialog.showModal();
 }
 function photoGrid(phase,editable){
  return '<div class="pool-photo-grid">'+VIEWS.map(([key,label])=>{
   const photo=booking.photos.find(p=>p.phase===phase&&p.view===key);
   return '<div class="pool-photo-slot"><strong>'+label+'</strong>'+(photo?'<a href="/api/pool/photos/'+photo.id+'" target="_blank" rel="noopener" aria-label="Voir la photo '+label+'"><img src="/api/pool/photos/'+photo.id+'?v='+booking.version+'" alt="'+label+' au '+(phase==='departure'?'départ':'retour')+'"></a><small>Photo enregistrée</small>':'<div class="pool-photo-placeholder">'+icon('car')+'<span>Photo à ajouter</span></div>')+(editable?'<label class="pool-upload-label">'+(photo?'Remplacer la photo':'Ajouter une photo')+'<input type="file" accept="image/jpeg,image/png" data-pool-photo="'+key+'" data-phase="'+phase+'" aria-label="Photo '+label+'"></label>':'')+'</div>';
  }).join('')+'</div>';
 }
 function tripForm(phase){
  const draft=booking[phase+'Draft']||{},actual=phase==='departure'?data.serverNow:data.serverNow;
  const valueKm=draft.km??(phase==='departure'?data.vehicles.find(v=>v.id===booking.vehicleId)?.km:booking.departure.km);
  return '<section class="pool-trip"><h3>'+(phase==='departure'?'État au départ':'État au retour')+'</h3><p class="help-note">Complétez les informations réelles et les quatre vues (JPEG ou PNG, 8 Mo maximum par photo). Vous pouvez enregistrer un brouillon avant la transmission.</p><div class="pool-form-grid">'+textField('at',phase==='departure'?'Date et heure réelles de départ *':'Date et heure réelles de retour *','datetime-local',draft.at||actual,'required')+textField('km',phase==='departure'?'Kilométrage au départ *':'Kilométrage au retour *','number',valueKm,'required min="0" max="10000000" step="1"')+'<label class="full">Commentaires<textarea name="comments" maxlength="5000">'+esc(draft.comments||'')+'</textarea></label>'+(phase==='return'?'<label class="check-label full"><input type="checkbox" name="incident" '+(draft.incident?'checked':'')+'> Signaler un incident au retour</label><label class="full">Description de l’incident<textarea name="incidentDetails" maxlength="5000" '+(draft.incident?'required':'')+'>'+esc(draft.incidentDetails||'')+'</textarea></label><p class="help-note full">Un incident crée une fiche dans Incidents et rend le véhicule indisponible jusqu’à l’intervention du gestionnaire.</p>':'')+'</div><div id="pool-photos">'+photoGrid(phase,true)+'</div><p id="pool-upload-status" role="status"></p></section>';
 }
 function submittedTrip(phase){
  const info=booking[phase];if(!info)return '';
  return '<details class="pool-trip pool-submitted"><summary>'+(phase==='departure'?'Départ transmis':'Retour transmis')+' · '+info.km.toLocaleString('fr-FR')+' km'+(info.incident?' · Incident signalé':'')+'</summary><p>'+dt(info.at)+'</p>'+(phase==='return'?'<p>Distance parcourue : '+booking.distanceKm.toLocaleString('fr-FR')+' km'+(booking.lateReturn?' · Retour après le créneau prévu':'')+'</p>':'')+'<p>'+esc(info.comments||'Aucun commentaire')+'</p>'+(info.incident?'<p class="pool-incident">Incident signalé : '+esc(info.incidentDetails)+'</p>':'')+photoGrid(phase,false)+'</details>';
 }
 function showDetail(){
  const r=booking;mode='detail';
  const step=({Demandée:1,Confirmée:2,'En cours':3,Terminée:4})[r.status]??0;
  const steps='<ol class="pool-steps" aria-label="Étapes de la réservation">'+['Demande','Validation','Départ','Retour'].map((label,i)=>'<li class="'+(i<step?'complete':i===step?'current':'')+'" '+(i===step?'aria-current="step"':'')+'>'+label+'</li>').join('')+'</ol>';
  const nextStep=r.status==='Demandée'?(r.canManage?'À vous de décider : validez ou refusez la demande.':'Votre demande attend la validation du gestionnaire.'):r.status==='Confirmée'?(r.isOwner?'Prochaine étape : complétez le départ et ses quatre photos.':'Le collaborateur peut maintenant préparer son départ.'):r.status==='En cours'?(r.isOwner?'Au retour : renseignez le compteur, les quatre photos et les éventuels incidents.':'Le véhicule est en cours d’utilisation. Le retour vous sera transmis ici.'):r.status==='Terminée'?(r.managerReadAt?'Le gestionnaire a examiné ce retour.':r.canManage?'Retour reçu : ouvrez les états et les photos, puis confirmez votre lecture.':'Votre retour a été transmis au gestionnaire.'):'Cette réservation est close.';
  let html='<div class="pool-dossier"><div class="pool-booking-heading"><h3>'+esc(r.vehicle.model)+' · '+esc(r.vehicle.plate)+'</h3>'+stateBadge(r.status)+'</div><dl class="pool-dossier-facts"><div><dt>Société</dt><dd>'+esc(r.companyName)+'</dd></div><div><dt>Collaborateur</dt><dd>'+esc(r.requester)+'</dd></div><div><dt>Gestionnaire</dt><dd>'+esc(r.managerName)+'</dd></div><div><dt>Motif de la réservation</dt><dd>'+esc(r.purpose)+'</dd></div><div><dt>Départ prévu</dt><dd>'+dt(r.start)+'</dd></div><div><dt>Retour prévu</dt><dd>'+dt(r.end)+'</dd></div></dl>'+steps+'<div class="pool-next-step">'+esc(nextStep)+'</div>';
  let actions='';
  if(r.status==='Demandée'&&r.canManage){mode='decision';html+='<section class="pool-trip"><h3>Décision du gestionnaire</h3><label>Commentaire de décision (obligatoire pour un refus)<textarea name="comment" maxlength="2000"></textarea></label></section>';actions=button('refuse','Refuser')+button('approve','Valider la réservation','',true);}
  if(r.decisionNote)html+='<p class="notice">'+esc(r.decisionNote)+'</p>';
  if(r.cancellationNote)html+='<p class="notice">Annulation : '+esc(r.cancellationNote)+'</p>';
  html+=submittedTrip('departure')+submittedTrip('return');
  if(r.isOwner&&['Confirmée','En cours'].includes(r.status)){
   mode=r.status==='Confirmée'?'departure':'return';html+=tripForm(mode);
   actions=button('save-draft','Enregistrer le brouillon')+'<button type="submit" class="btn primary">'+(mode==='departure'?'Transmettre le départ':'Transmettre le retour')+'</button>';
  }
  if(r.canManage&&r.status==='Terminée'&&!r.managerReadAt){mode='acknowledge';html+='<section class="pool-trip"><label>Commentaire du gestionnaire<textarea name="comment" maxlength="3000"></textarea></label><p class="help-note">La prise de connaissance ne clôture pas automatiquement un incident.</p></section>';actions='<button type="submit" class="btn primary">Marquer le retour comme examiné</button>';}
  if(r.managerReadAt)html+='<div class="notice success">Retour examiné le '+esc(new Date(r.managerReadAt).toLocaleString('fr-FR',{timeZone:'Europe/Paris'}))+'. '+esc(r.managerComment||'')+'</div>';
  if(['Demandée','Confirmée'].includes(r.status))html+='<details class="pool-cancel"><summary>Annuler cette réservation</summary><label>Motif d’annulation<textarea name="cancelComment" maxlength="2000"></textarea></label>'+button('cancel','Confirmer l’annulation')+'</details>';
  html+='<details class="pool-history"><summary>Historique du dossier</summary><ol>'+r.history.map(h=>'<li><strong>'+esc(h.event)+'</strong><br>'+esc(h.by)+' · '+esc(new Date(h.at).toLocaleString('fr-FR',{timeZone:'Europe/Paris'}))+'</li>').join('')+'</ol></details></div>';
  open('Réservation · '+r.vehicle.plate,html,actions);
 }
 async function openDetail(id){booking=await api('/api/pool/reservations/'+id);showDetail();}
 const tripValues=()=>{const f=$('#pool-form');return {at:f.elements.at.value,km:f.elements.km.value===''?null:Number(f.elements.km.value),comments:f.elements.comments.value,...(mode==='return'?{incident:f.elements.incident.checked,incidentDetails:f.elements.incidentDetails.value}:{})};};
 async function mutate(action,payload={}){
  if(busy)return;busy=true;const controls=[...dialog.querySelectorAll('button,input,select,textarea')];controls.forEach(el=>el.disabled=true);
  try{
   booking=await api('/api/pool/reservations/'+booking.id+'/'+action,{version:booking.version,...payload});await ctx.reloadState();await refresh();showDetail();
   toast(action==='draft'?'Brouillon enregistré.':action==='return'?'Retour transmis au gestionnaire.':action==='departure'?'Départ transmis au gestionnaire.':'Dossier mis à jour.');
  }catch(e){errorAt(e);}finally{busy=false;controls.forEach(el=>el.disabled=false);}
 }
 async function act(el){
  const action=el.dataset.pool;
  if(action==='close'){if(!busy)dialog.close();return;}
  if(action==='vehicles-previous'||action==='vehicles-next'){vehiclePage+=action==='vehicles-next'?1:-1;paint();return;}
  if(action==='refresh'){await refresh();return;}
  if(action==='tab'||action==='notifications'){
   tab=action==='notifications'?'notifications':el.dataset.tab;
   if(!['reserve','mine','manage','notifications','config'].includes(tab))tab='reserve';
   if(tab==='config'){await loadConfig();}if(ctx.getView()!=='reservations')location.hash='reservations';else paint();return;
  }
  if(action==='detail')return openDetail(el.dataset.id);
  if(action==='notification'){await api('/api/pool/notifications/'+el.dataset.id+'/read',{});await refresh();return openDetail(el.dataset.booking);}
  if(action==='request'){
   const v=data.vehicles.find(v=>v.id===el.dataset.id);if(!v?.available)return;
   booking={vehicleId:v.id};mode='request';
   open('Demander · '+v.plate,'<div class="pool-dossier"><h3>'+esc(v.model)+'</h3><p>'+esc(v.companyName)+' · '+esc(v.site)+'</p><p>Validation par '+esc(v.managerName)+'</p><div class="pool-form-grid">'+textField('start','Date et heure de départ *','datetime-local',start,'required')+textField('end','Date et heure de retour *','datetime-local',end,'required')+'<label class="full">Motif de la réservation *<textarea name="purpose" required maxlength="2000" placeholder="Déplacement professionnel, rendez-vous…"></textarea></label></div><p class="help-note">Vous pourrez compléter l’état de départ après validation du gestionnaire.</p></div>','<button type="submit" class="btn primary">Envoyer au gestionnaire</button>');return;
  }
  if(action==='approve'||action==='refuse')return mutate('decision',{decision:action==='approve'?'approve':'refuse',comment:$('#pool-form').elements.comment.value});
  if(action==='cancel')return mutate('cancel',{comment:$('#pool-form').elements.cancelComment.value});
  if(action==='save-draft')return mutate('draft',{phase:mode,...tripValues()});
 }
 document.addEventListener('click',e=>{const el=e.target.closest('[data-pool]');if(el){if(el.tagName==='A')e.preventDefault();act(el).catch(errorAt);}});
 document.addEventListener('submit',async e=>{
  if(e.target.id==='pool-search'){
   e.preventDefault();const form=new FormData(e.target);start=form.get('start');end=form.get('end');vehicleQuery=form.get('vehicleQuery')||'';availableOnly=form.get('availableOnly')==='on';vehiclePage=1;await refresh();return;
  }
  if(e.target.matches('[data-pool-user]')){
   e.preventDefault();const f=e.target,b=f.querySelector('button');b.disabled=true;f.querySelector('[role=alert]').textContent='';
   try{await api('/api/pool/users/'+f.dataset.poolUser,Object.fromEntries(new FormData(f)));await loadConfig();await ctx.reloadState();await refresh();toast('Rattachement enregistré.');}catch(err){f.querySelector('[role=alert]').textContent=err.message;}finally{b.disabled=false;}return;
  }
  if(e.target.id!=='pool-form')return;e.preventDefault();if(busy)return;
  if(mode==='request'){
   busy=true;const b=e.submitter;b.disabled=true;$('#pool-form-error').textContent='';
   try{const form=Object.fromEntries(new FormData(e.target));booking=await api('/api/pool/requests',{vehicleId:booking.vehicleId,...form});await refresh();showDetail();toast('Demande transmise au gestionnaire.');}catch(err){errorAt(err);}finally{busy=false;b.disabled=false;}return;
  }
  if(['departure','return'].includes(mode))await mutate(mode,tripValues());
  else if(mode==='acknowledge')await mutate('acknowledge',{comment:e.target.elements.comment.value});
 });
 document.addEventListener('change',async e=>{
  if(e.target.name==='incident'&&e.target.closest('#pool-form')){$('#pool-form').elements.incidentDetails.required=e.target.checked;return;}
  if(!e.target.matches('[data-pool-photo]'))return;
  const input=e.target,file=input.files[0];if(!file||busy)return;
  if(!['image/jpeg','image/png'].includes(file.type)||file.size>8_000_000){errorAt(Error('Choisissez une photo JPEG ou PNG de 8 Mo maximum.'));input.value='';return;}
  busy=true;const controls=[...dialog.querySelectorAll('button,input,select,textarea')];controls.forEach(el=>el.disabled=true);$('#pool-upload-status').textContent='Enregistrement de la photo…';$('#pool-form-error').textContent='';
  try{
   const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   booking=await api('/api/pool/reservations/'+booking.id+'/photo',{version:booking.version,phase:input.dataset.phase,view:input.dataset.poolPhoto,filename:file.name,mime:file.type,base64:btoa(binary)});
   $('#pool-photos').innerHTML=photoGrid(input.dataset.phase,true);$('#pool-upload-status').textContent='Photo enregistrée.';
  }catch(err){errorAt(err);$('#pool-upload-status').textContent='Photo non enregistrée. Réessayez après correction.';}finally{busy=false;controls.forEach(el=>el.disabled=false);}
 });
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 return {render,account,vehicleFields,companyField,loadConfig,refresh,reset,isBusy:()=>busy||dialog.open,afterRender(view){
  if(!ctx.getUser())return;if(accountId&&accountId!==ctx.getUser().id){reset();}
  if(view==='reservations'||!data)refresh(true);else updateAlert();
 }};
}
