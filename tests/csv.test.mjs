import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseVehiclesCSV} from '../public/csv.js';
test('CSV Excel : BOM, accents, séparateurs, guillemets et dates françaises',()=>{
 const r=parseVehiclesCSV('\ufeffImmatriculation;Modèle;Site;Kilométrage;Énergie;Contrôle technique;Notes\r\nAA-001-BB;"Clio; société";Paris;"12 500";electrique;31/12/2027;"Note\nmultiligne"');
 assert.equal(r[0].model,'Clio; société');assert.equal(r[0].km,12500);assert.equal(r[0].energy,'Électrique');assert.equal(r[0].controlDate,'2027-12-31');assert.equal(r[0].notes,'Note\nmultiligne');
});
test('CSV : champs absents, kilométrage vide, dates et énergie invalides refusés',()=>{
 assert.throws(()=>parseVehiclesCSV('immatriculation,modele,site\nAA,Clio,Paris'),/manquante/);
 assert.throws(()=>parseVehiclesCSV('immatriculation,modele,site,km\nAA,Clio,Paris,'),/valides requis/);
 assert.throws(()=>parseVehiclesCSV('immatriculation,modele,site,km,energie\nAA,Clio,Paris,20,inconnue'),/inconnu/);
 assert.throws(()=>parseVehiclesCSV('immatriculation,modele,site,km,controletechnique\nAA,Clio,Paris,20,31/02/2026'),/date invalide/);
});
test('CSV : 500 véhicules',()=>{const data='immatriculation,modele,site,km\n'+Array.from({length:500},(_,i)=>`AA-${i},Clio,Paris,${i*100}`).join('\n');assert.equal(parseVehiclesCSV(data).length,500);});
