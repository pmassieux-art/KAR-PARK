// Attestations d'assurance des véhicules : un « mémo véhicule assuré » Filhet-Allard par immatriculation (contrat flotte SMA).
// Même jeu de données que K-assure (library/vehicules : index.json + memos.pack). Pour une nouvelle édition,
// recopier ces deux fichiers depuis K-assure ; le rattachement se fait par l'immatriculation, rien n'est à saisir.
import {readFileSync,existsSync,openSync,readSync,closeSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const library=path.join(path.dirname(fileURLToPath(import.meta.url)),'library'),dir=path.join(library,'vehicules'),packFile=path.join(dir,'memos.pack');
export const GENERIC_FILE='attestation-engins-location-2027.pdf';
export const THEMES=[['vl-propriete','VL en propriété'],['vl-leasing','VL en leasing'],['camions','Camions'],['remorques','Remorques'],['roulottes','Roulottes'],['roulottes-location','Roulottes données en location']];
const labels=Object.fromEntries(THEMES),PAGE=50;
const fail=(message,status)=>{const e=Error(message);e.status=status;throw e;};
const plain=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const plateKey=v=>plain(v).replace(/[^a-z0-9]/g,'');
let cache=null;
function data(){
 if(cache)return cache;
 const file=path.join(dir,'index.json'),raw=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{bases:[],vehicles:[]};
 const list=[...raw.vehicles].sort((a,b)=>(b.generic?1:0)-(a.generic?1:0)||a.plate.localeCompare(b.plate,'fr',{numeric:true}));
 return cache={bases:raw.bases,list,byId:new Map(list.map(v=>[v.id,v]))};
}
/** Ce que le navigateur reçoit : jamais les positions internes du fichier. */
const view=v=>({id:v.id,plate:v.plate,model:v.model,theme:v.theme,themeLabel:labels[v.theme]||v.theme,from:v.from,issued:v.issued,contract:v.contract,subscriber:v.subscriber,generic:!!v.generic,check:!!v.check});
/** Attestation d'une immatriculation (tirets et espaces ignorés), ou null. */
export function memoFor(plate){const v=data().byId.get(plateKey(plate));return v&&!v.generic?view(v):null;}
export const memoFilename=v=>'attestation-'+(v.generic?v.id:v.plate.replace(/[^A-Z0-9]+/g,'-'))+'.pdf';
/** Immatriculations assurées, pour afficher un bouton dans les listes. */
export const memoKeys=()=>data().list.filter(v=>!v.generic).map(v=>v.id);
/** Recherche dans toutes les attestations, avec la fiche KAR-PARK correspondante quand elle existe. */
export function searchMemos(vehicles,{q='',theme='',link='',offset=0}={}){
 const fleet=new Map(vehicles.map(v=>[plateKey(v.plate),v])),words=plain(q).trim().split(/\s+/).filter(Boolean),key=plateKey(q);
 const all=data().list.map(v=>({...view(v),vehicleId:v.generic?'':fleet.get(v.id)?.id||'',site:v.generic?'':fleet.get(v.id)?.site||'',parkNumber:v.generic?'':fleet.get(v.id)?.parkNumber||''}));
 const hits=all.filter(v=>{const text=plain([v.plate,v.model,v.themeLabel,v.subscriber,v.site,v.parkNumber].join(' '));
  return (!words.length||(key&&!v.generic&&v.id.includes(key))||words.every(w=>text.includes(w)))&&(!theme||v.theme===theme)&&(!link||(link==='linked'?!!v.vehicleId:!v.vehicleId));});
 const from=Number.isInteger(+offset)&&+offset>0?+offset:0,linked=all.filter(v=>v.vehicleId).length;
 return {all:all.length,linked,unlinked:all.length-linked,total:hits.length,offset:from,page:PAGE,themes:THEMES.map(([id,label])=>({id,label})),items:hits.slice(from,from+PAGE)};
}
function read(off,len){const fd=openSync(packFile,'r');try{const b=Buffer.alloc(len);if(readSync(fd,b,0,len,off)!==len)fail('Attestation illisible.',500);return b;}finally{closeSync(fd);}}
/** PDF d'une page : base commune (polices, logo) + contenu propre au véhicule, par mise à jour incrémentale PDF. */
export function memoPdf(id){
 const {bases,byId}=data(),v=byId.get(id);if(!v)fail('Aucune attestation pour ce véhicule.',404);
 const b=bases[v.base],base=read(b.off,b.len),sep=Buffer.from('\n'),start=base.length+1;
 const head=Buffer.from(`${b.obj} 0 obj\n<< /Length ${v.len} /Filter /FlateDecode >>\nstream\n`),tail=Buffer.from('\nendstream\nendobj\n');
 const xref=start+head.length+v.len+tail.length;
 const end=Buffer.from(`xref\n${b.obj} 1\n${String(start).padStart(10,'0')} 00000 n \ntrailer\n<< /Size ${b.size} /Root ${b.root} /Prev ${b.prev} >>\nstartxref\n${xref}\n%%EOF\n`);
 return {memo:view(v),filename:memoFilename(v),bytes:Buffer.concat([base,sep,head,read(v.off,v.len),tail,end])};
}
export const genericPdf=()=>({filename:GENERIC_FILE,bytes:readFileSync(path.join(library,GENERIC_FILE))});
