// Attestations d'assurance : recherche dans les mémos Filhet-Allard, rattachés aux fiches par l'immatriculation.
const fr=d=>d?d.split('-').reverse().join('/'):'—';
export const attestationKey=p=>String(p||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function createAttestationsUI({esc,num,api,toast,button,header,subnav}){
 let q='',theme='',link='',page=0,data=null,keys=null,seq=0,timer=null;
 const pdf=id=>`/api/attestations/${esc(id)}/pdf`;
 const open=(id,plate,label='Attestation ↗')=>`<a class="btn" href="${pdf(id)}" target="_blank" rel="noopener" aria-label="Ouvrir l’attestation d’assurance ${esc(plate)}">${label}</a>`;
 /** Bouton des listes : vide tant que l'immatriculation n'a pas d'attestation. */
 const linkFor=plate=>{const k=attestationKey(plate);return keys?.has(k)?open(k,plate,'Assurance ↗'):'';};
 async function loadKeys(){if(keys)return false;keys=new Set(await api('/api/attestations/keys'));return true;}
 /** Bloc de la fiche véhicule. */
 async function card(v){const m=await api('/api/attestations/vehicle/'+encodeURIComponent(v.id));
  return '<h3 style="margin-top:20px">Attestation d’assurance</h3>'+(m?`<p>Contrat flotte SMA ${esc(m.contract)} · ${esc(m.themeLabel)} · garanties depuis le ${fr(m.from)} · mémo Filhet-Allard du ${fr(m.issued)}${m.check?' · <b class="nc">immatriculation à vérifier</b>':''}</p><div class="actions">${open(m.id,m.plate,'Ouvrir l’attestation ↗')}</div>`:'<p class="help-note">Aucun mémo Filhet-Allard pour cette immatriculation.</p>');
 }
 function results(){
  if(!data)return '<div class="pro-empty">Chargement des attestations…</div>';
  const pages=Math.max(1,Math.ceil(data.total/data.page));
  return `<div class="pro-summary"><div><span>Attestations</span><strong>${num(data.all)}</strong></div><div><span>Rattachées à une fiche KAR-PARK</span><strong>${num(data.linked)}</strong></div><div><span>Sans fiche KAR-PARK</span><strong>${num(data.unlinked)}</strong></div></div>
  <section class="panel"><div class="table-wrap"><table class="pro-list"><thead><tr><th>Immatriculation</th><th>Véhicule</th><th>Catégorie</th><th>Garanties depuis</th><th>Fiche KAR-PARK</th><th>Attestation</th></tr></thead><tbody>${data.items.map(m=>`<tr><td><b>${esc(m.plate)}</b>${m.check?'<small class="nc" style="display:block">À vérifier</small>':''}</td><td>${esc(m.model)}</td><td>${esc(m.themeLabel)}</td><td>${fr(m.from)}</td><td>${m.vehicleId?button('vehicle-detail','Fiche',`data-id="${esc(m.vehicleId)}"`)+`<small style="display:block;margin-top:5px">${esc([m.parkNumber&&'Parc '+m.parkNumber,m.site].filter(Boolean).join(' · '))}</small>`:'<span class="pill-muted">Aucune fiche</span>'}</td><td>${open(m.id,m.plate,'Ouvrir ↗')}</td></tr>`).join('')}</tbody></table></div>${data.items.length?'':'<div class="pro-empty">Aucune attestation pour cette recherche.</div>'}<div class="pro-footer"><span>${num(data.total)} résultat(s) · page ${page+1}/${pages}</span><div class="actions">${button('att-page','←','data-id="-1"'+(page?'':' disabled'))}${button('att-page','→','data-id="1"'+(page+1<pages?'':' disabled'))}</div></div></section>`;
 }
 function render(){
  return header('Attestations d’assurance','Un mémo Filhet-Allard par immatriculation, repris de K-assure et rattaché automatiquement à la fiche du véhicule.','<a class="btn" href="/api/attestations/generique/pdf" target="_blank" rel="noopener">Engin loué sans immatriculation · 2027 ↗</a>')+subnav()
  +`<div class="pro-tools"><input type="search" id="att-search" value="${esc(q)}" placeholder="Immatriculation, modèle, agence…" aria-label="Rechercher une attestation"><select id="att-theme" aria-label="Filtrer par catégorie"><option value="">Toutes les catégories</option>${(data?.themes||[]).map(t=>`<option value="${t.id}" ${t.id===theme?'selected':''}>${esc(t.label)}</option>`).join('')}</select><select id="att-link" aria-label="Filtrer par fiche"><option value="">Avec ou sans fiche</option><option value="linked" ${link==='linked'?'selected':''}>Avec fiche KAR-PARK</option><option value="missing" ${link==='missing'?'selected':''}>Sans fiche KAR-PARK</option></select></div><div id="att-results" aria-live="polite">${results()}</div>
  <p class="help-note">Contrat flotte SMA F16840X0055000, mémos du 29/12/2026. Le mémo vaut présomption d’assurance pendant les 15 jours suivant la prise d’effet du contrat ; ensuite, l’inscription au Fichier des véhicules assurés fait foi : <a href="https://www.fva-assurance.fr" target="_blank" rel="noopener">fva-assurance.fr</a>.</p>`;
 }
 async function load(){const mine=++seq,first=!data;const d=await api('/api/attestations?'+new URLSearchParams({q,theme,link,offset:page*50}));if(mine!==seq)return;data=d;
  const box=document.querySelector('#att-results');if(!box)return;box.innerHTML=results();
  if(first){const s=document.querySelector('#att-theme');s.innerHTML='<option value="">Toutes les catégories</option>'+d.themes.map(t=>`<option value="${t.id}">${esc(t.label)}</option>`).join('');}
 }
 const reload=()=>load().catch(e=>toast(e.message));
 document.addEventListener('input',e=>{if(e.target.id!=='att-search')return;q=e.target.value;page=0;clearTimeout(timer);timer=setTimeout(reload,160);});
 document.addEventListener('change',e=>{if(e.target.id==='att-theme')theme=e.target.value;else if(e.target.id==='att-link')link=e.target.value;else return;page=0;reload();});
 return {render,load,loadKeys,linkFor,card,isAtt:a=>a==='att-page',action:(a,id)=>{page=Math.max(0,page+Number(id));return load();}};
}
