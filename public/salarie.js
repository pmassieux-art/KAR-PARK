// Espace salarié KAR-PARK : mon véhicule, mes documents, mon kilométrage, mes factures de charge, déclaration de sinistre (K-assure).
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const frDate=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'—';
const num=v=>Number.isFinite(v)?v.toLocaleString('fr-FR'):'—';
const eur=v=>Number.isFinite(v)?v.toLocaleString('fr-FR',{style:'currency',currency:'EUR'}):'—';
const daysTo=d=>d?Math.round((new Date(d+'T12:00:00')-new Date(new Date().toISOString().slice(0,10)+'T12:00:00'))/86400000):null;
let data=null,tab='vehicle',vehicleId='',busy=false;

async function api(path,body){
 const r=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});
 let out={};try{out=await r.json();}catch{}
 if(!r.ok){const e=Error(out.error||'Erreur '+r.status);e.status=r.status;throw e;}return out;
}
function toast(msg,ok=true){const t=$('#toast');t.textContent=msg;t.className=ok?'show':'show warn';clearTimeout(toast.t);toast.t=setTimeout(()=>t.className='',4200);}
const vehicle=()=>data?.vehicles.find(v=>v.id===vehicleId)||data?.vehicles[0];

// ---------- Connexion ----------
function renderLogin(message=''){
 $('#tabs').hidden=true;$('#who').innerHTML='';
 $('#app').innerHTML=`<section class="es-card es-login"><span class="es-eyebrow">ESPACE SALARIÉ</span><h1>Bonjour,</h1><p>Connectez-vous pour retrouver votre véhicule, vos documents et vos démarches.</p>
 <form id="login-form"><label>Adresse e-mail<input name="email" type="email" required autocomplete="username" placeholder="prenom.nom@dron.com"></label><label>Mot de passe<input name="password" type="password" required minlength="12" maxlength="200" autocomplete="current-password"></label><p class="es-error" role="alert">${esc(message)}</p><button class="es-btn primary" type="submit">Se connecter</button></form>
 <p class="es-help">Pas encore de compte ? Votre gestionnaire de flotte le crée et vous transmet un mot de passe provisoire.</p></section>`;
}

