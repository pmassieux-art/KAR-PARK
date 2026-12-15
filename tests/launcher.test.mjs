import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {ensureRunning,instanceId} from '../LANCER.mjs';

test('Lanceur : attend le service, réutilise la bonne base et refuse une autre installation',async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'dron-launcher-'));
 const socket=http.createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
 let pid;
 try{
  const first=await ensureRunning({dataDir:directory,port});pid=first.pid;
  await t.test('service prêt à la fin du démarrage',async()=>{
   assert.equal(first.started,true);assert.ok(pid);
   const r=await fetch(first.url+'/api/health');assert.equal(r.status,200);assert.deepEqual(await r.json(),{application:'dron-flotte',instance:instanceId(directory)});
   assert.equal((await fetch(first.url+'/api/state')).status,401);
  });
  await t.test('second lancement sans second serveur',async()=>{const second=await ensureRunning({dataDir:directory,port});assert.equal(second.started,false);assert.equal(second.url,first.url);});
  await t.test('autre base refusée sans écraser ni arrêter le service',async()=>{
   await assert.rejects(ensureRunning({dataDir:path.join(directory,'autre-base'),port}),/autre version occupe/);
   assert.equal((await fetch(first.url+'/api/health')).status,200);
  });
 }finally{
  if(pid){process.kill(pid);for(let i=0;i<50;i++){try{process.kill(pid,0);}catch{break;}await new Promise(resolve=>setTimeout(resolve,50));}}
  await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});
 }
});
