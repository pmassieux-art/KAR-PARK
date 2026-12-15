// Copie complète de la base locale KAR-PARK (SQLite) vers PostgreSQL (Supabase).
// La chaîne de connexion est saisie dans la console (masquée) ou lue dans DATABASE_URL.
// Elle n'est jamais enregistrée sur le disque.
import {DatabaseSync} from 'node:sqlite';
import {copyFile, mkdir, readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.FLEET_DATA_DIR || path.join(root, 'data');
const source = path.join(dataDir, 'fleet.sqlite');
// Ordre imposé par les clés étrangères. Les sessions ne sont pas copiées : chacun se reconnecte en ligne.
const TABLES = ['users', 'fleet', 'audit', 'documents', 'tax_runs', 'pool_reservations', 'pool_photos', 'pool_notifications', 'antai_config', 'antai_transmissions'];
const ORDERED = new Set(['documents', 'pool_reservations', 'audit']);

function ask(question, hidden = false) {
  return new Promise(resolve => {
    const rl = readline.createInterface({input: process.stdin, output: process.stdout, terminal: true});
    if (hidden) rl._writeToOutput = s => { if (s.includes(question)) process.stdout.write(s); else if (!s.includes('\n')) process.stdout.write('*'); };
    rl.question(question, answer => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}


// L'adresse directe db.<projet>.supabase.co n'existe qu'en IPv6 : beaucoup de réseaux d'entreprise ne la trouvent pas.
// Dans ce cas on passe automatiquement par le pooler Supabase (IPv4), avec le même mot de passe.
const POOLER_REGIONS = ['eu-west-1', 'eu-west-3', 'eu-central-1', 'eu-west-2', 'eu-central-2', 'eu-north-1'];
async function connect(pg, url) {
  const ssl = /localhost|127\.0\.0\.1/.test(url) ? false : {rejectUnauthorized: false};
  const tryUrl = async u => { const c = new pg.Client({connectionString: u, ssl, connectionTimeoutMillis: 10000}); try { await c.connect(); return c; } catch (e) { await c.end().catch(() => {}); throw e; } };
  try { return await tryUrl(url); } catch (e) {
    const u = new URL(url), m = u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
    if (!m || !['ENOTFOUND', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT'].includes(e.code)) throw e;
    console.log('Adresse directe injoignable depuis ce réseau : recherche du pooler Supabase...');
    for (const prefix of ['aws-0', 'aws-1']) for (const region of POOLER_REGIONS) {
      const p = new URL(url); p.hostname = `${prefix}-${region}.pooler.supabase.com`; p.port = '5432'; p.username = 'postgres.' + m[1];
      try { const c = await tryUrl(p.toString()); console.log(`Connecté via le pooler ${p.hostname} (à utiliser aussi pour Vercel, port 6543).`); return c; }
      catch (err) { if (/password authentication/i.test(err.message)) throw Error('Mot de passe refusé par Supabase : vérifiez-le ou réinitialisez-le (Project Settings > Database).'); }
    }
    throw Error('Pooler Supabase introuvable. Copiez l\'adresse « Session pooler » depuis le bouton Connect de Supabase.');
  }
}

async function main() {
  if (!existsSync(source)) throw Error('Base locale introuvable : ' + source);
  let url = process.env.DATABASE_URL || '';
  if (!url) {
    console.log('Supabase > bouton Connect > Direct > copiez l\'adresse (URI).');
    console.log('Collez l\'adresse SANS la modifier (avec [YOUR-PASSWORD]) : le mot de passe est demandé juste après.');
    url = await ask('Adresse de connexion : ');
  }
  if (!/^postgres(ql)?:\/\//.test(url)) throw Error('Chaîne de connexion invalide : elle doit commencer par postgresql://');
  // Le mot de passe est toujours demandé à part : on ignore celui éventuellement présent dans l'adresse
  // (crochets, caractères spéciaux comme @ ou #), puis on le réencode correctement.
  if (!process.env.DATABASE_URL) {
    const m = url.match(/^(postgres(?:ql)?:\/\/)([^:@\/]+)(?::.*)?@([^@\/]+(?::\d+)?\/[^@]*)$/);
    if (!m) throw Error('Adresse non reconnue : copiez-la depuis Supabase > Connect > Direct.');
    const password = await ask('Mot de passe de la base Supabase (saisie masquée) : ', true);
    if (!password) throw Error('Mot de passe vide.');
    url = m[1] + m[2] + ':' + encodeURIComponent(password) + '@' + m[3];
  }

  // 1. Sauvegarde locale avant toute opération.
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, 'Z');
  const backup = path.join(root, 'backups', 'supabase-' + stamp);
  await mkdir(backup, {recursive: true});
  for (const f of ['fleet.sqlite', 'fleet.sqlite-wal', 'fleet.sqlite-shm']) if (existsSync(path.join(dataDir, f))) await copyFile(path.join(dataDir, f), path.join(backup, f));
  console.log('Sauvegarde locale : ' + backup);

  const local = new DatabaseSync(path.join(backup, 'fleet.sqlite'), {readOnly: false});
  const localTables = new Set(local.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name));

  const {default: pg} = await import('pg');
  pg.types.setTypeParser(20, Number);
  const client = await connect(pg, url);
  try {
    const schema = await client.query("SELECT to_regclass('public.fleet') AS t");
    if (!schema.rows[0].t) {
      console.log('Création du schéma KAR-PARK dans Supabase...');
      await client.query(await readFile(path.join(root, 'schema-postgres.sql'), 'utf8'));
    }
    const existing = (await client.query('SELECT (SELECT count(*) FROM fleet) + (SELECT count(*) FROM users) AS n')).rows[0].n;
    if (Number(existing) > 0) {
      const ok = await ask('La base Supabase contient déjà des données. Tapez REMPLACER pour les écraser : ');
      if (ok !== 'REMPLACER') { console.log('Migration annulée, rien n\'a été modifié.'); return; }
    }
    await client.query('BEGIN');
    await client.query("SELECT set_config('kar_park.bulk','on',true)");
    await client.query('TRUNCATE ' + [...TABLES, 'sessions'].join(',') + ' RESTART IDENTITY CASCADE');
    const report = [];
    for (const table of TABLES) {
      if (!localTables.has(table)) { report.push([table, 0]); continue; }
      const localCols = local.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
      const remoteCols = new Set((await client.query('SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2', ['public', table])).rows.map(r => r.column_name));
      const cols = localCols.filter(c => remoteCols.has(c));
      const rows = local.prepare(`SELECT ${cols.join(',')} FROM ${table}${ORDERED.has(table) ? ' ORDER BY rowid' : ''}`).all();
      const sql = `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')})`;
      let n = 0;
      for (const row of rows) {
        await client.query(sql, cols.map(c => row[c] instanceof Uint8Array ? Buffer.from(row[c]) : row[c]));
        if (++n % 200 === 0) process.stdout.write(`\r${table} : ${n}/${rows.length}`);
      }
      if (rows.length >= 200) process.stdout.write('\n');
      report.push([table, rows.length]);
    }
    await client.query("SELECT setval(pg_get_serial_sequence('audit','id'), GREATEST((SELECT max(id) FROM audit), 1))");
    await client.query('COMMIT');
    console.log('\nMigration terminée :');
    for (const [table, n] of report) {
      const remote = (await client.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n;
      console.log(`  ${table.padEnd(22)} local ${String(n).padStart(6)}  Supabase ${String(remote).padStart(6)}${Number(remote) === n ? '' : '  ÉCART'}`);
    }
    const st = JSON.parse(local.prepare('SELECT payload FROM fleet WHERE id=1').get()?.payload || '{}');
    console.log(`  Parc : ${(st.vehicles || []).length} éléments, ${(st.drivers || []).length} conducteurs, ${(st.rentals || []).length} locations. Révision ${st.revision ?? 0}.`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    await client.end();
    local.close();
  }
}

main().catch(e => { console.error('\nÉchec : ' + e.message + '\nAucune donnée partielle n\'a été conservée dans Supabase.'); process.exitCode = 1; });