// ---------- Rendu ----------
const TABS=[['vehicle','Mon véhicule','M4 15l2-6h16l2 6v4h-2a2 2 0 0 1-4 0H8a2 2 0 0 1-4 0H2v-4z'],['docs','Documents','M6 2h9l5 5v15H6z M14 2v6h6'],['km','Kilométrage','M12 21a9 9 0 1 1 9-9 M12 12l5-4'],['claims','Factures','M4 3h16v18l-3-2-3 2-2-2-2 2-3-2-3 2z M8 8h8 M8 12h8'],['claim-sinistre','Sinistre','M12 3 2 21h20z M12 10v5 M12 18v.5']];
const svg=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function render(){
 if(!data)return;
 const sw=data.user.role!=='driver'?`<div class="es-switch" role="group" aria-label="Changer d’espace"><a href="/">${data.user.role==='admin'?'Administrateur':data.user.role==='collaborator'?'Pool':'Gestion'}</a><a class="active" href="/espace" aria-current="page">Conducteur</a></div>`:'';
 $('#who').innerHTML=sw+`<button class="es-avatar" data-act="account" title="Mon compte · ${esc(data.user.name)}" aria-label="Mon compte">${esc(data.user.name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase())}</button><button class="es-link" data-act="logout">Quitter</button>`;
 if(!data.driver){$('#tabs').hidden=true;
  if(data.user.role==='admin'){$('#app').innerHTML=`<section class="es-card"><span class="es-eyebrow">ESPACE CONDUCTEUR</span><h1>Choisissez votre fiche conducteur</h1><p>Pour utiliser l’espace conducteur avec votre compte administrateur, rattachez-le à votre fiche conducteur. Vous verrez alors les véhicules affectés à cette fiche.</p><form id="self-link" class="es-form"><label>Ma fiche conducteur<select name="driverId" required><option value="">Chargement…</option></select></label><p class="es-error" role="alert"></p><button class="es-btn primary" type="submit">Rattacher et ouvrir mon espace</button></form><a class="es-btn" href="/">Revenir à l’espace administrateur</a></section>`;
   api('/api/employees').then(a=>{const free=a.drivers.filter(d=>!d.account);const s=$('#self-link select');if(s)s.innerHTML='<option value="">Choisir…</option>'+free.map(d=>`<option value="${esc(d.id)}" ${d.email&&d.email.toLowerCase()===data.user.email.toLowerCase()?'selected':''}>${esc(d.name)} · ${esc(d.site)}${d.vehicles.length?' · '+d.vehicles.map(v=>esc(v.plate)).join(', '):''}</option>`).join('');}).catch(e=>toast(e.message,false));return;}
  $('#app').innerHTML=`<section class="es-card"><h1>Votre espace n’est pas encore activé</h1><p>Votre compte n’est rattaché à aucune fiche conducteur. Un administrateur doit l’associer à votre fiche dans KAR-PARK (Espace salariés).</p>${data.user.role!=='driver'?'<a class="es-btn" href="/">Revenir à KAR-PARK</a>':''}</section>`;return;}
 $('#tabs').hidden=false;
 $('#tabs').innerHTML=TABS.map(([id,label,d])=>`<button class="${tab===id?'active':''}" data-tab="${id}" ${tab===id?'aria-current="page"':''}>${svg(d)}<span>${label}</span></button>`).join('');
 const v=vehicle();
 if(!v){$('#app').innerHTML=`${hello()}<section class="es-card"><h2>Aucun véhicule affecté</h2><p>Aucun véhicule n’est actuellement affecté à votre nom dans KAR-PARK. Si c’est une erreur, contactez le gestionnaire de flotte.</p></section>${tab==='claims'?claimsList():''}`;return;}
 const picker=data.vehicles.length>1?`<label class="es-picker">Véhicule<select id="vehicle-picker">${data.vehicles.map(x=>`<option value="${esc(x.id)}" ${x.id===v.id?'selected':''}>${esc(x.plate)} · ${esc(x.model)}</option>`).join('')}</select></label>`:'';
 const body={vehicle:vehicleView,docs:docsView,km:kmView,claims:claimsView,'claim-sinistre':sinistreView}[tab](v);
 $('#app').innerHTML=hello()+picker+body;
 if(tab==='claims')toggleLiters();
}
function hello(){return `<div class="es-hello"><span class="es-eyebrow">${esc(data.driver.site||'')}</span><h1>Bonjour ${esc(data.driver.name.split(' ')[0])}</h1></div>`;}
function plate(v){return `<div class="es-plate" aria-label="Immatriculation ${esc(v.plate)}"><span class="eu">F</span><b>${esc(v.plate)}</b></div>`;}
function badgeDays(d,label){const n=daysTo(d);if(n===null)return '';const cls=n<0?'late':n<=30?'soon':'ok';return `<span class="es-badge ${cls}">${label} ${n<0?'dépassé':n===0?'aujourd’hui':'dans '+n+' j'}</span>`;}

