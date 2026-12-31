// Gestion de l'espace salarié dans KAR-PARK : comptes conducteurs, documents partagés (carte grise, assurance),
// validation des factures de charge déposées par les salariés et adresse K-assure.
export function createEmployeeAdmin(ctx){
 const {esc,icon,api,toast}=ctx,$=s=>document.querySelector(s),user=()=>ctx.getUser();
 let data=null,loading=false,filter='À valider',q='',openForm='';
 const isManager=()=>['admin','manager'].includes(user()?.role),isAdmin=()=>user()?.role==='admin';
 const fr=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'—';
 const eur=v=>Number.isFinite(v)?v.toLocaleString('fr-FR',{style:'currency',currency:'EUR'}):'—';
 const plate=id=>data.vehicles.find(v=>v.id===id)?.plate||'—';
 const tempPassword=()=>{const a='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';const b=crypto.getRandomValues(new Uint32Array(14));return Array.from(b,x=>a[x%a.length]).join('');};
 function shell(){return `<section class="page-head"><div><span class="eyebrow">KAR-PARK · CONDUCTEURS</span><h1>Espace salariés</h1><p class="subtitle">Chaque conducteur retrouve son véhicule, sa carte grise et son assurance, relève son kilométrage, dépose ses factures de charge et déclare un sinistre via K-assure.</p></div><div class="actions"><a class="btn" href="/espace" target="_blank" rel="noopener">Ouvrir l’espace salarié ↗</a></div></section><div id="ea-root">${data?body():'<div class="panel"><p>Chargement…</p></div>'}</div>`;}
 function body(){
  const pending=data.claims.filter(c=>c.status==='À valider'),withAccount=data.drivers.filter(d=>d.account).length;
  return `<div class="kpi-grid ea-kpis"><div class="panel"><small>Factures à valider</small><strong>${pending.length}</strong><span>${eur(pending.reduce((s,c)=>s+c.amount,0))}</span></div><div class="panel"><small>Conducteurs avec accès</small><strong>${withAccount} / ${data.drivers.length}</strong><span>comptes « Salarié conducteur »</span></div><div class="panel"><small>Documents partagés</small><strong>${data.documents.filter(d=>d.shared).length}</strong><span>cartes grises, attestations…</span></div></div>
  ${claimsPanel()}${accountsPanel()}${docsPanel()}${configPanel()}`;
 }
 function claimsPanel(){
  const list=data.claims.filter(c=>!filter||c.status===filter);
  return `<section class="panel"><div class="actions" style="justify-content:space-between;flex-wrap:wrap"><h2>Factures de charge des salariés</h2><div class="actions">${['À valider','Validée','Refusée',''].map(s=>`<button class="btn ${filter===s?'primary':''}" data-ea="filter" data-v="${s}">${s||'Toutes'}</button>`).join('')}</div></div>
  <p class="help-note">Une facture validée crée la dépense sur le véhicule, avec le justificatif joint. Vous pouvez corriger la nature ou le montant avant validation.</p>
  ${list.length?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Salarié</th><th>Véhicule</th><th>Nature</th><th>Montant TTC</th><th>Justificatif</th><th>Décision</th></tr></thead><tbody>${list.map(c=>`<tr><td>${fr(c.date)}<br><small>déposée le ${fr(c.createdAt)}</small></td><td>${esc(c.userName)}</td><td><b>${esc(c.plate)}</b></td><td>${esc(c.category)}${c.supplier?`<br><small>${esc(c.supplier)}</small>`:''}${c.liters?`<br><small>${esc(c.liters)} L/kWh</small>`:''}${c.label?`<br><small>${esc(c.label)}</small>`:''}</td><td><b>${eur(c.amount)}</b></td><td><a class="btn" href="/api/documents/${esc(c.documentId)}/file" target="_blank" rel="noopener">Voir ↗</a></td><td>${c.status==='À valider'&&isManager()?decisionForm(c):`<span class="badge ${c.status==='Validée'?'green':'red'}">${esc(c.status)}</span><br><small>${esc(c.decidedBy||'')} · ${fr(c.decidedAt)}${c.reason?'<br>Motif : '+esc(c.reason):''}</small>`}</td></tr>`).join('')}</tbody></table></div>`:`<p class="empty-inline">Aucune facture ${filter?esc(filter.toLowerCase()):''}.</p>`}</section>`;
 }
 function decisionForm(c){
  return `<form class="ea-decision" data-ea-form="decide" data-id="${esc(c.id)}"><div class="actions"><select name="type" aria-label="Type de dépense">${data.expenseTypes.map(t=>`<option ${t===c.type?'selected':''}>${t}</option>`).join('')}</select><input name="amount" type="number" step="0.01" min="0.01" value="${c.amount}" aria-label="Montant TTC" style="width:100px"></div><div class="actions"><button class="btn primary" name="decision" value="validate">Valider</button><button class="btn" type="button" data-ea="refuse" data-id="${esc(c.id)}">Refuser</button></div>${openForm==='refuse-'+c.id?`<div class="actions"><input name="reason" maxlength="300" placeholder="Motif du refus (visible par le salarié)" style="min-width:220px"><button class="btn" name="decision" value="refuse">Confirmer le refus</button></div>`:''}</form>`;
 }
 function accountsPanel(){
  const free=data.accounts.filter(a=>!a.driverId);const list=data.drivers.filter(d=>!q||(d.name+' '+d.email+' '+d.site+' '+d.vehicles.map(v=>v.plate).join(' ')).toLowerCase().includes(q.toLowerCase()));
  return `<section class="panel"><div class="actions" style="justify-content:space-between;flex-wrap:wrap"><h2>Accès des conducteurs</h2><input type="search" data-ea-input="q" value="${esc(q)}" placeholder="Rechercher un conducteur, une plaque…" style="max-width:280px"></div>
  <p class="help-note">Un compte « Salarié conducteur » ne voit que son espace : les véhicules affectés à sa fiche conducteur. ${isAdmin()?'Le mot de passe provisoire est à transmettre au salarié, qui le modifie dans « Mon compte ».':'La création des accès est réservée aux administrateurs.'}</p>
  <div class="table-wrap"><table><thead><tr><th>Conducteur</th><th>Véhicule(s) affecté(s)</th><th>Accès</th><th></th></tr></thead><tbody>${list.map(d=>`<tr><td><b>${esc(d.name)}</b><br><small>${esc(d.site)}${d.email?' · '+esc(d.email):''}</small></td><td>${d.vehicles.length?d.vehicles.map(v=>`<span class="badge">${esc(v.plate)}</span>`).join(' '):'<small>Aucun</small>'}</td><td>${d.account?`<span class="badge ${d.account.active?'green':'red'}">${d.account.active?'Actif':'Désactivé'}</span><br><small>${esc(d.account.email)}</small>`:'<small>Pas d’accès</small>'}</td><td>${isAdmin()?(d.account?`<button class="btn" data-ea="unlink" data-user="${esc(d.account.id)}">Détacher</button>`:`<button class="btn primary" data-ea="open" data-v="acc-${esc(d.id)}">Créer l’accès</button>`):''}</td></tr>${openForm==='acc-'+d.id?`<tr><td colspan="4"><form class="ea-inline" data-ea-form="account" data-driver="${esc(d.id)}"><label>E-mail du salarié<input name="email" type="email" required value="${esc(d.email)}"></label><label>Mot de passe provisoire<input name="password" required minlength="12" value="${tempPassword()}"></label><button class="btn primary">Créer le compte</button>${free.length?`<span class="help-note">ou</span><label>Rattacher un compte existant<select name="userId"><option value="">—</option>${free.map(a=>`<option value="${esc(a.id)}">${esc(a.name)} · ${esc(a.email)}</option>`).join('')}</select></label><button class="btn" name="mode" value="link">Rattacher</button>`:''}<button type="button" class="btn" data-ea="open" data-v="">Annuler</button></form></td></tr>`:''}`).join('')}</tbody></table></div></section>`;
 }
 function docsPanel(){
  return `<section class="panel"><h2>Documents visibles par les conducteurs</h2><p class="help-note">Carte grise, attestation d’assurance, carte carburant : déposez le scan pour un véhicule, ou une seule fois pour toute la flotte (attestation flotte).</p>
  ${isManager()?`<form class="ea-inline" data-ea-form="doc"><label>Type<select name="category">${data.categories.map(c=>`<option>${esc(c)}</option>`).join('')}</select></label><label>Portée<select name="scope"><option value="vehicle">Un véhicule</option><option value="fleet">Toute la flotte</option></select></label><label>Véhicule<input name="plate" list="ea-plates" placeholder="Immatriculation"><datalist id="ea-plates">${data.vehicles.map(v=>`<option value="${esc(v.plate)}">${esc(v.model)}</option>`).join('')}</datalist></label><label>Fichier (PDF, JPEG, PNG · 3 Mo)<input name="file" type="file" accept="application/pdf,image/jpeg,image/png" required></label><button class="btn primary">Déposer</button></form>`:''}
  ${data.documents.length?`<div class="table-wrap"><table><thead><tr><th>Document</th><th>Véhicule</th><th>Déposé</th><th>Visible</th><th></th></tr></thead><tbody>${data.documents.map(d=>`<tr><td><b>${esc(d.category)}</b><br><small>${esc(d.filename)}</small></td><td>${d.scope==='fleet'?'Toute la flotte':esc(plate(d.vehicleId))}</td><td>${fr(d.createdAt)}<br><small>${esc(d.createdBy||'')}</small></td><td><span class="badge ${d.shared?'green':''}">${d.shared?'Oui':'Retiré'}</span></td><td><div class="actions"><a class="btn" href="/api/documents/${esc(d.id)}/file" target="_blank" rel="noopener">Voir ↗</a>${isManager()?`<button class="btn" data-ea="share" data-id="${esc(d.id)}" data-v="${d.shared?'0':'1'}">${d.shared?'Retirer':'Partager'}</button>`:''}</div></td></tr>`).join('')}</tbody></table></div>`:'<p class="empty-inline">Aucun document conducteur déposé.</p>'}</section>`;
 }
 function configPanel(){
  return `<section class="panel"><h2>Déclaration de sinistre · K-assure</h2><p class="help-note">Le bouton « Déclarer un sinistre » ouvre l’espace K-assure du conducteur, reconnu par l’adresse e-mail de son compte KAR-PARK, avec son véhicule déjà renseigné. S’il n’a pas encore de compte K-assure, l’inscription lui est proposée.</p>
  ${isAdmin()?`<form class="ea-inline" data-ea-form="config"><label style="flex:1">Adresse de déclaration K-assure<input name="kassureUrl" type="url" required value="${esc(data.config.kassureUrl)}"></label><button class="btn primary">Enregistrer</button></form>`:`<p><code>${esc(data.config.kassureUrl)}</code></p>`}</section>`;
 }
 function paint(){const root=$('#ea-root');if(root&&data)root.innerHTML=body();}
 async function load(){if(loading)return;loading=true;try{data=await api('/api/employees');paint();}catch(e){toast(e.message);}finally{loading=false;}}
 async function act(path,payload,msg,reloadState=false){try{data=await api(path,payload);openForm='';paint();if(msg)toast(msg);if(reloadState)await ctx.reloadState();}catch(e){toast(e.message);}}
 function fileToBase64(file){return new Promise((ok,ko)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=()=>ko(Error('Lecture du fichier impossible.'));r.readAsDataURL(file);});}
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-ea]');if(!b||!$('#ea-root')?.contains(b))return;const k=b.dataset.ea;
  if(k==='filter'){filter=b.dataset.v;paint();}
  if(k==='open'){openForm=b.dataset.v;paint();}
  if(k==='refuse'){openForm=openForm==='refuse-'+b.dataset.id?'':'refuse-'+b.dataset.id;paint();}
  if(k==='unlink'&&confirm('Détacher ce compte de la fiche conducteur ? Le salarié n’aura plus accès à son espace.'))act('/api/employees/link',{userId:b.dataset.user,driverId:''},'Compte détaché.');
  if(k==='share')act(`/api/employees/documents/${b.dataset.id}/share`,{shared:b.dataset.v==='1'},b.dataset.v==='1'?'Document partagé.':'Document retiré de l’espace salarié.');
 });
 document.addEventListener('input',e=>{if(e.target.dataset?.eaInput==='q'){q=e.target.value;const pos=e.target.selectionStart;paint();const i=$('#ea-root input[data-ea-input=q]');if(i){i.focus();i.setSelectionRange(pos,pos);}}});
 document.addEventListener('submit',async e=>{
  const f=e.target.closest('[data-ea-form]');if(!f)return;e.preventDefault();const fd=new FormData(f),kind=f.dataset.eaForm,sub=e.submitter;
  if(kind==='decide'){const decision=sub?.value;if(decision==='refuse'&&!String(fd.get('reason')||'').trim())return toast('Indiquez le motif du refus.');
   return act(`/api/employees/claims/${f.dataset.id}`,{decision,type:fd.get('type'),amount:Number(fd.get('amount')),reason:fd.get('reason')||''},decision==='validate'?'Facture validée : dépense créée sur le véhicule.':'Facture refusée.',decision==='validate');}
  if(kind==='account'){if(sub?.value==='link'){if(!fd.get('userId'))return toast('Choisissez le compte à rattacher.');return act('/api/employees/link',{userId:fd.get('userId'),driverId:f.dataset.driver},'Compte rattaché à la fiche conducteur.');}
   const pwd=fd.get('password');await act('/api/employees/accounts',{driverId:f.dataset.driver,email:fd.get('email'),password:pwd},'');toast('Accès créé. Mot de passe provisoire à transmettre : '+pwd);return;}
  if(kind==='doc'){const file=fd.get('file');if(!file?.size)return toast('Choisissez un fichier.');if(file.size>3_000_000)return toast('Fichier trop lourd (3 Mo maximum).');
   const scope=fd.get('scope');let vehicleId='';if(scope==='vehicle'){const key=String(fd.get('plate')||'').toUpperCase().replace(/[\s-]/g,'');vehicleId=data.vehicles.find(v=>v.plate.toUpperCase().replace(/[\s-]/g,'')===key)?.id||'';if(!vehicleId)return toast('Immatriculation introuvable dans le parc.');}
   return act('/api/employees/documents',{category:fd.get('category'),scope,vehicleId,file:{filename:file.name,mime:file.type,base64:await fileToBase64(file)}},'Document déposé et visible par le conducteur.');}
  if(kind==='config')return act('/api/employees/config',{kassureUrl:fd.get('kassureUrl')},'Adresse K-assure enregistrée.');
 });
 // Bascule entre l'espace d'administration et l'espace conducteur (comme dans K-assure).
 function spaceSwitch(){const u=user();const top=$('.top-right');if(!u||!top||u.role==='driver')return;if(top.querySelector('.space-switch'))return;
  const el=document.createElement('div');el.className='space-switch';el.setAttribute('role','group');el.setAttribute('aria-label','Changer d’espace');
  el.innerHTML=`<a class="active" href="/" aria-current="page">${u.role==='admin'?'Administrateur':'Gestion'}</a><a href="/espace" title="Mon véhicule, mes documents, mes factures">Conducteur</a>`;top.prepend(el);}
 return {render:shell,afterRender:view=>{spaceSwitch();if(view==='salaries')load();},pendingCount:()=>data?data.claims.filter(c=>c.status==='À valider').length:0};
}
