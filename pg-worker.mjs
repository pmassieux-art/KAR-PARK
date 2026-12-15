// Thread de travail : exécute les requêtes PostgreSQL pour pg-sync.mjs.
import {workerData} from 'node:worker_threads';
import pg from 'pg';
pg.types.setTypeParser(20,v=>Number(v));      // bigint (COUNT, etc.) en nombre
pg.types.setTypeParser(1700,v=>Number(v));    // numeric
const {url,port,signal}=workerData;
const ssl=/localhost|127\.0\.0\.1/.test(url)?false:{rejectUnauthorized:false};
const client=new pg.Client({connectionString:url,ssl,statement_timeout:55000});
let ready=client.connect();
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
