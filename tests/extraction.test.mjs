import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractDocument} from '../public/extraction.js';
test('Facture : champs issus de libellés explicites',()=>{const d=extractDocument('FACTURE N° FA-2026-17\nFournisseur : Garage Exemple\nDate de facture : 02/10/2026\nVéhicule AB-123-CD\nTotal HT : 100,00\nTotal TTC : 120,00 EUR');assert.equal(d.kind,'Facture');assert.equal(d.fields.reference,'FA-2026-17');assert.equal(d.fields.amount,120);assert.equal(d.fields.date,'2026-10-02');assert.equal(d.fields.plate,'AB-123-CD');});
test('Plusieurs totaux : champ laissé vide, sans choisir arbitrairement',()=>{const d=extractDocument('FACTURE\nTotal TTC 120,00\nTotal TTC 200,00');assert.equal(d.fields.amount,'');assert.ok(d.warnings.length);});
test('PV : référence et échéance, sans désignation inférée',()=>{const d=extractDocument('AVIS DE CONTRAVENTION\nNuméro de l’avis : 1234567890\nDate de l’avis : 02/10/2026\nDate limite : 16/11/2026');assert.equal(d.kind,'PV');assert.equal(d.fields.noticeNumber,'1234567890');assert.equal(d.fields.deadline,'2026-11-16');assert.equal(d.fields.amount,'');assert.equal(d.fields.driverId,undefined);});

test('Date portée après le numéro de facture, distincte de l’entrée atelier et de l’échéance',()=>{
 const r=extractDocument('Facture n° TEST-42 du 24/06/2026\nDate entrée atelier : 23/06/2026\nÉchéance : 24/07/2026\nTotal TTC : 728,00 EUR');
 assert.equal(r.fields.date,'2026-06-24');assert.equal(r.fields.deadline,'2026-07-24');assert.equal(r.fields.reference,'TEST-42');
});
