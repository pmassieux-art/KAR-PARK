// Rubrique « BVM & Remorque » : parc de bases vie mobiles, roulottes de chantier et remorques louées,
// et traitement de leurs PV (désignation du client locataire ou du transporteur, refacturation).
import {EQUIPMENT_TYPES,isEquipment,detectEquipmentType,todayParis} from './antai.js';
const norm=p=>String(p||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export function typeFromText(t){const x=String(t||'').toLowerCase();if(/bvm|base\s*vie/.test(x))return 'BVM';if(/roulotte/.test(x))return 'Roulotte de chantier';if(/remorque/.test(x))return 'Remorque';return '';}
export function parseEquipmentCSV(text){
 const clean=String(text||'').replace(/^﻿/,'');const first=clean.split(/\r?\n/)[0]||'';const sep=(first.match(/;/g)||[]).length>=(first.match(/,/g)||[]).length?';':',';
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<clean.length;i++){const c=clean[i];if(quoted){if(c==='"'&&clean[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;}else if(c==='"')quoted=true;else if(c===sep){row.push(cell);cell='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&clean[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;}
 if(cell||row.length){row.push(cell);rows.push(row);}
 const lines=rows.filter(r=>r.some(x=>x.trim()));if(!lines.length)return {items:[],errors:['Fichier vide.']};
 const head=lines[0].map(h=>h.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim());
 const col=re=>head.findIndex(h=>re.test(h));
 const c={plate:col(/immat|plaque/),type:col(/^type|genre|categorie|famille/),park:col(/parc|numero|n°|code/),model:col(/modele|designation|libelle/),site:col(/agence|site|depot/),status:col(/statut|etat/)};
 if(c.plate<0||c.type<0)return {items:[],errors:['Colonnes « Immatriculation » et « Type » obligatoires.']};
 const items=[],errors=[],seen=new Set();
 lines.slice(1).forEach((r,i)=>{const n=i+2,plate=(r[c.plate]||'').trim().toUpperCase(),type=typeFromText(r[c.type]);
  if(!plate)return errors.push(`Ligne ${n} : immatriculation manquante.`);if(!type)return errors.push(`Ligne ${n} : type « ${r[c.type]||''} » non reconnu (BVM, roulotte, remorque).`);
  if(seen.has(norm(plate)))return errors.push(`Ligne ${n} : ${plate} en double dans le fichier.`);seen.add(norm(plate));
  items.push({plate,equipmentType:type,parkNumber:c.park>=0?(r[c.park]||'').trim():'',model:c.model>=0?(r[c.model]||'').trim():'',site:c.site>=0?(r[c.site]||'').trim():'',status:c.status>=0?(r[c.status]||'').trim():''});});
 return {items,errors};
}
const STATUSES=['Disponible','En service','Immobilisé','Indisponible','Stationné','Archivé','À qualifier'];
export function applyEquipmentImport(state,items,newId){
 const next=structuredClone(state);let created=0,updated=0;
 for(const it of items){const v=next.vehicles.find(v=>norm(v.plate)===norm(it.plate));const status=STATUSES.includes(it.status)?it.status:'';
  if(v){Object.assign(v,{equipmentType:it.equipmentType,...(it.parkNumber?{parkNumber:it.parkNumber}:{}),...(it.model?{model:it.model}:{}),...(it.site?{site:it.site}:{}),...(status?{status}:{})});updated++;}
  else{next.vehicles.push({id:newId(),plate:it.plate,model:it.model||it.equipmentType,site:it.site||'À renseigner',energy:'Non renseigné',km:null,status:status||'Disponible',driverId:'',controlDate:'',notes:'',equipmentType:it.equipmentType,parkNumber:it.parkNumber,isPool:false});created++;}}
 return {next,created,updated};
}
export function createEquipmentUI(h){
 const {esc,eur,toast,state,canEdit,commit,openDialog,button,header,subnav,notice,select,input,setForm,antaiUI}=h;
 let tab='parc',q='',typeFilter='',siteFilter='',flag='',page=1,pending=null;const PAGE=50;
 const equipment=()=>state().vehicles.filter(isEquipment);
 const undetected=()=>state().vehicles.filter(v=>!isEquipment(v)&&detectEquipmentType(v));
 const now=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${todayParis()}T${p(d.getHours())}:${p(d.getMinutes())}`;};
 const currentRental=v=>(state().rentals||[]).find(r=>r.vehicleId===v.id&&r.status!=='Annulée'&&r.start<=now()&&(!r.end||r.end>=now()));
 const finesOf=v=>(state().fines||[]).filter(f=>f.vehicleId===v.id);
 const open=f=>!['Dépôt effectué','Payé','Clos'].includes(f.status)||f.rebillStatus==='À refacturer';
 function render(){
  const list=equipment(),fines=(state().fines||[]).filter(f=>isEquipment(h.vehicle(f.vehicleId)));
  const toDenounce=fines.filter(f=>f.designationRequired!=='Non'&&['À vérifier','À désigner','Dossier prêt'].includes(f.status));
  const advanced=fines.filter(f=>f.rebillStatus==='À refacturer'||f.rebillStatus==='Refacturé').reduce((s,f)=>s+(f.rebillAmount||0),0);
  const rented=list.filter(currentRental).length,und=undetected();
  const actions=(canEdit()?button('bvm-import','Importer un CSV')+button('bvm-add','+ Ajouter un matériel')+button('bvm-fine','+ Enregistrer un PV','',true):'')+'<a class="btn" href="#rentals">Locations clients</a>';
  const rule='<details class="notice"><summary><b>PV sur un matériel loué : dénoncez, ne payez pas.</b></summary><div>Le locataire est pécuniairement responsable (art. L121-2 et L121-3 du Code de la route). Dès réception, même plusieurs semaines après la fin du contrat : 1) <b>Désigner</b> le client locataire, ou le transporteur si Dron a mandaté le transport ; 2) <b>Courrier client</b> pour l’informer ; 3) ne <b>Régler</b> qu’en dernier recours, car le paiement vaut reconnaissance de l’infraction et ferme la désignation : la somme est alors refacturée, frais de gestion inclus. Le délai de 45 jours court à partir de la date d’envoi portée sur l’avis.</div></details>';
  const detect=und.length&&canEdit()?`<div class="notice">${und.length} matériel(s) du parc ressemblent à des BVM, roulottes ou remorques mais ne sont pas classés : ${und.slice(0,8).map(v=>esc(v.plate+' · '+v.model)).join(', ')}${und.length>8?'…':''}. ${button('bvm-reclass','Les classer dans cette rubrique','',true)}</div>`:'';
  const kpi=`<div class="pro-summary antai-kpi"><div><span>Matériels suivis</span><strong>${list.length}</strong></div><div><span>En location aujourd’hui</span><strong>${rented}</strong></div><div><span>PV à dénoncer</span><strong${toDenounce.length?' class="nc"':''}>${toDenounce.length}</strong></div><div><span>Avancés à refacturer</span><strong>${eur(advanced)}</strong></div></div>`;
  const tabs=`<div class="pro-tools"><button class="btn ${tab==='parc'?'primary':''}" data-pro="bvm-tab" data-id="parc">Parc (${list.length})</button><button class="btn ${tab==='pv'?'primary':''}" data-pro="bvm-tab" data-id="pv">PV (${fines.length})</button>${tab==='parc'?`<input type="search" id="bvm-search" value="${esc(q)}" placeholder="Immatriculation, n° de parc, client…" aria-label="Rechercher un matériel"><select id="bvm-type" aria-label="Filtrer par type"><option value="">Tous les types</option>${EQUIPMENT_TYPES.map(t=>`<option ${t===typeFilter?'selected':''}>${t}</option>`).join('')}</select><select id="bvm-site" aria-label="Filtrer par agence"><option value="">Toutes les agences</option>${[...new Set(list.map(v=>v.site))].sort().map(t=>`<option ${t===siteFilter?'selected':''}>${esc(t)}</option>`).join('')}</select><select id="bvm-flag" aria-label="Filtrer les fiches"><option value="">Toutes les fiches</option>${[['loue','En location aujourd’hui'],['immat','Immatriculation à compléter'],['archive','Archivés (épave, vol, vente)']].map(([k,l])=>`<option value="${k}" ${k===flag?'selected':''}>${l}</option>`).join('')}</select>`:''}</div>`;
  let body;
  if(tab==='pv')body=antaiUI.table(fines.sort((a,b)=>(a.noticeDate||'').localeCompare(b.noticeDate||'')).reverse());
  else{const all=list.filter(v=>(!typeFilter||v.equipmentType===typeFilter)&&(!siteFilter||v.site===siteFilter)&&(!flag||(flag==='immat'?v.plate.startsWith('SANS-IMMAT-'):flag==='archive'?v.status==='Archivé':!!currentRental(v)))&&[v.plate,v.parkNumber,v.model,v.site,currentRental(v)?.clientName].join(' ').toLowerCase().includes(q.toLowerCase())).sort((a,b)=>String(a.parkNumber||a.plate).localeCompare(String(b.parkNumber||b.plate),'fr',{numeric:true}));const pages=Math.max(1,Math.ceil(all.length/PAGE));page=Math.min(page,pages);const rows=all.slice((page-1)*PAGE,page*PAGE);
   body=`<section class="panel"><div class="table-wrap"><table class="pro-list"><thead><tr><th>Immatriculation</th><th>N° de parc</th><th>Type</th><th>Modèle</th><th>Agence</th><th>Statut</th><th>Location en cours</th><th>PV ouverts</th><th>Actions</th></tr></thead><tbody>${rows.map(v=>{const r=currentRental(v),pv=finesOf(v).filter(open).length;return `<tr><td>${v.plate.startsWith('SANS-IMMAT-')?'<span class="nc">À compléter</span>':esc(v.plate)}</td><td>${esc(v.parkNumber||'—')}</td><td>${esc(v.equipmentType)}</td><td>${esc(v.model)}</td><td>${esc(v.site)}</td><td>${esc(v.status)}</td><td>${r?esc(r.clientName)+`<small style="display:block">${esc(r.contractRef)}${r.traction?' · '+esc(r.traction):''}</small>`:'<span class="pill-muted">—</span>'}</td><td>${pv?`<b class="nc">${pv}</b>`:'0'}</td><td><div class="antai-actions">${h.attestation?.(v.plate)||''}${canEdit()?button('bvm-edit','Modifier',`data-id="${esc(v.id)}"`)+button('bvm-rent','+ Location',`data-id="${esc(v.id)}"`)+button('bvm-fine','+ PV',`data-id="${esc(v.id)}"`):''}</div></td></tr>`;}).join('')}</tbody></table></div>${rows.length?'':'<div class="pro-empty">Aucun matériel. Importez la liste depuis un export blgCloud ou ajoutez un matériel.</div>'}<div class="pro-footer"><span>${all.length} matériel(s) · page ${page}/${pages}</span><div class="actions">${button('bvm-page','←','data-id="-1" '+(page===1?'disabled':''))}${button('bvm-page','→','data-id="1" '+(page===pages?'disabled':''))}</div></div></section>`;}
  return header('BVM & Remorque','Bases vie mobiles, roulottes de chantier et remorques : parc loué et PV reçus pendant ou après les locations.',actions)+subnav()+rule+detect+kpi+tabs+body;
 }
 function edit(id){const v=id?h.vehicle(id):{equipmentType:'BVM',status:'Disponible'};setForm('bvm-edit',id||null);const sites=[...new Set([...(state().sites||[]).map(s=>s.name),...state().vehicles.map(v=>v.site)].filter(Boolean))].sort();
  openDialog(id?'Modifier · '+v.plate:'Ajouter un matériel',`${input('plate','Immatriculation','text',v.plate||'',true)}${select('equipmentType','Type de matériel',EQUIPMENT_TYPES,v.equipmentType,true)}${input('parkNumber','N° de parc','text',v.parkNumber||'')}${input('model','Modèle / désignation','text',v.model||'',true)}${select('site','Agence',sites,v.site||'',true)}${select('status','Statut',STATUSES,v.status,true)}<label class="wide">Notes<textarea name="notes" maxlength="10000">${esc(v.notes||'')}</textarea></label>${id?`<label class="wide check-label"><input type="checkbox" name="remove">Retirer ce matériel de la rubrique BVM & Remorque (la fiche véhicule est conservée)</label>`:''}`);}
 function importDialog(){pending=null;setForm('bvm-import',null);openDialog('Importer des BVM, roulottes et remorques',`<div class="wide notice">Fichier CSV (séparateur ; ou ,) avec au minimum les colonnes <b>Immatriculation</b> et <b>Type</b> (BVM, roulotte, remorque). Colonnes facultatives : N° de parc, Modèle, Agence, Statut. Une immatriculation déjà présente est mise à jour et classée dans la rubrique ; les autres sont créées.</div><label class="wide">Fichier CSV<input type="file" id="bvm-file" accept=".csv,text/csv"></label><div class="wide" id="bvm-preview"></div><div class="wide">${button('bvm-template','Télécharger le modèle')}</div>`);}
 async function preview(file){const text=await file.text();const {items,errors}=parseEquipmentCSV(text);const known=new Set(state().vehicles.map(v=>norm(v.plate)));pending=items;const upd=items.filter(i=>known.has(norm(i.plate))).length;
  document.querySelector('#bvm-preview').innerHTML=`<p><b>${items.length}</b> ligne(s) valides : ${items.length-upd} création(s), ${upd} mise(s) à jour.</p>${errors.length?`<p class="nc">${errors.slice(0,15).map(esc).join('<br>')}${errors.length>15?'<br>…':''}</p>`:''}<div class="table-wrap"><table><thead><tr><th>Immatriculation</th><th>Type</th><th>N° de parc</th><th>Agence</th></tr></thead><tbody>${items.slice(0,10).map(i=>`<tr><td>${esc(i.plate)}</td><td>${esc(i.equipmentType)}</td><td>${esc(i.parkNumber)}</td><td>${esc(i.site)}</td></tr>`).join('')}</tbody></table></div>`;}
 async function action(a,id){
  if(a==='bvm-tab'){tab=id;return h.rerender();}
  if(a==='bvm-page'){page+=Number(id);return h.rerender();}
  if(a==='bvm-add'||a==='bvm-edit')return edit(id);
  if(a==='bvm-import')return importDialog();
  if(a==='bvm-template')return h.download('modele-bvm-remorques.csv','﻿Immatriculation;Type;N° de parc;Modèle;Agence;Statut\r\nFZ-841-ZJ;BVM;BVM-012;YSM Base vie 6 places;Pantin;Disponible\r\nGK-264-KW;Remorque;REM-004;Remorque plateau;Wissous;Disponible\r\n','text/csv;charset=utf-8');
  if(a==='bvm-reclass'){const list=undetected();if(!confirm(`Classer ${list.length} matériel(s) dans BVM & Remorque ?`))return;const next=structuredClone(state());for(const v of next.vehicles)if(!isEquipment(v)&&detectEquipmentType(v))v.equipmentType=detectEquipmentType(v);await commit(next);return toast(`${list.length} matériel(s) classé(s).`);}
  if(a==='bvm-fine')return h.openRecord('fines',null,{vehicleId:id||'',designationRequired:'Oui',designeeType:'Client locataire',minoration:'Oui',driverConfirmed:'Non',channel:'Espace gestionnaire ANTAI',status:'À vérifier',paymentStatus:'Non concerné',chargeTo:'Client locataire',rebillStatus:'Non concerné'});
  if(a==='bvm-rent')return h.openRecord('rentals',null,{vehicleId:id,clientType:'Société',status:'En cours',traction:'Client locataire',country:'France'});
 }
 async function submit(type,id,fields){
  if(type==='bvm-import'){if(!pending?.length)throw Error('Choisissez un fichier et vérifiez l’aperçu.');const {next,created,updated}=applyEquipmentImport(state(),pending,()=>crypto.randomUUID());await commit(next);pending=null;toast(`Import terminé : ${created} création(s), ${updated} mise(s) à jour.`);return;}
  if(type==='bvm-edit'){const next=structuredClone(state());const plate=fields.plate.trim().toUpperCase();
   if(next.vehicles.some(v=>v.id!==id&&norm(v.plate)===norm(plate)))throw Error('Cette immatriculation existe déjà dans le parc.');
   const data={plate,equipmentType:fields.remove?'':fields.equipmentType,parkNumber:fields.parkNumber.trim(),model:fields.model.trim(),site:fields.site,status:fields.status,notes:fields.notes.trim()};
   if(id)next.vehicles=next.vehicles.map(v=>v.id===id?{...v,...data}:v);else next.vehicles.push({id:crypto.randomUUID(),energy:'Non renseigné',km:null,driverId:'',controlDate:'',isPool:false,...data});
   await commit(next);toast(fields.remove?'Matériel retiré de la rubrique.':'Matériel enregistré.');}
 }
 function bind(){document.addEventListener('input',e=>{if(e.target.id==='bvm-search'){q=e.target.value;page=1;h.rerender();const el=document.querySelector('#bvm-search');el?.focus();el?.setSelectionRange(q.length,q.length);}});
  document.addEventListener('change',e=>{if(e.target.id==='bvm-type'){typeFilter=e.target.value;page=1;h.rerender();}if(e.target.id==='bvm-site'){siteFilter=e.target.value;page=1;h.rerender();}if(e.target.id==='bvm-flag'){flag=e.target.value;page=1;h.rerender();}if(e.target.id==='bvm-file'&&e.target.files[0])preview(e.target.files[0]).catch(err=>toast(err.message));});}
 bind();
 return {render,action,submit,isBvm:a=>a?.startsWith('bvm-')};
}
