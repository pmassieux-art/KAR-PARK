import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {modelKey,setPhotoCatalog,modelPhoto,photoSummary,vehicleThumbnail,vehiclePhotoFigure} from '../public/photos.js';

test('Photos : correspondance exacte du modèle et exclusion des images non vérifiées',()=>{
 const photo={file:'1234567890abcdef1234.jpg',modelTitle:'Citroën C4',author:'Auteur',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',source:'https://commons.wikimedia.org/wiki/File:Example.jpg'};
 setPhotoCatalog({models:{CITROENC4:{status:'verified',photo},CITROENC5:{status:'candidate',photo}}});
 assert.equal(modelKey('Citroën C4'),'CITROENC4');
 assert.equal(modelPhoto({model:'citroen C4'}),photo);
 assert.equal(modelPhoto({model:'Citroën C4 X'}),null);
 assert.equal(modelPhoto({model:'Citroën C5'}),null);
 assert.equal(modelPhoto({model:'Modèle non renseigné'}),null);
 assert.deepEqual(photoSummary([{model:'Citroën C4'},{model:'citroen C4'},{model:'Citroën C5'}]),{available:2,missing:1,total:3});
 const escape=s=>String(s??'').replaceAll('<','&lt;').replaceAll('"','&quot;');
 const thumbnail=vehicleThumbnail({model:'Citroën C4',id:'test'},escape,()=>'<svg/>');
 assert.match(thumbnail,/\/api\/model-photos\/1234567890abcdef1234.jpg/);
 assert.match(thumbnail,/>Illustration</);
 assert.doesNotMatch(thumbnail,/<img[^>]*src="https?:/);
 const figure=vehiclePhotoFigure({model:'Citroën C4'},escape);
 assert.match(figure,/CC BY 4.0/);assert.match(figure,/Auteur/);assert.match(figure,/peuvent différer/);
 assert.match(vehicleThumbnail({model:'Inconnu'},escape,()=>'<svg/>'),/À illustrer/);
 setPhotoCatalog(null);assert.equal(modelPhoto({model:'Citroën C4'}),null);
});

test('Catalogue livré : sources, crédits et fichiers photographiques présents',async()=>{
 const base=new URL('../public/vehicle-photos/',import.meta.url);
 const catalog=JSON.parse(await readFile(new URL('catalog.json',base),'utf8'));
 const names=new Set();
 for(const [key,entry] of Object.entries(catalog.models)){
  assert.equal(key,modelKey(entry.model));
  if(entry.status!=='verified'){assert.ok(!entry.photo);continue;}
  const p=entry.photo;assert.match(p.file,/^[a-f0-9]{20}\.(jpg|png)$/);assert.ok(p.author&&p.license&&p.title);
  assert.equal(new URL(p.source).hostname,'commons.wikimedia.org');assert.equal(new URL(p.licenseUrl).hostname,'creativecommons.org');
  if(names.has(p.file))continue;names.add(p.file);
  const bytes=await readFile(new URL(p.file,base));assert.ok(bytes.length>1000);
  assert.ok(p.file.endsWith('.jpg')?bytes[0]===255&&bytes[1]===216:bytes.subarray(1,4).toString()==='PNG');
 }
 assert.ok(names.size>0);
 for(const name of await readdir(base))if(/\.(jpg|png)$/.test(name))assert.ok(names.has(name),'Photo sans référence ni crédit : '+name);
});
