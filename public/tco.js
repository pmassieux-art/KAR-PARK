// Moteur du simulateur fiscal & TCO automobile (aucun appel réseau).
// Barèmes relevés le 15/12/2026. Chaque barème porte sa source ; une année non publiée reprend
// la dernière année connue et le résultat le signale.
export const TCO_VERSION='FR-TCO-2026-12-15';
export const TCO_SOURCES=[
 {id:'malus',label:'Malus CO₂ 2026 et 2027 (CIBS L.421-62, barème inscrit par la loi de finances pour 2025)',url:'https://technical-regulation-information-system.ec.europa.eu/bg/notification/26658/text/D/FR'},
 {id:'poids',label:'Malus au poids 2026-2028 : barème et abattements (L’argus, relevé du 15/12/2026)',url:'https://www.largus.fr/actualite-automobile/malus-au-poids-2026-2028-baremes-dates-et-exonerations-30044052.html'},
 {id:'tvs',label:'Taxes annuelles CO₂ et polluants (ex-TVS) : service-public.gouv.fr',url:'https://entreprendre.service-public.gouv.fr/vosdroits/F32831'},
 {id:'polluants',label:'Tarif polluants 2027 : loi n° 2026-103 du 19 février 2026 de finances pour 2026',url:'https://www.legifrance.gouv.fr/jorf/article_jo/JORFARTI000053508448'},
 {id:'amort',label:'Plafonds d’amortissement des véhicules de tourisme (CGI art. 39-4, BOFiP BOI-BIC-AMT-20-40-50)',url:'https://bofip.impots.gouv.fr/doctrine/BOI-BIC-AMT-20-40-50'},
 {id:'aen',label:'Avantage en nature véhicule : arrêté du 25 février 2025 et plafonds 2026 (Urssaf / BOSS)',url:'https://www.legisocial.fr/reperes-sociaux/avantage-en-nature-vehicule-2026.html'},
 {id:'tva',label:'TVA sur carburants et véhicules (BOFiP TVA, déduction 80 % / 100 %)',url:'https://bofip.impots.gouv.fr/export/pdf/314023'}
];
export const KNOWN_YEARS=[2026,2027];
const yearOf=y=>Math.min(Math.max(y,2026),2027);
// ---------- Malus CO₂ (WLTP, par gramme) ----------
const M26=[50,75,100,125,150,170,190,210,230,240,260,280,310,330,360,400,450,540,650,740,818,898,983,1074,1172,1276,1386,1504,1629,1761,1901,2049,2205,2370,2544,2726,2918,3119,3331,3552,3784,4026,4279,4543,4818,5105,5404,5715,6126,6637,7248,7959,8770,9681,10692,11803,13014,14325,15736,17247,18858,20569,22380,24291,26302,28413,30624,32935,35346,37857,40468,43179,45990,48901,51912,55023,58134,61245,64356,67467,70578,73689,76800,79911]; // 108 à 191 g/km
const MALUS={2026:{from:108,max:80000,maxFrom:192,table:M26},2027:{from:103,max:90000,maxFrom:190,table:[...M26,83022,86133,89244]}};
export function malusCO2(co2,year){const b=MALUS[yearOf(year)];if(!Number.isFinite(co2)||co2<b.from)return 0;if(co2>=b.maxFrom)return b.max;return b.table[Math.round(co2)-b.from];}
export const malusMax=year=>MALUS[yearOf(year)].max;
// ---------- Malus au poids (masse en ordre de marche) ----------
const WEIGHT_BANDS=[[1500,1699,10],[1700,1799,15],[1800,1899,20],[1900,1999,25],[2000,Infinity,30]];
export function weightAbatement(s,date){
 const y=Number(date.slice(0,4)),july26=date>='2026-07';
 if(s.engine==='Électrique'){if(s.ecoScore==='Oui')return {exempt:true,kg:0,note:'Électrique éco-scoré : exonéré'};if(y<2026||(y===2026&&!july26))return {exempt:true,kg:0,note:'Électrique : exonéré jusqu’au 30/06/2026'};return {exempt:false,kg:600,note:'Électrique non éco-scoré : abattement de 600 kg'};}
 if(s.engine==='Hybride rechargeable')return {exempt:false,kg:Math.min(200,Math.floor((s.mass||0)*0.15)),note:'Hybride rechargeable : abattement 200 kg plafonné à 15 % de la masse (condition d’autonomie à vérifier)'};
 if(s.engine==='Hybride')return {exempt:false,kg:100,note:'Hybride : abattement de 100 kg'};
 return {exempt:false,kg:0,note:''};
}
export function malusWeight(s,date){
 if(s.category!=='VP'||!Number.isFinite(s.mass))return {amount:0,note:s.category!=='VP'?'Non applicable hors véhicule de tourisme':'Masse non renseignée'};
 const ab=weightAbatement(s,date);if(ab.exempt)return {amount:0,note:ab.note};
 const m=s.mass-ab.kg;let amount=0;for(const [a,b,rate] of WEIGHT_BANDS){if(m>=a)amount+=(Math.min(m,b)-a+1)*rate;}
 return {amount,note:ab.note,taxedMass:m};
}
// ---------- Taxes annuelles (ex-TVS), barème WLTP ----------
const CO2_ANNUAL={2026:[[4,0],[45,1],[53,2],[85,3],[105,4],[125,10],[145,50],[165,60],[Infinity,65]],2027:[[0,0],[40,1],[48,2],[80,3],[100,4],[120,10],[140,50],[160,60],[Infinity,65]]};
export function annualCO2Tax(co2,year){let from=0,total=0;for(const [to,rate] of CO2_ANNUAL[yearOf(year)]){const units=Math.max(0,Math.min(co2,to)-from);total+=units*rate;from=to;if(co2<=to)break;}return total;}
export const pollutantCategory=s=>s.engine==='Électrique'?'E':s.engine==='Diesel'?'Autres':'1';
export function pollutantAnnual(cat,year,month){if(year<2026)year=2026;if(year===2026)return month<=2?{E:0,'1':100,Autres:500}[cat]:{E:0,'1':130,Autres:650}[cat];return {E:0,'1':160,Autres:800}[cat];}
// ---------- Plafond d’amortissement (véhicules de tourisme, WLTP) ----------
export function depreciationCap(co2){if(co2<20)return 30000;if(co2<50)return 20300;if(co2<=160)return 18300;return 9900;}
// ---------- Avantage en nature (mise à disposition à compter du 01/02/2025) ----------
export const AEN={rates:{purchase:{base:.15,fuel:.20},lease:{base:.50,fuel:.67}},ev:{rate:.70,cap:{2026:4641.60}}};
export function aenAnnual({mode,priceTTC,annualLeaseCost,fuelPaid,engine,ecoScore,year}){
 const fuel=fuelPaid&&engine!=='Électrique';
 const base=mode==='achat'?priceTTC*(fuel?AEN.rates.purchase.fuel:AEN.rates.purchase.base):annualLeaseCost*(fuel?AEN.rates.lease.fuel:AEN.rates.lease.base);
 let abatement=0,note='';
 if(engine==='Électrique'&&ecoScore==='Oui'){if(year>2027)note='Abattement de 70 % prévu jusqu’au 31/12/2027 : non appliqué au-delà.';else{const cap=AEN.ev.cap[year]??AEN.ev.cap[2026];abatement=Math.min(base*AEN.ev.rate,cap);if(!AEN.ev.cap[year])note='Plafond '+year+' non publié : plafond 2026 repris.';}}
 return {base,abatement,value:Math.max(0,base-abatement),note};
}
// ---------- Simulation ----------
export const ENGINES=['Essence','Diesel','Hybride','Hybride rechargeable','Électrique'];
export const MODES=[['achat','Achat'],['lld','LLD'],['cb','Crédit-bail']];
const n=v=>v===''||v===null||v===undefined?NaN:Number(v);
export function monthsFrom(start,count){const [y,m]=start.split('-').map(Number);return Array.from({length:count},(_,i)=>{const t=(m-1)+i;return {year:y+Math.floor(t/12),month:t%12+1};});}
export function simulate(s,c,mode){
 const missing=[],need=(v,label)=>{if(!Number.isFinite(v))missing.push(label);return v;};
 const VP=s.category!=='VU',N=Number(c.months),tva=1.2;
 const priceHT=need(n(s.priceHT),'Prix d’achat HT'),co2=VP?need(n(s.co2),'CO₂ WLTP'):n(s.co2)||0,km=need(n(c.kmYear),'Kilométrage annuel');
 const conso=need(n(s.consumption),'Consommation'),energyPrice=need(n(s.energyPrice),'Prix de l’énergie TTC'),upkeep=need(n(s.maintenanceHT),'Entretien HT / an'),insurance=need(n(s.insurance),'Assurance / an'),resalePct=need(n(s.resalePct),'Valeur de revente / résiduelle (%)');
 if(VP&&!Number.isFinite(n(s.mass)))missing.push('Masse en ordre de marche');
 if(mode==='lld')need(n(s.lldRentHT),'Loyer LLD HT / mois');
 if(mode==='cb')need(n(s.cbRentHT),'Loyer crédit-bail HT / mois');
 if(!['achat','lld','cb'].includes(mode))missing.push('Mode de financement');
 if(missing.length)return {ok:false,missing};
 const notes=[],warnings=[];
 const priceTTC=priceHT*tva,price=VP?priceTTC:priceHT; // coût supporté (TVA non récupérable sur un VP)
 const resale=price*resalePct/100,start=c.start,months=monthsFrom(start,N),startYear=Number(start.slice(0,4));
 if(months.some(m=>m.year>2027))warnings.push('Barèmes au-delà de 2027 non publiés : derniers barèmes connus (2027) reconduits.');
 const lines={};const add=(k,v)=>{lines[k]=(lines[k]||0)+v;};
 // Fiscalité à l’immatriculation (acquittée par le loueur en LLD : souvent refacturée dans le loyer)
 let mCO2=0,mW={amount:0,note:''};
 if(VP){mCO2=s.engine==='Électrique'?0:malusCO2(co2,startYear);mW=malusWeight({...s,mass:n(s.mass)},start);const cap=malusMax(startYear);if(mCO2+mW.amount>cap){mW.amount=Math.max(0,cap-mCO2);notes.push('Cumul malus CO₂ + poids plafonné à '+cap+' €.');}if(mW.note)notes.push(mW.note);}
 else notes.push('Véhicule utilitaire : malus, taxes annuelles ex-TVS et plafond d’amortissement non appliqués (hors pick-up et utilitaires affectés au transport de personnes, à vérifier).');
 const malusInRent=mode==='lld'&&s.lldMalusIncluded!=='Non';
 if(!malusInRent){add('malusCO2',mCO2);add('malusPoids',mW.amount);}else if(mCO2+mW.amount)notes.push('LLD : malus ('+Math.round(mCO2+mW.amount)+' €) supposé inclus dans le loyer.');
 // Énergie, entretien, assurance, taxes annuelles : mois par mois
 const cat=pollutantCategory(s),fuelRate=s.engine==='Électrique'?1:(VP?0.8:1);let tvaEnergy=0;
 for(const {year,month} of months){
  const energyTTC=km/12*conso/100*energyPrice;add('energie',energyTTC);tvaEnergy+=energyTTC/tva*0.2*fuelRate;
  if(!(mode==='lld'&&s.lldMaintenanceIncluded==='Oui'))add('entretien',upkeep/12*(VP?tva:1));
  if(!(mode==='lld'&&s.lldInsuranceIncluded==='Oui'))add('assurance',insurance/12);
  if(VP){add('taxeCO2',(s.engine==='Électrique'?0:annualCO2Tax(co2,year))/12);add('taxePolluants',pollutantAnnual(cat,year,month)/12);}
 }
 add('tvaRecuperee',-tvaEnergy);
 if(!VP)notes.push('TVA récupérable à 100 % sur le véhicule, les loyers, l’entretien et l’énergie : coûts retenus hors taxe.');
 else notes.push('Véhicule de tourisme : TVA non récupérable sur le prix, les loyers et l’entretien ; TVA sur l’énergie récupérable à '+(fuelRate*100)+' %.');
 // Financement
 const cap=VP?depreciationCap(co2):Infinity,ratioND=VP&&priceTTC>cap?(priceTTC-cap)/priceTTC:0;let deductibleFinance=0,reintegration=0,interest=0;
 if(mode==='achat'){
  const rate=n(s.loanRate)||0;let payment=0;
  if(rate>0){const r=rate/100/12;payment=price*r/(1-Math.pow(1+r,-N));interest=payment*N-price;}
  add('financement',price-resale+interest);
  const depreciation=price-resale;reintegration=depreciation*ratioND;deductibleFinance=depreciation-reintegration+interest;
  notes.push(rate>0?`Crédit sur ${N} mois à ${rate} % : ${Math.round(interest)} € d’intérêts.`:'Achat comptant (taux de crédit à 0).');
 }else{
  const rentHT=mode==='lld'?n(s.lldRentHT):n(s.cbRentHT),rent=rentHT*(VP?tva:1);let total=rent*N;
  if(mode==='cb'&&s.cbBuyOption==='Oui'){const option=(n(s.cbOptionHT)||0)*(VP?tva:1);total+=option-resale;notes.push('Option d’achat levée puis véhicule revendu à sa valeur estimée.');}
  add('financement',total);
  const lessorDepreciation=Math.max(0,priceTTC-priceTTC*resalePct/100);reintegration=VP?lessorDepreciation*ratioND:0;deductibleFinance=Math.max(0,total-reintegration);
  if(VP&&reintegration)notes.push('Réintégration estimée : amortissement du bailleur × part du prix au-delà du plafond. Le montant exact figure sur l’attestation annuelle du loueur.');
 }
 if(VP)notes.push(`Plafond d’amortissement déductible : ${cap.toLocaleString('fr-FR')} € (CO₂ ${co2} g/km)`+(ratioND?` ; ${Math.round(ratioND*100)} % de l’amortissement est réintégré.`:' ; aucune réintégration.'));
 // Impôt sur les sociétés
 const isRate=(n(c.isRate)||0)/100;
 const deductible=deductibleFinance+(lines.energie||0)+(lines.tvaRecuperee||0)+(lines.entretien||0)+(lines.assurance||0);
 const isSaving=-deductible*isRate;
 if(isRate)notes.push('Taxes annuelles et malus traités comme non déductibles (hypothèse prudente, à confirmer avec votre expert-comptable).');
 const beforeTax=Object.values(lines).reduce((a,b)=>a+b,0),afterTax=beforeTax+isSaving;
 // Avantage en nature
 let aen=null;
 if(c.companyCar==='Oui'){
  const annualLease=mode==='achat'?0:((mode==='lld'?n(s.lldRentHT):n(s.cbRentHT))*tva*12+(s.lldMaintenanceIncluded==='Oui'&&mode==='lld'?0:upkeep*tva)+(s.lldInsuranceIncluded==='Oui'&&mode==='lld'?0:insurance));
  const per=[...new Set(months.map(m=>m.year))].map(y=>{const share=months.filter(m=>m.year===y).length/12;const a=aenAnnual({mode:mode==='achat'?'achat':'location',priceTTC,annualLeaseCost:annualLease,fuelPaid:c.fuelPaid==='Oui',engine:s.engine,ecoScore:s.ecoScore,year:y});return {year:y,annual:a.value,amount:a.value*share,note:a.note};});
  const total=per.reduce((a,p)=>a+p.amount,0),chargeRate=n(c.employerRate);
  aen={perYear:per,total,employerCharges:Number.isFinite(chargeRate)?total*chargeRate/100:null};
  if(s.engine==='Électrique'&&s.ecoScore!=='Oui')notes.push('Électrique non éco-scoré : pas d’abattement de 70 % sur l’avantage en nature.');
 }
 return {ok:true,mode,lines,beforeTax,isSaving,afterTax,reintegration,deductible,perMonth:afterTax/N,perKm:afterTax/(km*N/12),aen,notes,warnings,malus:{co2:mCO2,weight:mW.amount}};
}
export function compare(scenarios,c){return scenarios.map(s=>({scenario:s,results:Object.fromEntries(MODES.map(([k])=>[k,simulate(s,c,k)]))}));}
