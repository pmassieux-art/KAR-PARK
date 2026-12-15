// Import du parc BVM / roulottes depuis l'export blgCloud préparé (IMPORT-BVM-*.json).
// Usage : node import-bvm.mjs IMPORT-BVM-2026-12-15.json --preview | --apply [--stop-service]
// Le service DRON Flotte doit être arrêté pendant l'écriture (sinon il écraserait l'import).
import fs from 'node:fs/promises';
import {DatabaseSync,backup} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {EXTRA_COLLECTIONS,validateModules} from './public/modules.js';
const norm=p=>String(p||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const STATUSES=['Disponible','En service','Immobilisé','Indisponible','Stationné','Archivé','À qualifier'];
const blank=v=>!v||v==='À compléter';
export function prepareBvmImport(data,current){
 const next={...current,schemaVersion:2,...Object.fromEntries(EXTRA_COLLECTIONS.map(k=>[k,structuredClone(current[k]||[])]))};next.vehicles=structuredClone(current.vehicles);
 const report={...data.report,vehiclesAdded:0,vehiclesUpdated:0,rentalsAdded:0,rentalsUpdated:0};
 const byBlg=new Map(next.vehicles.filter(v=>v.blgId).map(v=>[v.blgId,v]));
 for(const it of data.items){
  if(!STATUSES.includes(it.status))throw Error('Statut invalide pour le parc '+it.parkNumber);
  let v=byBlg.get(it.blgId)||(!it.plate.startsWith('SANS-IMMAT-')&&next.vehicles.find(v=>norm(v.plate)===norm(it.plate)));
  const fields={plate:it.plate,equipmentType:it.equipmentType,parkNumber:it.parkNumber,model:it.model||it.equipmentType,site:it.site||'Non renseigné',status:it.status,blgId:it.blgId,blgParc:it.blgParc,brand:it.brand,range:it.range,year:it.year,licenceRequired:it.licence,sourceFile:data.report.source,importedAt:new Date().toISOString()};
  if(v){if(v.plate&&!v.plate.startsWith('SANS-IMMAT-')&&fields.plate.startsWith('SANS-IMMAT-'))delete fields.plate;Object.assign(v,fields);if(it.notes&&!String(v.notes||'').includes(it.notes))v.notes=[v.notes,it.notes].filter(Boolean).join('\n');report.vehiclesUpdated++;}
  else{v={id:randomUUID(),energy:'Non renseigné',km:null,driverId:'',controlDate:'',isPool:false,notes:it.notes||'',...fields};next.vehicles.push(v);report.vehiclesAdded++;}
  byBlg.set(it.blgId,v);
 }
 for(const r of data.rentals){
  const v=byBlg.get(r.blgId);if(!v)continue;
  const existing=next.rentals.find(x=>x.vehicleId===v.id&&x.contractRef===r.contractRef);
  const fields={vehicleId:v.id,contractRef:r.contractRef,clientType:r.clientType,clientName:r.clientName,address:r.address,postalCode:r.postalCode,city:r.city,country:r.country,start:r.start,end:r.end,status:r.status,clientRef:r.clientRef,source:'blgCloud'};
  if(existing){for(const [k,val] of Object.entries(fields))if(['start','end','status','vehicleId','contractRef'].includes(k)||blank(existing[k]))existing[k]=val;report.rentalsUpdated++;}
  else{next.rentals.push({id:randomUUID(),notes:r.incompleteAddress?'Adresse du client incomplète dans blgCloud : à compléter avant désignation.':'',...fields});report.rentalsAdded++;}
 }
 const plates=new Set();for(const v of next.vehicles){for(const k of ['plate','model','site'])if(typeof v[k]!=='string'||!v[k].trim())throw Error(`Champ ${k} vide : ${v.parkNumber||v.plate}`);const k=norm(v.plate);if(plates.has(k))throw Error('Immatriculation en double : '+v.plate);plates.add(k);}
 validateModules(next);
 return {next,report};
}
async function serviceRunning(port){try{const r=await fetch(`http://127.0.0.1:${port}/api/health`,{signal:AbortSignal.timeout(1500)});const d=await r.json().catch(()=>null);return d?.application==='dron-flotte';}catch{return false;}}
function stopService(root){
 if(process.platform!=='win32')throw Error('Arrêt automatique disponible sous Windows uniquement.');
 const target=path.join(root,'server.mjs').replace(/'/g,"''");
 execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*${target}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`],{stdio:'inherit'});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [, ,file,mode='--preview']=process.argv;if(!file)throw Error('Fichier IMPORT-BVM attendu.');
  const root=path.dirname(fileURLToPath(import.meta.url)),dir=process.env.FLEET_DATA_DIR||path.join(root,'data'),port=Number(process.env.PORT||4317);
  const data=JSON.parse(await fs.readFile(file,'utf8'));
  if(mode==='--apply'&&await serviceRunning(port)){
   if(!process.argv.includes('--stop-service'))throw Error('Le service DRON Flotte est en marche. Arrêtez-le avant l’import (ou ajoutez --stop-service).');
   console.log('Arrêt du service DRON Flotte…');stopService(root);for(let i=0;i<40&&await serviceRunning(port);i++)await new Promise(r=>setTimeout(r,250));
   if(await serviceRunning(port))throw Error('Le service ne s’est pas arrêté. Aucune donnée n’a été modifiée.');
  }
  const db=new DatabaseSync(path.join(dir,'fleet.sqlite'));const current=JSON.parse(db.prepare('SELECT payload FROM fleet WHERE id=1').get().payload);
  const {next,report}=prepareBvmImport(data,current);
  console.log(`Matériels : ${report.vehiclesAdded} ajout(s), ${report.vehiclesUpdated} mise(s) à jour (${report.archived} archivés, ${report.noPlate.length+report.duplicatePlates.length} sans immatriculation exploitable).`);
  console.log(`Locations clients : ${report.rentalsAdded} ajout(s), ${report.rentalsUpdated} mise(s) à jour (${report.contractsIncompleteAddress} adresse(s) à compléter).`);
  if(mode!=='--apply'){console.log('Aperçu uniquement : aucune donnée modifiée. Relancez avec --apply pour importer.');process.exit(0);}
  await fs.mkdir(path.join(dir,'backups'),{recursive:true});const suffix=new Date().toISOString().replace(/[:.]/g,'-');const saved=path.join(dir,'backups',`before-bvm-${suffix}.sqlite`);await backup(db,saved);
  next.revision=current.revision+1;
  db.exec('BEGIN IMMEDIATE');
  try{const revision=JSON.parse(db.prepare('SELECT payload FROM fleet WHERE id=1').get().payload).revision;if(revision!==current.revision)throw Error('Base modifiée pendant la préparation. Arrêtez le serveur avant l’import.');
   db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(next));
   db.prepare('INSERT INTO audit(date,user_name,action,revision) VALUES (?,?,?,?)').run(new Date().toISOString(),'Import blgCloud',`Import BVM / roulottes : ${report.vehiclesAdded} matériels ajoutés, ${report.vehiclesUpdated} mis à jour, ${report.rentalsAdded} locations ajoutées`,next.revision);
   db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  await fs.writeFile(path.join(root,`IMPORT-BVM-RAPPORT-${suffix.slice(0,10)}.json`),JSON.stringify({...report,backup:saved},null,2),'utf8');
  console.log('Import terminé. Sauvegarde préalable : '+saved);
 }catch(e){console.error('ERREUR : '+e.message);process.exit(1);}
}
