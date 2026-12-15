// Effets « waou » KAR-PARK : ouverture animée, compteurs, apparition en cascade, halo au survol.
// Tout est désactivé si l'utilisateur a demandé à réduire les animations.
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const $=s=>document.querySelector(s);
// 1. Ouverture : logo DPA et signature tricolore, une fois par session de navigation.
function intro(){
 let seen=false;try{seen=sessionStorage.getItem('kp-intro')==='1';sessionStorage.setItem('kp-intro','1');}catch{}
 if(reduce||seen)return;
 const el=document.createElement('div');el.className='kp-intro';el.setAttribute('aria-hidden','true');
 el.innerHTML='<div class="kp-intro-card"><img src="/dpa-logo.png" alt=""><div class="kp-intro-bars"><i></i><i></i><i></i></div><p>KAR-PARK · Gestion de flotte du groupe</p></div>';
 document.body.append(el);const close=()=>{el.classList.add('out');setTimeout(()=>el.remove(),450);};
 el.addEventListener('click',close);setTimeout(close,1700);
}
// 2. Compteurs : les chiffres clés défilent jusqu'à leur valeur.
const fmt=(v,dec)=>v.toLocaleString('fr-FR',{minimumFractionDigits:dec,maximumFractionDigits:dec});
function countUp(root){
 if(reduce)return;
 for(const el of root.querySelectorAll('.info-kpi strong,.pro-summary strong')){
  const text=el.textContent.trim(),m=text.match(/^(-?[\d\s  ]+(?:,\d+)?)(.*)$/);if(!m)continue;
  const target=Number(m[1].replace(/[\s  ]/g,'').replace(',','.'));if(!Number.isFinite(target)||target===0)continue;
  const dec=(m[1].split(',')[1]||'').length,suffix=m[2],start=performance.now(),dur=Math.min(1400,500+Math.log10(Math.abs(target)+1)*300);
  const step=t=>{const p=Math.min(1,(t-start)/dur),e=1-Math.pow(1-p,3);el.textContent=fmt(target*e,dec)+suffix;if(p<1)requestAnimationFrame(step);else el.textContent=text;};
  requestAnimationFrame(step);
 }
}
// 3. Apparition en cascade des blocs à chaque changement d'écran.
function cascade(root){
 if(reduce)return;
 const items=[...root.querySelectorAll('.info-head,.page-title,.pro-header,.info-search,.info-kpi,.pro-summary>div,.info-panel,.panel,.module-card,.tool-card,.quick-card')].slice(0,24);
 items.forEach((el,i)=>{el.classList.remove('kp-in');void el.offsetWidth;el.style.animationDelay=(i*45)+'ms';el.classList.add('kp-in');});
}
// 4. Halo lumineux qui suit la souris sur les cartes.
document.addEventListener('pointermove',e=>{const c=e.target.closest?.('.info-kpi,.pro-summary>div,.module-card,.tool-card,.quick-card,.info-panel');if(!c)return;const r=c.getBoundingClientRect();c.style.setProperty('--mx',(e.clientX-r.left)+'px');c.style.setProperty('--my',(e.clientY-r.top)+'px');},{passive:true});
// Déclenchement à chaque nouvel écran (et non à chaque actualisation des données).
let lastView=null;
const observer=new MutationObserver(()=>{const main=$('#main');if(!main)return;const view=location.hash||'#dashboard';if(view===lastView)return;lastView=view;requestAnimationFrame(()=>{cascade(main);countUp(main);});});
function boot(){const main=$('#main');if(!main)return setTimeout(boot,100);observer.observe(main,{childList:true});intro();}
window.addEventListener('hashchange',()=>{lastView=null;});
boot();
