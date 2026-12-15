import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEquipmentCSV,applyEquipmentImport,typeFromText} from '../public/equipment-ui.js';
import {suggestDesignees,designee,detectEquipmentType,rebillDefault,checkFine} from '../public/antai.js';
import {validateModules,EXTRA_COLLECTIONS} from '../public/modules.js';
const base=()=>({vehicles:[{id:'b',plate:'FZ-841-ZJ',model:'ysm BASE VIE',site:'DRON',status:'Disponible',equipmentType:'BVM'},{id:'c',plate:'GF-586-PJ',model:'Peugeot 208',site:'DRON',status:'Disponible'}],drivers:[],...Object.fromEntries(EXTRA_COLLECTIONS.map(k=>[k,[]]))});
const rental=x=>({id:'r',vehicleId:'b',contractRef:'BL-7',clientType:'Société',clientName:'BTP Durand',address:'2 av. X',postalCode:'75001',city:'Paris',start:'2026-10-01T08:00',end:'2026-10-31T18:00',status:'Restituée',...x});
test('Détection et import CSV : types, doublons, mise à jour par immatriculation',()=>{
 assert.equal(detectEquipmentType({model:'ysm BASE VIE'}),'BVM');assert.equal(detectEquipmentType({model:'remorques dms'}),'Remorque');assert.equal(detectEquipmentType({model:'Peugeot 208'}),'');assert.equal(typeFromText('Roulotte de chantier'),'Roulotte de chantier');
 const {items,errors}=parseEquipmentCSV('﻿Immatriculation;Type;N° de parc;Agence\nfz-841-zj;Base vie;BVM-1;Pantin\nAB-123-CD;Remorque;REM-2;Wissous\nAB123CD;Remorque;;\nZZ-1;Camion;;\n');
 assert.equal(items.length,2);assert.equal(errors.length,2);
 const {next,created,updated}=applyEquipmentImport(base(),items,()=>'new');assert.equal(created,1);assert.equal(updated,1);
 assert.equal(next.vehicles.find(v=>v.id==='b').parkNumber,'BVM-1');assert.equal(next.vehicles.find(v=>v.id==='new').equipmentType,'Remorque');
 assert.equal(parseEquipmentCSV('Plaque,Genre\nAA-111-AA,roulotte').items[0].equipmentType,'Roulotte de chantier');
});
test('PV reçu après la fin du contrat : la location couvrant les faits reste proposée',()=>{
 const s=base();s.rentals=[rental()];const out=suggestDesignees(s,{vehicleId:'b',offenseAt:'2026-10-15T09:00'});assert.equal(out[0].kind,'Client locataire');assert.equal(out[0].rentalId,'r');
 assert.equal(suggestDesignees(s,{vehicleId:'b',offenseAt:'2026-11-05T09:00'}).length,0);
});
test('Transport mandaté par Dron : le transporteur est proposé sur le créneau de transport',()=>{
 const s=base();s.rentals=[rental({traction:'Transporteur mandaté par Dron',transporterName:'Trans Express',transporterSiret:'12345678901234',transporterAddress:'1 rue T',transporterPostalCode:'93500',transporterCity:'Pantin',transportStart:'2026-10-01T06:00',transportEnd:'2026-10-01T12:00'})];
 const during=suggestDesignees(s,{vehicleId:'b',offenseAt:'2026-10-01T09:00'});assert.equal(during[0].kind,'Transporteur');assert.equal(during[0].strength,'Forte');
 const after=suggestDesignees(s,{vehicleId:'b',offenseAt:'2026-10-10T09:00'});assert.ok(!after.some(o=>o.kind==='Transporteur'));
 const id=designee(s,{designeeType:'Transporteur',rentalId:'r'});assert.equal(id.raisonSociale,'Trans Express');assert.deepEqual(id.missing,[]);
});
test('Règles : désignation transporteur, refacturation amende + frais',()=>{
 const s=base();s.rentals=[rental({traction:'Transporteur mandaté par Dron',transporterName:'Trans Express'})];
 s.fines=[{id:'f',vehicleId:'b',noticeNumber:'9',noticeDate:'2026-11-20',offenseAt:'2026-10-01T09:00',deadline:'2027-01-04',designationRequired:'Oui',designeeType:'Transporteur',rentalId:'r',driverConfirmed:'Oui',channel:'Espace gestionnaire ANTAI',status:'Dossier prêt'}];
 assert.throws(()=>validateModules(s),/Adresse du transporteur/);Object.assign(s.rentals[0],{transporterAddress:'1 rue T',transporterPostalCode:'93500',transporterCity:'Pantin'});assert.doesNotThrow(()=>validateModules(s));
 assert.equal(rebillDefault(90,25),115);assert.equal(rebillDefault('35',''),35);
 assert.doesNotThrow(()=>checkFine(s,{...s.fines[0],status:'Payé',designationRequired:'Non',paymentStatus:'Payé',paidAt:'2026-11-25',paidAmount:90,paymentReference:'TX',chargeTo:'Transporteur',rebillStatus:'À refacturer',rebillAmount:115}));
});
