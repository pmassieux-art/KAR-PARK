// Contrôle avant envoi sur GitHub : aucune donnée réelle (base, sauvegardes, imports, secrets) ne doit partir.
import {execFileSync} from 'node:child_process';
try{execFileSync('git',['rev-parse','--git-dir'],{stdio:'ignore'});}catch{console.error('Publication bloquée : Git ne reconnaît pas ce dossier comme un dépôt. Relancez PUBLIER-GITHUB.cmd.');process.exit(1);}
const files=execFileSync('git',['diff','--cached','--name-only'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).split(/\r?\n/).filter(Boolean);
const tracked=execFileSync('git',['ls-files'],{encoding:'utf8'}).split(/\r?\n/).filter(Boolean);
const forbidden=/(^|\/)(data|backups|node_modules)\/|\.sqlite|IMPORT-.*\.json$|(^|\/)\.env|\.pem$|\.key$|\.p12$|\.pfx$/i;
const bad=[...new Set([...files,...tracked])].filter(f=>forbidden.test(f));
if(bad.length){console.error('Publication bloquée : fichiers sensibles détectés :\n  '+bad.slice(0,20).join('\n  '));process.exit(1);}
if(!tracked.length){console.error('Publication bloquée : aucun fichier préparé (Git a échoué juste avant, voir le message au-dessus).');process.exit(1);}
console.log('Contrôle OK : '+tracked.length+' fichiers, aucune donnée réelle ni secret.');
