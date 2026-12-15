import {test} from 'node:test';
import assert from 'node:assert/strict';
import {malusCO2,malusWeight,annualCO2Tax,pollutantAnnual,depreciationCap,aenAnnual,simulate} from '../public/tco.js';
test('Malus CO₂ : montants publiés 2026 et 2027',()=>{
 assert.equal(malusCO2(107,2026),0);assert.equal(malusCO2(108,2026),50);assert.equal(malusCO2(130,2026),983);assert.equal(malusCO2(150,2026),4279);assert.equal(malusCO2(191,2026),79911);assert.equal(malusCO2(192,2026),80000);
 assert.equal(malusCO2(103,2027),50);assert.equal(malusCO2(130,2027),1504);assert.equal(malusCO2(150,2027),5715);assert.equal(malusCO2(189,2027),89244);assert.equal(malusCO2(190,2027),90000);
 assert.equal(malusCO2(130,2029),1504,'année non publiée : 2027 reconduit');
});
test('Taxes annuelles : 130 g/km = 683 € en 2026, 932 € en 2027 ; polluants',()=>{
 assert.equal(annualCO2Tax(130,2026),683);assert.equal(annualCO2Tax(130,2027),932);assert.equal(annualCO2Tax(120,2026),383);assert.equal(annualCO2Tax(0,2027),0);
 assert.equal(pollutantAnnual('Autres',2026,2),500);assert.equal(pollutantAnnual('Autres',2026,3),650);assert.equal(pollutantAnnual('1',2027,6),160);assert.equal(pollutantAnnual('E',2027,6),0);
});
test('Malus au poids : tranches et abattements',()=>{
 assert.equal(malusWeight({category:'VP',engine:'Essence',mass:1499},'2026-03').amount,0);
 assert.equal(malusWeight({category:'VP',engine:'Essence',mass:1800},'2026-03').amount,200*10+100*15+20);
 assert.equal(malusWeight({category:'VP',engine:'Hybride',mass:1600},'2026-03').amount,10);
 assert.equal(malusWeight({category:'VP',engine:'Électrique',mass:2300,ecoScore:'Non'},'2026-05').amount,0);
 assert.equal(malusWeight({category:'VP',engine:'Électrique',mass:2300,ecoScore:'Non'},'2026-08').amount,200*10+1*15,'2300 kg - 600 kg = 1700 kg');
 assert.equal(malusWeight({category:'VP',engine:'Électrique',mass:2300,ecoScore:'Oui'},'2026-08').amount,0);
 assert.equal(malusWeight({category:'VU',engine:'Diesel',mass:2300},'2026-08').amount,0);
});
test('Plafonds d’amortissement et avantage en nature',()=>{
 assert.equal(depreciationCap(0),30000);assert.equal(depreciationCap(30),20300);assert.equal(depreciationCap(130),18300);assert.equal(depreciationCap(161),9900);
 assert.equal(aenAnnual({mode:'achat',priceTTC:40000,fuelPaid:false,engine:'Essence',year:2026}).value,6000);
 assert.equal(aenAnnual({mode:'location',annualLeaseCost:9600,fuelPaid:false,engine:'Électrique',ecoScore:'Oui',year:2026}).value,1440);
 const ev=aenAnnual({mode:'achat',priceTTC:44000,fuelPaid:true,engine:'Électrique',ecoScore:'Oui',year:2026});assert.equal(ev.base,6600);assert.ok(Math.abs(ev.value-1980)<0.01);
});
const base={category:'VP',engine:'Diesel',co2:'130',mass:'1450',priceHT:'28000',resalePct:'40',consumption:'5',energyPrice:'1.8',maintenanceHT:'900',insurance:'1000',lldRentHT:'500',cbRentHT:'480',cbOptionHT:'9000',loanRate:'0',lldMaintenanceIncluded:'Oui',lldInsuranceIncluded:'Non',lldMalusIncluded:'Oui',cbBuyOption:'Non'};
const common={months:'48',start:'2026-03',kmYear:'20000',isRate:'25',companyCar:'Oui',fuelPaid:'Non',employerRate:''};
test('Simulation : données manquantes signalées, sans invention',()=>{const r=simulate({...base,priceHT:'',consumption:''},common,'achat');assert.equal(r.ok,false);assert.ok(r.missing.includes('Prix d’achat HT'));assert.ok(r.missing.includes('Consommation'));});
test('Simulation achat VP : réintégration, TVA énergie 80 %, IS',()=>{
 const r=simulate(base,common,'achat');assert.ok(r.ok);
 const price=28000*1.2,dep=price*0.6;assert.ok(Math.abs(r.lines.financement-dep)<1e-6);
 assert.ok(Math.abs(r.reintegration-dep*(price-18300)/price)<1e-6);
 assert.equal(r.lines.malusCO2,983);
 const energy=20000/12*5/100*1.8*48;assert.ok(Math.abs(r.lines.energie-energy)<1e-6);assert.ok(Math.abs(r.lines.tvaRecuperee+energy/1.2*0.2*0.8)<1e-6);
 assert.ok(r.afterTax<r.beforeTax);assert.ok(r.aen.total>0);
});
test('Simulation VU et LLD : TVA récupérable, pas de malus ni réintégration',()=>{
 const r=simulate({...base,category:'VU'},common,'lld');assert.ok(r.ok);assert.equal(r.reintegration,0);assert.equal(r.lines.malusCO2||0,0);assert.ok(Math.abs(r.lines.financement-500*48)<1e-6);assert.equal(r.lines.taxeCO2,undefined);
 const vp=simulate(base,common,'lld');assert.equal(vp.lines.malusCO2,undefined,'malus inclus au loyer');assert.ok(vp.reintegration>0);assert.equal(vp.lines.entretien,undefined);
});
