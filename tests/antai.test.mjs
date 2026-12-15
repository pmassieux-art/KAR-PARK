import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paymentSchedule,amountDue,designationDeadline,suggestDesignees,designee,designationRows,designationCsv,checkFine} from '../public/antai.js';
import {validateModules,EXTRA_COLLECTIONS} from '../public/modules.js';
const base=()=>({vehicles:[{id:'v',plate:'GX-248-LM',status:'Disponible',driverId:'d2'}],drivers:[{id:'d',name:'Camille Martin',email:'camille@dron.test',firstName:'Camille',lastName:'Martin',birthDate:'1990-01-01',address:'1 rue de Paris',postalCode:'93500',city:'Pantin',licenseNumber:'12AB34567'},{id:'d2',name:'Thomas Bernard'}],...Object.fromEntries(EXTRA_COLLECTIONS.map(k=>[k,[]]))});
const fine=(x={})=>({id:'f',vehicleId:'v',noticeNumber:'1234567890',noticeDate:'2026-12-01',offenseAt:'2026-11-28T14:30',deadline:'2027-01-15',driverConfirmed:'Non',channel:'Espace gestionnaire ANTAI',status:'À vérifier',...x});
test('Barème : minorée, forfaitaire, majorée et délais de paiement électronique',()=>{
 const s=paymentSchedule(fine({offenseClass:'4'}));assert.deepEqual(s.map(x=>x.amount),[90,135,375]);assert.equal(s[0].until,'2026-12-16');assert.equal(s[0].untilElectronic,'2026-12-31');assert.equal(s[1].untilElectronic,'2027-01-30');
 assert.equal(amountDue(fine({offenseClass:'4'}),'2027-01-05').amount,135);assert.equal(amountDue(fine({offenseClass:'4'}),'2027-02-05').amount,375);
 assert.deepEqual(paymentSchedule(fine({offenseClass:'1'})).map(x=>x.amount),[11,33]);assert.deepEqual(paymentSchedule(fine({offenseClass:'4',minoration:'Non'})).map(x=>x.amount),[135,375]);
 assert.equal(paymentSchedule(fine()),null);
});
test('Désignation : 45 jours après l’avis, date de l’avis prioritaire si plus proche',()=>{assert.equal(designationDeadline(fine({deadline:''})),'2027-01-15');assert.equal(designationDeadline(fine({deadline:'2027-01-10'})),'2027-01-10');});
test('Propositions : location client, Pool, clés et affectation faible',()=>{
 const s=base();s.rentals=[{id:'r',vehicleId:'v',contractRef:'BL-42',clientType:'Société',clientName:'BTP Durand',address:'2 av. X',postalCode:'75001',city:'Paris',start:'2026-11-27T08:00',end:'2026-11-29T18:00',status:'Restituée'}];
 s.keys=[{id:'k',vehicleId:'v',driverId:'d',keyReference:'K1',start:'2026-11-28T07:00',end:'2026-11-28T19:00',status:'Restituée'}];
 const pool=[{vehicleId:'v',requester:'Camille Martin',requesterEmail:'camille@dron.test',departure:{at:'2026-11-28T13:00'},return:{at:'2026-11-28T16:00'}},{vehicleId:'v',requester:'Autre',departure:{at:'2026-11-29T13:00'},return:{at:'2026-11-29T16:00'}}];
 const out=suggestDesignees(s,fine(),pool);
 assert.equal(out[0].kind,'Client locataire');assert.equal(out[0].rentalId,'r');
 assert.ok(out.some(o=>o.driverId==='d'&&o.strength==='Forte'));assert.ok(!out.some(o=>o.label==='Autre'));
 assert.equal(out.at(-1).strength,'Faible');assert.equal(out.filter(o=>o.driverId==='d').length,1);
});
test('Identité : salarié, société locataire et particulier locataire',()=>{
 const s=base();assert.deepEqual(designee(s,fine({driverId:'d'})).missing,[]);assert.ok(designee(s,fine({driverId:'d2'})).missing.includes('Numéro de permis'));
 s.rentals=[{id:'r',vehicleId:'v',clientType:'Société',clientName:'BTP Durand',siret:'12345678901234',address:'2 av. X',postalCode:'75001',city:'Paris'},{id:'p',vehicleId:'v',clientType:'Particulier',clientName:'Léa Roux',address:'3 rue Y',postalCode:'69001',city:'Lyon'}];
 const soc=designee(s,fine({designeeType:'Client locataire',rentalId:'r'}));assert.equal(soc.type,'Personne morale locataire');assert.deepEqual(soc.missing,[]);
 assert.ok(designee(s,fine({designeeType:'Client locataire',rentalId:'p'})).missing.includes('Numéro de permis'));
 const csv=designationCsv(designationRows(s,[fine({designeeType:'Client locataire',rentalId:'r'})]));assert.match(csv,/BTP Durand/);assert.match(csv,/GX-248-LM/);assert.ok(csv.startsWith('﻿'));
});
test('Règles : dossier prêt complet, dépôt justifié, paiement tracé, location du bon véhicule',()=>{
 const s=base();s.fines=[fine({driverId:'d2',driverConfirmed:'Oui',status:'Dossier prêt'})];assert.throws(()=>validateModules(s),/Identité incomplète/);
 s.fines[0].driverId='d';assert.doesNotThrow(()=>validateModules(s));
 Object.assign(s.fines[0],{status:'Dépôt effectué',submittedAt:'2026-12-05',receipt:'ANTAI-1'});assert.throws(()=>validateModules(s),/justificatif/);
 s.fines[0].channel='Convention ANTAI (automatique)';assert.doesNotThrow(()=>validateModules(s));
 s.fines[0].paymentStatus='Payé';assert.throws(()=>validateModules(s),/paiement exige/);Object.assign(s.fines[0],{paidAt:'2026-12-06',paidAmount:90,paymentReference:'TX1'});assert.doesNotThrow(()=>validateModules(s));
 s.rentals=[{id:'r',vehicleId:'autre',contractRef:'X',clientType:'Société',clientName:'A',address:'a',postalCode:'1',city:'c',start:'2026-11-28T00:00',status:'Restituée'}];s.vehicles.push({id:'autre',status:'Disponible'});
 assert.throws(()=>checkFine(s,fine({designeeType:'Client locataire',rentalId:'r'})),/autre véhicule/);
 assert.doesNotThrow(()=>checkFine(s,fine({designationRequired:'Non',paymentStatus:'Payé',paidAt:'2026-12-06',paidAmount:35,paymentReference:'TX2',status:'Payé'})));
});
