import fs from 'node:fs/promises';
import {DatabaseSync,backup} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {EXTRA_COLLECTIONS,validateModules} from './public/modules.js';
export function parseRows(text){const rows=[];let row=[],v='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){v+='"';i++;}else quoted=!quoted;}else if(c===';'&&!quoted){row.push(v);v='';}else if((c==='\r'||c==='\n')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(v);if(row.some(x=>x.trim()))rows.push(row);row=[];v='';}else v+=c;}row.push(v);if(row.some(x=>x.trim()))rows.push(row);if(quoted)throw Error('CSV incomplet : guillemets non fermés.');const headers=rows.shift().map(h=>h.replace(/^\ufeff/,'').trim());if(!headers.includes("Plaque d'immatriculation"))throw Error('Format Oovoom non reconnu.');return rows.map((r,i)=>{if(r.length>headers.length||r.length<headers.indexOf('Dernier commentaire'))throw Error(`Ligne ${i+2} : ${r.length} colonnes inattendues.`);return Object.fromEntries(headers.map((h,j)=>[h,(r[j]||'').trim()]));});}
export const normalizedPlate=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
const date=s=>/^\d{2}\/\d{2}\/\d{4}$/.test(s)?s.split('/').reverse().join('-'):'';
const numeric=s=>s===''?null:Number(s.replace(/\s/g,'').replace(',','.'));
export function prepareImport(rows,current,filename){
 const next={...current,schemaVersion:2,...Object.fromEntries(EXTRA_COLLECTIONS.map(k=>[k,current[k]||[]]))};next.vehicles=structuredClone(current.vehicles);next.drivers=structuredClone(current.drivers);next.sites=structuredClone(next.sites);
 const report={file:filename,rows:rows.length,added:0,updated:0,driversAdded:0,sitesAdded:0,missingKm:0,missingEnergy:0,missingSite:0,missingModel:0,unmappedStatus:{},energies:{},statuses:{},duplicates:[]};const seen=new Set();
 for(const row of rows){const rawPlate=row["Plaque d'immatriculation"],key=normalizedPlate(rawPlate);if(!key)throw Error('Une immatriculation est vide.');if(seen.has(key)){report.duplicates.push(rawPlate);continue;}seen.add(key);
  const energyRaw=row['Carburant (P3)'];report.energies[energyRaw||'(vide)']=(report.energies[energyRaw||'(vide)']||0)+1;
  const statusRaw=row['Statut opérationnel'];report.statuses[statusRaw||'(vide)']=(report.statuses[statusRaw||'(vide)']||0)+1;
  let energy=/hybrid|HEV|PHEV|^EH |^EE |^EP |essence.*[ée]lectri/i.test(energyRaw)?'Hybride':/^EL|[ée]lectri/i.test(energyRaw)?'Électrique':/^GO|gazole|diesel/i.test(energyRaw)?'Diesel':/^ES|essence/i.test(energyRaw)?'Essence':energyRaw? 'Autre':'Non renseigné';
  if(energy==='Non renseigné')report.missingEnergy++;
  const statusMap={'En conduite':'En service','Disponible':'Disponible','Immobilisé':'Immobilisé','Archivé':'Archivé','En réparation':'Immobilisé','En maintenance':'Immobilisé','Indisponible':'Indisponible','Stationné':'Stationné'};
  const status=statusMap[statusRaw]||'À qualifier';if(!statusMap[statusRaw])report.unmappedStatus[statusRaw||'(vide)']=(report.unmappedStatus[statusRaw||'(vide)']||0)+1;
  const km=numeric(row['Relevé kilométrique']);if(km===null)report.missingKm++;if(km!==null&&(!Number.isFinite(km)||km<0))throw Error(`Kilométrage invalide : ${rawPlate}`);
  const firstName=row['Prénom du conducteur'],lastName=row['Nom du conducteur'],email=row['Email du conducteur'],employeeId=row['Matricule du conducteur'];let driverId='';
  if(firstName||lastName){let d=next.drivers.find(d=>employeeId&&d.employeeId===employeeId||email&&d.email?.toLowerCase()===email.toLowerCase()||!employeeId&&!email&&d.name?.toLowerCase()===(firstName+' '+lastName).trim().toLowerCase());if(!d){d={id:randomUUID(),name:(firstName+' '+lastName).trim(),firstName,lastName,email,employeeId,site:row['Localisation du conducteur']||row.Site||'Non renseigné',phone:'',category:row['Fonction du conducteur']||'',notes:'Import Oovoom'};next.drivers.push(d);report.driversAdded++;}driverId=d.id;}
  const site=row.Site||'Non renseigné';if(!row.Site)report.missingSite++;if(row.Site&&!next.sites.some(s=>s.name===row.Site)){next.sites.push({id:randomUUID(),name:row.Site,address:'',manager:'',notes:'Import Oovoom'});report.sitesAdded++;}
  const model=[row.Marque,row['Modèle']].filter(Boolean).join(' ')||'Non renseigné';if(model==='Non renseigné')report.missingModel++;
  const existing=next.vehicles.find(v=>normalizedPlate(v.plate)===key);
  const record={...(existing||{}),id:existing?.id||randomUUID(),plate:rawPlate.toUpperCase(),model,site,energy,status,km,driverId,vin:row['Numéro de série']||'',category:row['Type de véhicule (D2)']||'',fiscalCategory:row['Genre fiscal (J1)']||'',co2:numeric(row["Taux d'émission CO2 (g/km)"]),contractEnd:date(row['Date de fin de contrat']),firstRegistration:date(row['Année de fabrication (B)']),controlDate:existing?.controlDate||'',notes:existing?.notes||row['Dernier commentaire']||'',sourceRaw:row,sourceFile:filename,importedAt:new Date().toISOString()};
  if(existing){next.vehicles[next.vehicles.indexOf(existing)]=record;report.updated++;}else{next.vehicles.push(record);report.added++;}
 }
 if(report.duplicates.length)throw Error('Immatriculations en double dans le fichier : '+report.duplicates.join(', '));
 validateModules(next);return {next,report};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [, ,csvPath,mode='--preview']=process.argv;if(!csvPath)throw Error('Fichier CSV attendu.');
 const root=path.dirname(fileURLToPath(import.meta.url)),dir=process.env.FLEET_DATA_DIR||path.join(root,'data');
 const bytes=await fs.readFile(csvPath),rows=parseRows(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 const db=new DatabaseSync(path.join(dir,'fleet.sqlite'));const current=JSON.parse(db.prepare('SELECT payload FROM fleet WHERE id=1').get().payload);const {next,report}=prepareImport(rows,current,path.basename(csvPath));
 if(mode==='--apply'){
  await fs.mkdir(path.join(dir,'backups'),{recursive:true});const suffix=new Date().toISOString().replace(/[:.]/g,'-');await backup(db,path.join(dir,'backups',`before-oovoom-${suffix}.sqlite`));
  next.revision=current.revision+1;db.exec('BEGIN IMMEDIATE');try{const revision=JSON.parse(db.prepare('SELECT payload FROM fleet WHERE id=1').get().payload).revision;if(revision!==current.revision)throw Error('Base modifiée pendant la préparation. Arrêtez le serveur avant l’import.');db.prepare('UPDATE fleet SET payload=? WHERE id=1').run(JSON.stringify(next));db.prepare('INSERT INTO audit(date,user_name,action,revision) VALUES (?,?,?,?)').run(new Date().toISOString(),'Import demandé par l’utilisateur',`Import Oovoom ${path.basename(csvPath)} : ${report.added} ajouts, ${report.updated} mises à jour ; SHA256 ${createHash('sha256').update(bytes).digest('hex')}`,next.revision);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  await fs.writeFile(path.join(root,'IMPORT-PARC-2026-10-02.json'),JSON.stringify({...report,sha256:createHash('sha256').update(bytes).digest('hex'),revision:next.revision},null,2));
 }
 console.log(JSON.stringify(report,null,2));db.close();
}