function vehicleView(v){
 return `<section class="es-card es-vehicle">${plate(v)}<h2>${esc([v.brand,v.model].filter(Boolean).join(' '))}</h2><p class="es-muted">${esc(v.site||'')}${v.parkNumber?' · Parc '+esc(v.parkNumber):''}</p>
 <div class="es-kpis"><div><small>Kilométrage</small><b>${num(v.km)}${Number.isFinite(v.km)?' km':''}</b><em>${v.readings[0]?'relevé du '+frDate(v.readings[0].date):'aucun relevé'}</em></div><div><small>Énergie</small><b>${esc(v.energy||'—')}</b><em>${esc(v.status||'')}</em></div></div>
 <ul class="es-facts"><li><span>Contrôle technique</span><b>${frDate(v.controlDate)}</b>${badgeDays(v.controlDate,'CT')}</li><li><span>Prochain entretien</span><b>${v.nextMaintenance?esc(v.nextMaintenance.title)+' · '+frDate(v.nextMaintenance.date):'—'}</b></li><li><span>Fin de contrat</span><b>${frDate(v.contractEnd)}</b></li><li><span>Assurance</span><b>${v.insurance?esc(v.insurance.supplier)+(v.insurance.reference?' · n° '+esc(v.insurance.reference):''):'Voir Documents'}</b></li></ul></section>
 <section class="es-actions"><button class="es-action" data-tab="km">${svg(TABS[2][2])}<b>Relever mon kilométrage</b><small>En 10 secondes</small></button><button class="es-action" data-tab="claims">${svg(TABS[3][2])}<b>Déposer une facture</b><small>Carburant, péage, parking…</small></button><button class="es-action" data-tab="docs">${svg(TABS[1][2])}<b>Carte grise & assurance</b><small>À présenter en cas de contrôle</small></button><button class="es-action alert" data-tab="claim-sinistre">${svg(TABS[4][2])}<b>Déclarer un sinistre</b><small>Accident, bris de glace, vol</small></button></section>`;
}
function docLink(d){return `<a class="es-doc" href="/api/me/documents/${esc(d.id)}" target="_blank" rel="noopener">${svg(TABS[1][2])}<span><b>${esc(d.category)}</b><small>${esc(d.filename)}${d.scope==='fleet'?' · toute la flotte':''}</small></span><em>Ouvrir ↗</em></a>`;}
function docsView(v){
 const of=c=>v.documents.filter(d=>d.category===c);const cg=of('Carte grise'),ins=of('Attestation d’assurance'),other=v.documents.filter(d=>!['Carte grise','Attestation d’assurance'].includes(d.category));
 return `<section class="es-card"><h2>Carte grise</h2>${cg.length?cg.map(docLink).join(''):'<p class="es-note">Le scan de la carte grise n’a pas encore été déposé par le gestionnaire. Informations connues :</p>'}
 <dl class="es-dl"><div><dt>Immatriculation (A)</dt><dd>${esc(v.plate)}</dd></div><div><dt>1re immatriculation (B)</dt><dd>${frDate(v.firstRegistration)}</dd></div><div><dt>Marque / modèle (D)</dt><dd>${esc([v.brand,v.model].filter(Boolean).join(' '))}</dd></div><div><dt>N° d’identification (E)</dt><dd>${esc(v.vin||'—')}</dd></div><div><dt>Énergie (P.3)</dt><dd>${esc(v.energy||'—')}</dd></div><div><dt>CO₂ (V.7)</dt><dd>${v.co2!==''?esc(v.co2)+' g/km':'—'}</dd></div></dl>
 <p class="es-help">L’original de la carte grise doit rester dans le véhicule.</p></section>
 <section class="es-card"><h2>Assurance</h2>${ins.length?ins.map(docLink).join(''):'<p class="es-note">Attestation d’assurance non encore déposée : demandez-la au gestionnaire de flotte.</p>'}${v.insurance?`<dl class="es-dl"><div><dt>Assureur</dt><dd>${esc(v.insurance.supplier)}</dd></div><div><dt>N° de contrat</dt><dd>${esc(v.insurance.reference||'—')}</dd></div><div><dt>Validité</dt><dd>${frDate(v.insurance.start)} → ${frDate(v.insurance.end)}</dd></div></dl>`:''}
 <button class="es-btn alert" data-tab="claim-sinistre">Déclarer un sinistre</button></section>
 ${other.length?`<section class="es-card"><h2>Autres documents</h2>${other.map(docLink).join('')}</section>`:''}`;
}
function kmView(v){
 return `<section class="es-card"><h2>Relever mon kilométrage</h2><p class="es-muted">${esc(v.plate)} · dernier kilométrage connu : <b>${num(v.km)}${Number.isFinite(v.km)?' km':''}</b></p>
 <form id="km-form" class="es-form"><label>Compteur (km)<input name="km" type="number" inputmode="numeric" min="${Number.isFinite(v.km)?v.km:0}" step="1" required placeholder="${Number.isFinite(v.km)?esc(v.km):'ex. 45200'}"></label><label>Date du relevé<input name="date" type="date" required max="${data.today}" value="${data.today}"></label><p class="es-error" role="alert"></p><button class="es-btn primary" type="submit">Enregistrer le relevé</button></form></section>
 <section class="es-card"><h2>Derniers relevés</h2>${v.readings.length?`<ul class="es-list">${v.readings.map(r=>`<li><span>${frDate(r.date)}</span><b>${num(r.km)} km</b><small>${esc(r.source)}</small></li>`).join('')}</ul>`:'<p class="es-muted">Aucun relevé enregistré.</p>'}</section>`;
}
const STATUS={'À valider':'soon','Validée':'ok','Refusée':'late'};
function claimsList(){
 return `<section class="es-card"><h2>Mes factures déposées</h2>${data.claims.length?`<ul class="es-list claims">${data.claims.map(c=>`<li><span>${frDate(c.date)} · ${esc(c.plate)}<small>${esc(c.category)}${c.supplier?' · '+esc(c.supplier):''}</small></span><b>${eur(c.amount)}</b><span class="es-badge ${STATUS[c.status]}">${esc(c.status)}</span>${c.status==='Refusée'&&c.reason?`<small class="es-reason">Motif : ${esc(c.reason)}</small>`:''}<a class="es-mini" href="/api/me/documents/${esc(c.documentId)}" target="_blank" rel="noopener">Justificatif ↗</a></li>`).join('')}</ul>`:'<p class="es-muted">Aucune facture déposée.</p>'}</section>`;
}
function claimsView(v){
 return `<section class="es-card"><h2>Déposer une facture de charge</h2><p class="es-muted">Elle sera vérifiée par le gestionnaire de flotte avant d’être imputée au véhicule ${esc(v.plate)}.</p>
 <form id="claim-form" class="es-form"><label>Nature<select name="category" required>${data.categories.map(c=>`<option>${esc(c)}</option>`).join('')}</select></label>
 <div class="es-row"><label>Montant TTC (€)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required placeholder="0,00"></label><label>Date<input name="date" type="date" required max="${data.today}" value="${data.today}"></label></div>
 <div class="es-row"><label>Fournisseur / station<input name="supplier" maxlength="120" placeholder="ex. TotalEnergies"></label><label id="liters-field">Quantité (L ou kWh)<input name="liters" type="number" inputmode="decimal" min="0" step="0.01"></label></div>
 <label>Commentaire<input name="label" maxlength="300" placeholder="facultatif"></label>
 <label class="es-file">Photo ou PDF de la facture<input name="file" type="file" accept="image/*,application/pdf" capture="environment" required><span>📷 Prendre en photo ou choisir un fichier</span></label>
 <p class="es-error" role="alert"></p><button class="es-btn primary" type="submit">Envoyer la facture</button></form></section>${claimsList()}`;
}
function toggleLiters(){const s=$('#claim-form select[name=category]');if(!s)return;const f=$('#liters-field');f.hidden=!['Carburant','Recharge'].includes(s.value);}
function sinistreView(v){
 return `<section class="es-card"><span class="es-eyebrow alert">SINISTRE</span><h2>Déclarer un sinistre</h2><p>Accident, bris de glace, vol, vandalisme : la déclaration se fait dans <b>K-assure</b>, l’outil sinistres du groupe. Vous arrivez directement dans <b>votre espace K-assure</b>, avec ce véhicule déjà renseigné. Première visite ? Vous choisirez simplement un mot de passe.</p>
 <dl class="es-dl"><div><dt>Véhicule</dt><dd>${esc(v.plate)} · ${esc([v.brand,v.model].filter(Boolean).join(' '))}</dd></div><div><dt>Conducteur</dt><dd>${esc(data.driver.name)}</dd></div><div><dt>Agence</dt><dd>${esc(v.site||'—')}</dd></div><div><dt>Assurance</dt><dd>${v.insurance?esc(v.insurance.supplier)+(v.insurance.reference?' · n° '+esc(v.insurance.reference):''):'—'}</dd></div></dl>
 <a class="es-btn alert big" href="${esc(v.kassure)}" target="_blank" rel="noopener">Continuer vers K-assure ↗</a>
 <div class="es-steps"><h3>En cas d’accident</h3><ol><li>Mettez-vous en sécurité, appelez le <b>112</b> en cas de blessé.</li><li>Remplissez un <b>constat amiable</b> avec l’autre conducteur et prenez des photos.</li><li>Déclarez le sinistre dans K-assure sous <b>48 heures</b> (constat, photos, lieu, circonstances).</li></ol></div></section>`;
}
function accountView(){
 $('#tabs').hidden=true;
 $('#app').innerHTML=`<section class="es-card"><h2>Mon compte</h2><p>${esc(data.user.name)}<br><span class="es-muted">${esc(data.user.email)}</span></p>
 <form id="pwd-form" class="es-form"><label>Mot de passe actuel<input name="current" type="password" required autocomplete="current-password"></label><label>Nouveau mot de passe<input name="password" type="password" required minlength="12" maxlength="200" autocomplete="new-password" placeholder="12 caractères minimum"></label><p class="es-error" role="alert"></p><button class="es-btn primary" type="submit">Modifier mon mot de passe</button></form><button class="es-btn" data-act="back">Retour</button></section>`;
}

