// Thread de travail : exécute les requêtes PostgreSQL pour pg-sync.mjs.
import {workerData} from 'node:worker_threads';
import pg from 'pg';
pg.types.setTypeParser(20,v=>Number(v));      // bigint (COUNT, etc.) en nombre
pg.types.setTypeParser(1700,v=>Number(v));    // numeric
const {url,port,signal}=workerData;
const ssl=/localhost|127\.0\.0\.1/.test(url)?false:{rejectUnauthorized:false};
// Lecture tolérante de l'adresse : mot de passe non encodé (@, #...), crochets laissés autour,
// ou adresse directe Supabase (IPv6, injoignable depuis Vercel) convertie vers le pooler IPv4.
function config(raw){
 const m=raw.trim().match(/^postgres(?:ql)?:\/\/([^:@\/]+)(?::(.*))?@([^@\/:]+)(?::(\d+))?\/([^?]*)/);
 if(!m)return {connectionString:raw};
 let [,user,password='',host,p,database]=m;
 try{password=decodeURIComponent(password);}catch{}
 if(/^\[.*\]$/.test(password))password=password.slice(1,-1);
 const direct=host.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
 if(direct){host=process.env.SUPABASE_POOLER_HOST||'aws-1-eu-west-1.pooler.supabase.com';p='6543';user='postgres.'+direct[1];}
 // Mot de passe saisi à part (variable DATABASE_PASSWORD) : prioritaire, évite les erreurs de recopie dans l'adresse.
 if(process.env.DATABASE_PASSWORD)password=process.env.DATABASE_PASSWORD;
 password=password.trim();
 return {user,password,host,port:Number(p||5432),database:database||'postgres'};
}
const client=new pg.Client({...config(url),ssl,statement_timeout:55000});
const cfg=config(url);
let ready=client.connect().catch(e=>{
 // Diagnostic sans secret : utilisateur, serveur, port et longueur du mot de passe uniquement.
 e.message+=` | connexion refusée (${e.code||'?'}) : utilisateur ${cfg.user||'?'}, serveur ${cfg.host||'?'}:${cfg.port||'?'}, mot de passe de ${(cfg.password||'').length} caractères${process.env.DATABASE_PASSWORD?' (variable DATABASE_PASSWORD)':''}.`;
 throw e;
});
ready.catch(()=>{});
client.on('error',()=>{ready=null;});
port.on('message',async msg=>{
 let reply;
 try{
  if(!ready)throw Error('Connexion à la base perdue.');
  await ready;
  if(msg.op==='ping')reply={rows:[]};
  else{const r=await client.query(msg.sql,(msg.params||[]).map(v=>v instanceof Uint8Array&&!Buffer.isBuffer(v)?Buffer.from(v.buffer,v.byteOffset,v.byteLength):v));const rows=r.rows;rows.rowCount=r.rowCount;reply={rows};}
 }catch(e){reply={error:e.message,code:e.code};}
 // rowCount est une propriété du tableau : on la transporte explicitement.
 if(reply.rows&&reply.rows.rowCount!==undefined){const rc=reply.rows.rowCount;reply.rows=[...reply.rows];reply.rowCount=rc;}
 port.postMessage(reply);Atomics.store(signal,0,1);Atomics.notify(signal,0);
});
