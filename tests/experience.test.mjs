import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GROUPS,GUIDES,getGuide,findTools,readPreferences} from '../public/experience-data.js';
import {MODULES} from '../public/modules.js';

test('Navigation simplifiée : tous les modules existants restent accessibles une seule fois',()=>{
 const ids=GROUPS.flatMap(g=>g.ids);assert.equal(new Set(ids).size,ids.length);
 for(const id of Object.keys(MODULES)){assert.ok(ids.includes(id),id);assert.ok(getGuide(id).steps.length>0,id);}
 for(const id of ['overview','vehicles','drivers','maintenance','expenses','incidents','documents','taxes','planning','costs','settings'])assert.ok(ids.includes(id),id);
});
test('Recherche d’outils : mots usuels, accents et absence de résultat',()=>{
 const nav=[['documents','Documents & scan'],['fines','PV & ANTAI'],['planning','Planning'],['vehicles','Véhicules']];
 assert.deepEqual(findTools(nav,'facture').map(n=>n[0]),['documents']);
 assert.deepEqual(findTools(nav,'DÉSIGNATION').map(n=>n[0]),['fines']);
 assert.deepEqual(findTools(nav,'calendrier').map(n=>n[0]),['planning']);
 assert.deepEqual(findTools(nav,'inexistant'),[]);assert.equal(findTools(nav,'').length,nav.length);
});
test('Aide : limites des services et étapes explicites',()=>{
 assert.match(GUIDES.fines.tip,/Aucun envoi automatique/);assert.match(GUIDES.documents.tip,/validation/);assert.match(GUIDES.summons.tip,/n’envoie pas/);
 for(const g of Object.values(GUIDES)){assert.equal(g.steps.length,3);for(const step of g.steps)assert.equal(step.length,3);}
});
test('Préférences du guide : corruption ou stockage indisponible sans blocage',()=>{
 assert.deepEqual(readPreferences({getItem:()=>'{invalid'},'x'),{visited:[],finished:[]});
 assert.deepEqual(readPreferences({getItem:()=>{throw Error('Refus');}},'x'),{visited:[],finished:[]});
 assert.deepEqual(readPreferences({getItem:()=>'{"visited":["vehicles",2],"finished":["documents"]}'},'x'),{visited:['vehicles'],finished:['documents']});
});
