// Arrête le service DRON Flotte de ce dossier (Windows), pour le relancer avec le nouveau code.
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const running=async()=>{try{const r=await fetch('http://127.0.0.1:'+(process.env.PORT||4317)+'/api/health',{signal:AbortSignal.timeout(1500)});return (await r.json()).application==='dron-flotte';}catch{return false;}};
if(process.platform!=='win32'){console.log('Arrêt automatique disponible sous Windows uniquement.');process.exit(0);}
const target=path.join(root,'server.mjs').replace(/'/g,"''");
execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*${target}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`],{stdio:'inherit'});
for(let i=0;i<40&&await running();i++)await new Promise(r=>setTimeout(r,250));
console.log(await running()?'Le service répond encore : fermez-le depuis le Gestionnaire des tâches (node.exe).':'Service arrêté.');
