// Façade synchrone compatible avec node:sqlite (DatabaseSync) au-dessus de PostgreSQL (Supabase).
// Les requêtes s'exécutent dans un thread de travail ; le thread principal attend la réponse
// (Atomics.wait), ce qui permet de garder le code applicatif inchangé.
import {Worker,MessageChannel,receiveMessageOnPort} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
const WORKER=fileURLToPath(new URL('./pg-worker.mjs',import.meta.url));
// Traduction du dialecte SQLite employé par l'application vers PostgreSQL.
export function translate(sql){
 let s=sql.trim();
 if(/^PRAGMA\s+table_info\((\w+)\)/i.test(s)){const t=s.match(/table_info\((\w+)\)/i)[1];return {sql:`SELECT column_name AS name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='${t}'`};}
 if(/^PRAGMA/i.test(s))return {skip:true};
 if(/^CREATE TABLE/i.test(s)||/^ALTER TABLE/i.test(s))return {skip:true}; // schéma géré par les migrations Supabase
 if(/^BEGIN IMMEDIATE$/i.test(s))s='BEGIN';
 s=s.replace(/^INSERT OR IGNORE INTO (.*)$/is,'INSERT INTO $1 ON CONFLICT DO NOTHING');
 s=s.replace(/\browid\b/g,'seq');
 let n=0;s=s.replace(/\?/g,()=>'$'+(++n));
 return {sql:s};
}
const split=sql=>sql.split(';').map(x=>x.trim()).filter(Boolean);
export class PgDatabaseSync{
 constructor(url){
  this.signal=new Int32Array(new SharedArrayBuffer(4));
  const {port1,port2}=new MessageChannel();this.port=port1;
  this.worker=new Worker(WORKER,{workerData:{url,port:port2,signal:this.signal},transferList:[port2]});
  this.worker.unref();
  this.call({op:'ping'});
 }
 call(msg){
  Atomics.store(this.signal,0,0);this.port.postMessage(msg);
  const r=Atomics.wait(this.signal,0,0,60000);if(r==='timed-out')throw Error('Base de données : délai dépassé.');
  const reply=receiveMessageOnPort(this.port)?.message;if(!reply)throw Error('Base de données : réponse absente.');
  if(reply.error){const e=Error(reply.error);e.code=reply.code;throw e;}
  if(reply.rowCount!==undefined)reply.rows.rowCount=reply.rowCount;return reply.rows;
 }
 query(sql,params=[]){const t=translate(sql);if(t.skip)return [];return this.call({op:'query',sql:t.sql,params:params.map(p=>p instanceof Uint8Array&&!Buffer.isBuffer(p)?Buffer.from(p):p)});}
 exec(sql){for(const s of split(sql))this.query(s);}
 prepare(sql){const self=this;return {
  get:(...p)=>self.query(sql,p)[0],
  all:(...p)=>self.query(sql,p),
  run:(...p)=>{const rows=self.query(sql,p);return {changes:rows.rowCount??0};}
 };}
 close(){this.worker.terminate();}
}
