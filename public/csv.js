export function parseVehiclesCSV(text){
 text=String(text).replace(/^\ufeff/,'');
 const first=text.split(/\r?\n/)[0]||'';const delimiter=first.includes(';')?';':',';
 const rows=[];let row=[],value='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(c===delimiter&&!quoted){row.push(value);value='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(value);if(row.some(v=>v.trim()))rows.push(row);row=[];value='';}else value+=c;}
 if(quoted)throw Error('Guillemets non fermés dans le fichier CSV.');
 row.push(value);if(row.some(v=>v.trim()))rows.push(row);
 if(rows.length<2)throw Error('Le fichier doit contenir les en-têtes et au moins un véhicule.');
 if(rows.length>10001)throw Error('Maximum 10 000 véhicules par import.');
 const normal=s=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const headers=rows.shift().map(normal);
 const names={plate:['immatriculation','plate'],model:['modele','marqueetmodele','model'],site:['site','agence'],km:['kilometrage','km'],energy:['energie','energy'],status:['statut','status'],controlDate:['controletechnique','controldate'],notes:['notes']};
 const indexes=Object.fromEntries(Object.entries(names).map(([key,list])=>[key,headers.findIndex(h=>list.includes(h))]));
 for(const key of ['plate','model','site','km'])if(indexes[key]<0)throw Error('Colonne obligatoire manquante : '+names[key][0]);
 return rows.map((r,i)=>{
  const get=k=>indexes[k]<0?'':(r[indexes[k]]||'').trim();const km=Number(get('km').replace(/[\s\u00a0]/g,'').replace(',','.'));
  if(!get('plate')||!get('model')||!get('site')||!get('km')||!Number.isFinite(km)||km<0)throw Error(`Ligne ${i+2} : immatriculation, modèle, site et kilométrage valides requis.`);
  const energy=['Diesel','Essence','Hybride','Électrique'].find(v=>normal(v)===normal(get('energy')))||(!get('energy')?'Diesel':null);
  const status=['Disponible','En service','Immobilisé'].find(v=>normal(v)===normal(get('status')))||(!get('status')?'Disponible':null);
  if(!energy||!status)throw Error(`Ligne ${i+2} : énergie ou statut inconnu.`);
  let date=get('controlDate');if(/^\d{2}\/\d{2}\/\d{4}$/.test(date))date=date.split('/').reverse().join('-');
  if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw Error(`Ligne ${i+2} : date invalide (AAAA-MM-JJ ou JJ/MM/AAAA).`);
  return {plate:get('plate').toUpperCase(),model:get('model'),site:get('site'),km,energy,status,controlDate:date,notes:get('notes'),driverId:''};
 });
}