// ---------- Fichiers : les photos sont réduites avant envoi (limite de 4,5 Mo par requête en ligne) ----------
function toBase64(blob){return new Promise((ok,ko)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=()=>ko(Error('Lecture du fichier impossible.'));r.readAsDataURL(blob);});}
async function prepareFile(file){
 if(!file)throw Error('Ajoutez la photo ou le PDF de la facture.');
 if(file.type==='application/pdf'){if(file.size>3_000_000)throw Error('PDF trop lourd (3 Mo maximum).');return {filename:file.name,mime:'application/pdf',base64:await toBase64(file)};}
 if(!file.type.startsWith('image/'))throw Error('Format accepté : photo ou PDF.');
 const bmp=await createImageBitmap(file).catch(()=>{throw Error('Cette image ne peut pas être lue. Essayez en JPEG.');});
 const scale=Math.min(1,1800/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');c.width=Math.round(bmp.width*scale);c.height=Math.round(bmp.height*scale);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
 let q=0.82,blob;do{blob=await new Promise(r=>c.toBlob(r,'image/jpeg',q));q-=0.12;}while(blob.size>2_500_000&&q>0.3);
 return {filename:(file.name||'facture').replace(/\.[^.]+$/,'')+'.jpg',mime:'image/jpeg',base64:await toBase64(blob)};
}

// ---------- Événements ----------
document.addEventListener('click',async e=>{
 const t=e.target.closest('[data-tab],[data-act]');if(!t)return;
 if(t.dataset.tab){tab=t.dataset.tab;history.replaceState(null,'','#'+tab);render();window.scrollTo({top:0});$('#app').focus({preventScroll:true});return;}
 if(t.dataset.act==='logout'){await api('/api/logout',{}).catch(()=>{});data=null;renderLogin();}
 if(t.dataset.act==='account')accountView();
 if(t.dataset.act==='back')render();
});
document.addEventListener('change',e=>{if(e.target.id==='vehicle-picker'){vehicleId=e.target.value;render();}if(e.target.name==='category')toggleLiters();if(e.target.type==='file'){const s=e.target.parentElement.querySelector('span');if(s&&e.target.files[0])s.textContent='✓ '+e.target.files[0].name;}});
document.addEventListener('submit',async e=>{
 e.preventDefault();if(busy)return;const f=e.target,err=f.querySelector('.es-error'),btn=f.querySelector('button[type=submit]'),fd=new FormData(f);
 if(err)err.textContent='';busy=true;btn.disabled=true;
 try{
  if(f.id==='login-form'){const r=await api('/api/login',{email:fd.get('email'),password:fd.get('password')});await load();if(!data.driver&&['admin','manager','reader','collaborator'].includes(r.user.role))toast('Compte de gestion : votre espace salarié n’est pas activé.',false);}
  if(f.id==='km-form'){data=await api('/api/me/mileage',{vehicleId:vehicle().id,date:fd.get('date'),km:Number(fd.get('km'))});toast('Relevé enregistré. Merci !');render();}
  if(f.id==='claim-form'){btn.textContent='Envoi en cours…';const file=await prepareFile(f.querySelector('input[type=file]').files[0]);
   data=await api('/api/me/claims',{vehicleId:vehicle().id,category:fd.get('category'),amount:Number(String(fd.get('amount')).replace(',','.')),date:fd.get('date'),supplier:fd.get('supplier'),liters:fd.get('liters')?Number(fd.get('liters')):null,label:fd.get('label'),file});
   toast('Facture envoyée au gestionnaire de flotte.');render();}
  if(f.id==='self-link'){await api('/api/employees/link',{userId:data.user.id,driverId:fd.get('driverId')});await load();toast('Espace conducteur activé.');}
  if(f.id==='pwd-form'){await api('/api/password',{current:fd.get('current'),password:fd.get('password')});data=null;renderLogin('Mot de passe modifié : reconnectez-vous.');}
 }catch(x){if(err)err.textContent=x.message;else toast(x.message,false);if(x.status===401&&f.id!=='login-form'&&f.id!=='pwd-form'){data=null;renderLogin('Session expirée : reconnectez-vous.');}}
 finally{busy=false;if(document.body.contains(btn)){btn.disabled=false;if(f.id==='claim-form')btn.textContent='Envoyer la facture';}}
});
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(data&&TABS.some(t=>t[0]===h)&&h!==tab){tab=h;render();}});
async function load(){data=await api('/api/me');if(!data.vehicles.some(v=>v.id===vehicleId))vehicleId=data.vehicles[0]?.id||'';const h=location.hash.slice(1);if(TABS.some(t=>t[0]===h))tab=h;render();}
(async()=>{try{const s=await api('/api/session');if(!s.user)return renderLogin();await load();}catch(e){if(e.status===401)return renderLogin();$('#app').innerHTML=`<section class="es-card"><h2>Connexion au serveur impossible</h2><p>${esc(e.message)}</p></section>`;}})();
