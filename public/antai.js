// Règles ANTAI partagées entre le serveur et le navigateur (aucun appel réseau ici).
// Sources vérifiées le 15/12/2026 :
//  - Barème et délais : https://www.amendes.gouv.fr/fr/tai/faq et https://www.antai.gouv.fr/en/payment/
//  - Désignation (art. L121-6 du Code de la route, 45 jours) : https://www.antai.gouv.fr/en/designations/
//  - Canaux gestionnaires de flotte : https://www.antai.gouv.fr/en/fleet-manager/
export const ANTAI_LINKS={
 espace:'https://entreprises.antai.gouv.fr/',
 designationIndividuelle:'https://www.antai.gouv.fr/',
 paiement:'https://www.amendes.gouv.fr/tai',
 gestionnaire:'https://www.antai.gouv.fr/en/fleet-manager/',
 bareme:'https://www.amendes.gouv.fr/fr/tai/faq'
};
// Montants forfaitaires par classe : minorée / forfaitaire / majorée (null = pas de minoration).
export const FINE_CLASSES={
 '1':{minoree:null,forfaitaire:11,majoree:33},
 '2':{minoree:22,forfaitaire:35,majoree:75},
 '3':{minoree:45,forfaitaire:68,majoree:180},
 '4':{minoree:90,forfaitaire:135,majoree:375},
 '5':{minoree:null,forfaitaire:200,majoree:450}
};
// Amende de non-désignation encourue par la personne morale (contravention de 4e classe × 5).
export const NON_DESIGNATION={minoree:450,forfaitaire:675,majoree:1875};
export const DESIGNATION_DAYS=45;
// Matériels tractés : bases vie mobiles, roulottes de chantier, remorques.
export const EQUIPMENT_TYPES=['BVM','Roulotte de chantier','Remorque'];
export const isEquipment=v=>EQUIPMENT_TYPES.includes(v?.equipmentType);
export function detectEquipmentType(v){const t=String(v?.model||'');if(/base\s*vie|\bbvm\b/i.test(t))return 'BVM';if(/roulotte/i.test(t))return 'Roulotte de chantier';if(/remorque|\bsrem\b|\brem\b/i.test(t))return 'Remorque';return '';}
export const TRACTION=['Client locataire','Transporteur mandaté par le client','Transporteur mandaté par Dron','Dron (moyens propres)'];
// Montant refacturé par défaut : amende payée + frais de gestion prévus aux conditions générales.
export const rebillDefault=(paid,fee)=>Math.round(((Number(paid)||0)+(Number(fee)||0))*100)/100;
const DAY=86400000;
export const addDays=(iso,n)=>{if(!iso)return '';const d=new Date(iso.slice(0,10)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
export const daysBetween=(from,to)=>Math.round((Date.parse(to.slice(0,10)+'T12:00:00Z')-Date.parse(from.slice(0,10)+'T12:00:00Z'))/DAY);
export const todayParis=()=>new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris'}).format(new Date());

// Échéance légale de désignation : 45 jours à compter de la date d'envoi portée sur l'avis.
// La date limite saisie depuis l'avis reste prioritaire si elle est plus proche.
export function designationDeadline(fine){
 const legal=addDays(fine.noticeDate,DESIGNATION_DAYS);
 if(fine.deadline&&(!legal||fine.deadline<legal))return fine.deadline;
 return legal||fine.deadline||'';
}
// Calendrier de paiement (paiement électronique = +15 jours, art. D45-9 CPP).
export function paymentSchedule(fine){
 const c=FINE_CLASSES[fine.offenseClass];if(!c||!fine.noticeDate)return null;
 const minoration=c.minoree!==null&&fine.minoration!=='Non';
 const steps=[];
 if(minoration)steps.push({label:'Minorée',amount:c.minoree,until:addDays(fine.noticeDate,15),untilElectronic:addDays(fine.noticeDate,30)});
 steps.push({label:'Forfaitaire',amount:c.forfaitaire,until:addDays(fine.noticeDate,45),untilElectronic:addDays(fine.noticeDate,60)});
 steps.push({label:'Majorée',amount:c.majoree,until:null,untilElectronic:null});
 return steps;
}
// Montant dû à une date, en supposant un paiement électronique.
export function amountDue(fine,on=todayParis()){
 const steps=paymentSchedule(fine);
 if(!steps)return fine.amount??null;
 return (steps.find(s=>!s.untilElectronic||on<=s.untilElectronic)||steps.at(-1));
}
const overlaps=(start,end,at)=>start&&at>=start&&(!end||at<=end);
// Propositions de personnes à désigner. Une proposition n'est jamais une preuve : elle doit être confirmée.
export function suggestDesignees(state,fine,poolReservations=[]){
 const at=fine.offenseAt,out=[];if(!at||!fine.vehicleId)return out;
 const driverByEmail=email=>state.drivers.find(d=>d.email&&email&&d.email.toLowerCase()===String(email).toLowerCase());
 for(const r of state.rentals||[])if(r.vehicleId===fine.vehicleId&&r.status!=='Annulée'&&overlaps(r.start,r.end||null,at)){
  const period=`${r.contractRef||''} du ${r.start.replace('T',' ')} au ${(r.end||'en cours').replace('T',' ')}`.trim();
  const transport=r.transportStart&&overlaps(r.transportStart,r.transportEnd||null,at);
  if(r.traction==='Transporteur mandaté par Dron'&&r.transporterName&&(transport||!r.transportStart))out.push({kind:'Transporteur',rentalId:r.id,label:r.transporterName,source:`Transport mandaté par Dron · location ${period}${transport?' · pendant le créneau de transport':''}`,strength:transport?'Forte':'Moyenne'});
  out.push({kind:'Client locataire',rentalId:r.id,label:r.clientName,source:`Location client ${period}${r.traction==='Transporteur mandaté par le client'?' · transport organisé par le client':''}`,strength:'Forte'});
 }
 for(const r of poolReservations)if(r.vehicleId===fine.vehicleId&&r.departure?.at&&overlaps(r.departure.at,r.return?.at||null,at)){
  const d=driverByEmail(r.requesterEmail)||state.drivers.find(d=>d.name===r.requester);
  out.push({kind:'Conducteur salarié',driverId:d?.id||'',label:r.requester,source:`Pool : départ ${r.departure.at.replace('T',' ')}${r.return?.at?' · retour '+r.return.at.replace('T',' '):' · retour non saisi'}`,strength:'Forte',missingDriver:!d});
 }
 for(const r of state.reservations||[])if(r.vehicleId===fine.vehicleId&&['Confirmée','En cours','Terminée'].includes(r.status)&&overlaps(r.start,r.end,at))
  out.push({kind:'Conducteur salarié',driverId:r.driverId||'',label:state.drivers.find(d=>d.id===r.driverId)?.name||r.requester,source:`Réservation ${r.start.replace('T',' ')} → ${r.end.replace('T',' ')}`,strength:'Moyenne',missingDriver:!r.driverId});
 for(const k of state.keys||[])if(k.vehicleId===fine.vehicleId&&k.driverId&&overlaps(k.start,k.end||null,at))
  out.push({kind:'Conducteur salarié',driverId:k.driverId,label:state.drivers.find(d=>d.id===k.driverId)?.name||'',source:`Clés ${k.keyReference} remises le ${k.start.replace('T',' ')}`,strength:'Moyenne'});
 const v=state.vehicles.find(v=>v.id===fine.vehicleId);
 if(v?.driverId)out.push({kind:'Conducteur salarié',driverId:v.driverId,label:state.drivers.find(d=>d.id===v.driverId)?.name||'',source:'Affectation actuelle du véhicule (ne prouve pas la conduite au moment des faits)',strength:'Faible'});
 const seen=new Set();return out.filter(c=>{const key=c.kind+(c.rentalId||c.driverId||c.label);if(seen.has(key))return false;seen.add(key);return true;});
}
// Identité de la personne désignée telle qu'attendue par l'ANTAI.
export function designee(state,fine){
 if(fine.designeeType==='Transporteur'){
  const r=(state.rentals||[]).find(r=>r.id===fine.rentalId);if(!r)return {type:'Transporteur',missing:['Location et transporteur']};
  const id={type:'Personne morale (transporteur)',raisonSociale:r.transporterName,siret:r.transporterSiret||'',adresse:r.transporterAddress,codePostal:r.transporterPostalCode,ville:r.transporterCity,pays:'France'};
  id.missing=[['raisonSociale','Raison sociale du transporteur'],['adresse','Adresse du transporteur'],['codePostal','Code postal du transporteur'],['ville','Ville du transporteur']].filter(([k])=>!id[k]).map(([,l])=>l);return id;
 }
 if(fine.designeeType==='Client locataire'){
  const r=(state.rentals||[]).find(r=>r.id===fine.rentalId);if(!r)return {type:'Client locataire',missing:['Location client']};
  if(r.clientType==='Société'){
   const id={type:'Personne morale locataire',raisonSociale:r.clientName,siret:r.siret||'',adresse:r.address,codePostal:r.postalCode,ville:r.city,pays:r.country||'France'};
   id.missing=[['raisonSociale','Raison sociale'],['adresse','Adresse'],['codePostal','Code postal'],['ville','Ville']].filter(([k])=>!id[k]).map(([,l])=>l);return id;
  }
  const id={type:'Locataire particulier',nom:r.lastName,prenom:r.firstName,dateNaissance:r.birthDate,lieuNaissance:r.birthPlace||'',adresse:r.address,codePostal:r.postalCode,ville:r.city,pays:r.country||'France',permis:r.licenseNumber,paysPermis:r.licenseCountry||'France'};
  id.missing=[['nom','Nom'],['prenom','Prénom'],['dateNaissance','Date de naissance'],['adresse','Adresse'],['codePostal','Code postal'],['ville','Ville'],['permis','Numéro de permis']].filter(([k])=>!id[k]).map(([,l])=>l);return id;
 }
 const d=state.drivers.find(d=>d.id===fine.driverId);if(!d)return {type:'Conducteur salarié',missing:['Conducteur']};
 const id={type:'Conducteur salarié',nom:d.lastName,prenom:d.firstName,dateNaissance:d.birthDate,lieuNaissance:d.birthPlace||'',adresse:d.address,codePostal:d.postalCode||'',ville:d.city||'',pays:d.country||'France',permis:d.licenseNumber,paysPermis:d.licenseCountry||'France'};
 id.missing=[['nom','Nom'],['prenom','Prénom'],['dateNaissance','Date de naissance'],['adresse','Adresse'],['permis','Numéro de permis']].filter(([k])=>!id[k]).map(([,l])=>l);return id;
}
export const DESIGNATION_COLUMNS=[['noticeNumber','Numéro de l’avis'],['noticeDate','Date de l’avis'],['plate','Immatriculation'],['offenseAt','Date et heure des faits'],['type','Type de personne désignée'],['nom','Nom / raison sociale'],['prenom','Prénom'],['dateNaissance','Date de naissance'],['lieuNaissance','Lieu de naissance'],['adresse','Adresse'],['codePostal','Code postal'],['ville','Ville'],['pays','Pays'],['permis','N° de permis'],['paysPermis','Pays de délivrance'],['siret','SIRET'],['deadline','Échéance de désignation']];
export function designationRows(state,fines){
 return fines.map(f=>{const id=designee(state,f),v=state.vehicles.find(v=>v.id===f.vehicleId);return {noticeNumber:f.noticeNumber,noticeDate:f.noticeDate,plate:v?.plate||'',offenseAt:(f.offenseAt||'').replace('T',' '),type:id.type,nom:id.raisonSociale||id.nom||'',prenom:id.prenom||'',dateNaissance:id.dateNaissance||'',lieuNaissance:id.lieuNaissance||'',adresse:id.adresse||'',codePostal:id.codePostal||'',ville:id.ville||'',pays:id.pays||'',permis:id.permis||'',paysPermis:id.paysPermis||'',siret:id.siret||'',deadline:designationDeadline(f),missing:id.missing||[]};});
}
export const csvCell=v=>'"'+String(v??'').replace(/^[=+@\-]/,"'$&").replaceAll('"','""')+'"';
export const designationCsv=rows=>'﻿'+[DESIGNATION_COLUMNS.map(c=>csvCell(c[1])).join(';'),...rows.map(r=>DESIGNATION_COLUMNS.map(([k])=>csvCell(r[k])).join(';'))].join('\r\n');
// Contrôles métier appliqués à l'enregistrement d'un PV (appelés par validateModules).
export function checkFine(data,row){
 const readyStatuses=['Dossier prêt','Envoi en cours','Dépôt effectué'];
 const designationNeeded=row.designationRequired!=='Non';
 if(designationNeeded&&(readyStatuses.includes(row.status)||(row.status==='Clos'&&row.paymentStatus!=='Payé'))){
  if(['Client locataire','Transporteur'].includes(row.designeeType)){if(!row.rentalId)throw Error('Choisissez la location client correspondant aux faits.');}
  else if(!row.driverId)throw Error('Vérifiez et confirmez le conducteur au moment des faits.');
  if(row.driverConfirmed!=='Oui')throw Error('Vérifiez et confirmez le conducteur au moment des faits.');
  const id=designee(data,row);if(id.missing?.length)throw Error('Identité incomplète pour la désignation : '+id.missing.join(', ')+'.');
 }
 if(['Client locataire','Transporteur'].includes(row.designeeType)&&row.rentalId){const r=(data.rentals||[]).find(r=>r.id===row.rentalId);if(!r)throw Error('Location client introuvable.');if(r.vehicleId!==row.vehicleId)throw Error('La location choisie concerne un autre véhicule.');}
 if(['Dépôt effectué'].includes(row.status)||(row.status==='Clos'&&designationNeeded&&row.paymentStatus!=='Payé')){
  if(!row.receipt||!row.submittedAt||row.channel==='À définir'||!row.channel)throw Error('Le dépôt nécessite une date, un canal, une référence de confirmation et un justificatif (accusé ANTAI).');
  if(row.channel!=='Convention ANTAI (automatique)'&&!row.receiptDocumentId)throw Error('Joignez le justificatif de dépôt (capture ou accusé ANTAI).');
 }
 if(row.paymentStatus==='Payé'&&(!row.paidAt||typeof row.paidAmount!=='number'||!row.paymentReference))throw Error('Un paiement exige une date, un montant et une référence de transaction.');
 if(row.rebillStatus&&row.rebillStatus!=='Non concerné'&&row.chargeTo==='Entreprise')throw Error('La refacturation concerne un conducteur, un client locataire ou un transporteur.');
}
