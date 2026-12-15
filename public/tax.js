import {isDate} from './modules.js';
export const TAX_VERSION='FR-2026-v1-2026-10-02';
export const TAX_SOURCES=[
 {label:'CIBS : barèmes, prorata et exonérations (L.421-107 à L.421-144)',url:'https://www.legifrance.gouv.fr/codes/id/LEGISCTA000044603065'},
 {label:'L.421-135 : nouveau tarif polluants à compter du 1er mars 2026',url:'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000053545036'},
 {label:'DGFiP : notice polluants avant la réforme 2026',url:'https://www.impots.gouv.fr/sites/default/files/formulaires/2858-fc-sd/2025/2858-fc-sd_5283.pdf'}
];
const tables={WLTP:[[4,0],[45,1],[53,2],[85,3],[105,4],[125,10],[145,50],[165,60],[Infinity,65]],NEDC:[[3,0],[37,1],[44,2],[70,3],[87,4],[103,10],[120,50],[136,60],[Infinity,65]],PA:[[3,2000],[6,3000],[10,4500],[15,5250],[Infinity,6500]]};
export function progressive(value,regime){let from=0,total=0;const lines=[];for(const [to,rate] of tables[regime]||[]){const units=Math.max(0,Math.min(value,to)-from);if(units){lines.push({from:from+1,to:Math.min(value,to),units,rate,amount:units*rate});total+=units*rate;}from=to;if(value<=to)break;}return {total,lines};}
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const duration=(start,end)=>Math.max(0,Math.round((Date.parse(end)-Date.parse(start))/86400000)+1);
export function calculateTax(p){
 const missing=[];const fail=()=>({status:'non calculable',missing,co2:null,pollutants:null,total:null,version:TAX_VERSION,sources:TAX_SOURCES});
 if(!p){missing.push('Fiche fiscale absente');return fail();}
 if(String(p.year)!=='2026')missing.push('Millésime non pris en charge');
 if(p.reviewed!=='Oui')missing.push('Vérification des caractéristiques et de l’affectation');
 if(!p.company?.trim())missing.push('Entreprise redevable');
 if(!['Taxable','Hors champ','Exonéré'].includes(p.scope))missing.push('Qualification fiscale');
 if(!isDate(p.start)||!isDate(p.end)||p.end<p.start)missing.push('Période d’affectation valide');
 if(missing.length)return fail();
 const start=p.start>'2026-01-01'?p.start:'2026-01-01',end=p.end<'2026-12-31'?p.end:'2026-12-31';
 const days=duration(start,end);
 if(['Hors champ','Exonéré'].includes(p.scope)){if(!p.reason?.trim()){missing.push('Motif et référence du justificatif');return fail();}return {status:p.scope,co2:0,pollutants:0,total:0,days,reason:p.reason,lines:[],periods:[],version:TAX_VERSION,sources:TAX_SOURCES};}
 if(p.ownership!=='Détenu ou loué par l’entreprise')missing.push('Cas des frais remboursés : coefficient et minoration à instruire séparément');
 if(!['E','1','Autres'].includes(p.pollutant))missing.push('Catégorie fiscale polluants');
 if(p.pollutant!=='E'){
  if(!tables[p.regime])missing.push('Barème CO₂');
  if(p.regime==='PA'&&(!num(p.cv)||p.cv<1||!Number.isInteger(p.cv)))missing.push('Puissance administrative');
  if(p.regime!=='PA'&&(!num(p.co2)||!Number.isInteger(p.co2)))missing.push('Émissions CO₂ de la carte grise');
  if(!['Oui','Non'].includes(p.e85))missing.push('Énergie E85 à confirmer');
 }
 if(missing.length)return fail();
 let value=p.regime==='PA'?p.cv:p.co2,abatement=0;
 if(p.e85==='Oui'&&p.pollutant!=='E'){
  if(p.regime==='PA'&&value<=12){abatement=Math.min(2,value);value-=abatement;}
  else if(p.regime!=='PA'&&value<=250){const reduced=Math.round(value*.6);abatement=value-reduced;value=reduced;}
 }
 const annual=p.pollutant==='E'?{total:0,lines:[]}:progressive(value,p.regime);
 const periods=[{start:'2026-01-01',end:'2026-02-28',rate:{E:0,'1':100,Autres:500}[p.pollutant]},{start:'2026-03-01',end:'2026-12-31',rate:{E:0,'1':130,Autres:650}[p.pollutant]}].map(s=>{const a=start>s.start?start:s.start,b=end<s.end?end:s.end;const n=duration(a,b);return {...s,days:n,amount:s.rate*n/365};}).filter(s=>s.days>0);
 const co2=Math.round(annual.total*days/365),pollutants=Math.round(periods.reduce((n,s)=>n+s.amount,0));
 return {status:'Calculé',days,co2,pollutants,total:co2+pollutants,annualCO2:annual.total,abatement,taxBase:value,lines:annual.lines,periods,version:TAX_VERSION,sources:TAX_SOURCES,method:'Prorata journalier sur 365 jours ; tarifs polluants ventilés au 1er mars selon L.421-108 ; arrondi de chaque taxe par véhicule à l’euro.'};
}
export function taxFleet(state){const rows=state.vehicles.map(v=>{const profile=(state.taxProfiles||[]).find(p=>p.vehicleId===v.id&&p.year==='2026');return {vehicleId:v.id,plate:v.plate,model:v.model,company:profile?.company||'',...calculateTax(profile)};});const missing=rows.filter(r=>r.total===null).length;return {rows,complete:!missing,missing,subtotal:rows.reduce((n,r)=>n+(r.total??0),0),total:missing?null:rows.reduce((n,r)=>n+r.total,0),year:2026,version:TAX_VERSION,sources:TAX_SOURCES};}
