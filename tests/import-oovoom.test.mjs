import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRows,prepareImport} from '../import-oovoom.mjs';
const row={"Plaque d'immatriculation":'AB-123-CD','Carburant (P3)':'GAZOLE','Statut opérationnel':'En conduite','Relevé kilométrique':'','Prénom du conducteur':'Alex','Nom du conducteur':'Exemple','Email du conducteur':'alex@example.test','Matricule du conducteur':'42',Site:'Site test',Marque:'Marque','Modèle':'Modèle','Numéro de série':'VIN-TEST','Genre fiscal (J1)':'CTTE',"Taux d'émission CO2 (g/km)":'123','Dernier commentaire':'note; suite',"Année de fabrication (B)":'31'};
const empty=()=>({revision:0,vehicles:[],drivers:[],maintenance:[],expenses:[],incidents:[]});
test('Oovoom : cellules citées et colonnes finales omises',()=>{
 const parsed=parseRows('\ufeffPlaque d\'immatriculation;Dernier commentaire;Accessoire\r\nAB-123-CD;"note; suite"\r\n');
 assert.equal(parsed[0]['Dernier commentaire'],'note; suite');assert.equal(parsed[0].Accessoire,'');
});
test('Oovoom : inconnus conservés, source intacte et réimport sans doublon',()=>{
 const first=prepareImport([row],empty(),'test.csv');const v=first.next.vehicles[0];
 assert.equal(v.km,null);assert.equal(v.firstRegistration,'');assert.equal(v.energy,'Diesel');assert.equal(v.sourceRaw['Dernier commentaire'],'note; suite');assert.equal(first.next.drivers.length,1);assert.equal(first.next.sites.length,1);
 const second=prepareImport([row],first.next,'test.csv');assert.equal(second.report.updated,1);assert.equal(second.report.added,0);assert.equal(second.next.vehicles[0].id,v.id);assert.equal(second.next.drivers.length,1);
});
test('Oovoom : doublon normalisé rejeté et conducteur partagé conservé',()=>{
 assert.throws(()=>prepareImport([row,{...row,"Plaque d'immatriculation":'ab123cd'}],empty(),'test.csv'),/double/);
 const {next}=prepareImport([row,{...row,"Plaque d'immatriculation":'EF-456-GH','Statut opérationnel':'Archivé'}],empty(),'test.csv');
 assert.equal(next.drivers.length,1);assert.equal(next.vehicles[0].driverId,next.vehicles[1].driverId);assert.equal(next.vehicles[1].status,'Archivé');
});
