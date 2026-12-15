import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,open,access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const appRoot=path.dirname(fileURLToPath(import.meta.url));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const instanceId=dir=>createHash('sha256').update(path.resolve(dir)).digest('hex');

async function inspect(url,expected){
 try{
  const response=await fetch(url+'/api/health',{signal:AbortSignal.timeout(1000)});
  const data=await response.json().catch(()=>null);
  return response.ok&&data?.application==='dron-flotte'&&data.instance===expected?'ready':'occupied';
 }catch(error){
  if(error.cause?.code==='ECONNREFUSED')return 'offline';
  throw Error('Le service local ne répond pas. Fermez son ancienne fenêtre puis réessayez.');
 }
}

export async function ensureRunning({root=appRoot,dataDir=process.env.FLEET_DATA_DIR||path.join(root,'data'),port=Number(process.env.PORT||4317)}={}){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Port local invalide.');
 root=path.resolve(root);dataDir=path.resolve(dataDir);
 const url=`http://127.0.0.1:${port}`,expected=instanceId(dataDir);
 const before=await inspect(url,expected);
 if(before==='ready')return {url,started:false};
 if(before==='occupied')throw Error(`Une autre version occupe le port ${port}. Fermez son ancienne fenêtre de démarrage, puis relancez cette application. Aucune donnée n’a été modifiée.`);
 await access(path.join(root,'server.mjs'));
 await access(path.join(root,'node_modules/pdfjs-dist/build/pdf.mjs'));
 const logs=path.join(dataDir,'logs');await mkdir(logs,{recursive:true});
 const output=await open(path.join(logs,'demarrage.log'),'a');let child,launchError;
 try{
  child=spawn(process.execPath,[path.join(root,'server.mjs')],{cwd:root,env:{...process.env,PORT:String(port),HOST:'127.0.0.1',PUBLIC_ORIGIN:url,FLEET_DATA_DIR:dataDir},detached:true,windowsHide:true,stdio:['ignore',output.fd,output.fd]});
  child.once('error',error=>{launchError=error;});child.unref();
 }finally{await output.close();}
 for(let attempt=0;attempt<100;attempt++){
  if(launchError)throw launchError;
  const status=await inspect(url,expected);
  if(status==='ready')return {url,started:true,pid:child.pid};
  if(status==='occupied')throw Error(`Le port ${port} est utilisé par une autre application.`);
  if(child.exitCode!==null)throw Error(`Le démarrage a échoué. Consultez ${path.join(logs,'demarrage.log')}.`);
  await delay(150);
 }
 throw Error(`L’application ne répond pas encore. Consultez ${path.join(logs,'demarrage.log')}.`);
}

function openBrowser(url){
 const command=process.platform==='win32'?'powershell.exe':process.platform==='darwin'?'open':'xdg-open';
 const args=process.platform==='win32'?['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command',`Start-Process '${url}'`]:[url];
 return new Promise((resolve,reject)=>{const child=spawn(command,args,{stdio:'ignore',windowsHide:true});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('Ouvrez '+url+' dans votre navigateur.')));});
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{
  const [major,minor]=process.versions.node.split('.').map(Number);
  if(major<22||(major===22&&minor<13))throw Error('Node.js 22.13 ou plus récent est nécessaire.');
  const result=await ensureRunning();
  console.log(`DRON Flotte est prêt : ${result.url}`);
  if(!process.argv.includes('--no-open'))await openBrowser(result.url);
 }catch(error){console.error(error.message);process.exitCode=1;}
}
