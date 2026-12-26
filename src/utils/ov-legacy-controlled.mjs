// OV legacy V15 explicit recovery candidate, no live replacement.
// External witness is unsigned, provenance must be independently established.
import {ALL_BACKUP_TABLES} from './backupRestore';
import {OV_SCHEMA,OV_SECTIONS,validateOVDomain,previewOV,restoreOVToIndependentDb,schemaOf} from './ov-common-adapter.mjs';
import {createBackup} from './backup-core.mjs';
import {auditMigrationLinks} from './ov-migration-links.mjs';
const MAX=50*1024*1024, enc=new TextEncoder();
const fail=m=>{throw Error('OV_LEGACY: '+m)};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
function exact(o,ks){return obj(o)&&Object.keys(o).length===ks.length&&ks.every(k=>own(o,k))}
function canonical(x){return JSON.stringify(x,(_,v)=>obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)}
async function sha(bytes){
 if(!crypto.subtle)fail('SHA-256 indisponible');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
export function safeJson(input){
 const bytes=new Uint8Array(input);
 if(!bytes.length||bytes.length>MAX)fail('taille invalide');
 let s,parsed;
 try{s=new TextDecoder('utf-8',{fatal:true}).decode(bytes);parsed=JSON.parse(s)}catch{fail('UTF-8 ou JSON invalide')}
 // Parse structure a second time to detect duplicate keys and unsafe keys,
 // which JSON.parse alone would silently discard. No execution.
 let i=0;
 function ws(){while(i<s.length&&/[\x20\t\r\n]/.test(s[i]))i++}
 function string(){const start=i++;while(i<s.length){if(s[i]==='\\'){i+=2;continue}if(s[i++]==='"')return JSON.parse(s.slice(start,i))}fail('chaîne tronquée')}
 function walk(depth){
  if(depth>128)fail('profondeur excessive');ws();
  if(s[i]==='{'){i++;ws();const seen=new Set();if(s[i]==='}'){i++;return}
   while(true){ws();const k=string();if(seen.has(k))fail('clé dupliquée');if(['__proto__','constructor','prototype'].includes(k))fail('clé interdite');seen.add(k);ws();i++;walk(depth+1);ws();if(s[i++]==='}')return}
  }
  if(s[i]==='['){i++;ws();if(s[i]===']'){i++;return}while(true){walk(depth+1);ws();if(s[i++]===']')return}}
  if(s[i]==='"'){string();return}
  while(i<s.length&&!/[\x20\t\r\n,}\]]/.test(s[i]))i++;
 }
 walk(0);
 function validateNumbers(v){
   if(typeof v==='number'&&(!Number.isFinite(v)||Object.is(v,-0)))fail('nombre JSON non représentable sans perte');
   if(v&&typeof v==='object')for(const item of Object.values(v))validateNumbers(item);
 }
 validateNumbers(parsed);
 return {bytes,parsed};
}
function rowDigest(rows){return sha(enc.encode(canonical(rows.map(canonical).sort())))}
function validateLegacyRoot(parsed){
 if(!exact(parsed,['formatVersion','appVersion','exportedAt','tables'])||parsed.formatVersion!==15||typeof parsed.appVersion!=='string'||!parsed.appVersion.trim()||typeof parsed.exportedAt!=='string'||!Number.isFinite(Date.parse(parsed.exportedAt))||!obj(parsed.tables))fail('format V15 historique inconnu');
}
function parseLegacy(bytes){const a=safeJson(bytes);validateLegacyRoot(a.parsed);return a}
// Always report partial table inventory and availability without writing.
export async function analyzeLegacy(bytes,schema){
 const {bytes:original,parsed}=parseLegacy(bytes);
 const tableAudit=ALL_BACKUP_TABLES.map(n=>{
   const rows=parsed.tables[n];
   if(!own(parsed.tables,n))return {table:n,status:'missing',rows:null};
   if(!Array.isArray(rows))return {table:n,status:'invalid',rows:null};
   const key=schema[n].keyPath;const seen=new Set();
   for(const r of rows){
    if(!obj(r)||!own(r,key)||(schema[n].auto?(!Number.isSafeInteger(r[key])||r[key]<1):typeof r[key]!=='string'||!r[key].trim())||seen.has(r[key]))
      return {table:n,status:'invalid-primary-key',rows:rows.length};
    seen.add(r[key]);
   }
   return {table:n,status:'present-structural-only',rows:rows.length};
 });
 const extra=Object.keys(parsed.tables).filter(n=>!ALL_BACKUP_TABLES.includes(n)).sort();
 let reason=null;
 const allPresent=tableAudit.every(t=>t.status==='present-structural-only')&&!extra.length;
 const total=tableAudit.reduce((s,t)=>s+(t.rows??0),0);
 if(!allPresent)reason='tables manquantes, étrangères ou invalides';
 else if(!total)reason='archive vide, récupération automatique refusée';
 else try{validateOVDomain(parsed.tables,schema,{checkCounters:false})}catch(e){reason=e.message}
 // Old data cannot prove its original exhaustiveness or prior native generators.
 const available=tableAudit.filter(t=>t.status==='present-structural-only').length;
 return {kind:'OV_V15_READ_ONLY',sourceSha256:await sha(original),sourceBytes:original.length,
  sourceDeclaredAppVersion:parsed.appVersion,sourceDeclaredExportedAt:parsed.exportedAt,
  tableAudit,extra,availableTables:available,reportedRows:total,structuralCandidate:!reason,
  reason:reason??'preuve indépendante historique manquante; compteurs natifs inconnus',
  provenance:'legacy-unverified',neverDirectRestore:true,productionRestore:false};
}
const W_KEYS=['format','appId','schemaVersion','capturedAt','legacySha256','tables','nativeKeyGenerators'];
// Only for independently known source snapshots (e.g. capture-time evidence).
// Cannot manufacture trustworthy evidence by transforming an unverified legacy file.
export async function makeCaptureWitness(knownSourceEnvelope,legacyRaw,schema){
 const known=await previewOV(knownSourceEnvelope,schema);
 const parsed=parseLegacy(legacyRaw);
 const tables=[];
 for(const n of ALL_BACKUP_TABLES){
  if(!Array.isArray(parsed.parsed.tables[n])||await rowDigest(parsed.parsed.tables[n])!==await rowDigest(known.sections[n]))fail('legacy does not match independently captured table '+n);
  tables.push({table:n,count:known.sections[n].length,sha256:await rowDigest(known.sections[n])});
 }
 if(Object.keys(parsed.parsed.tables).length!==ALL_BACKUP_TABLES.length)fail('legacy inventory mismatch');
 return {format:'OV_V15_CAPTURE_WITNESS_V1',appId:'OV',schemaVersion:OV_SCHEMA,capturedAt:known.createdAt,
  legacySha256:await sha(parsed.bytes),tables,nativeKeyGenerators:structuredClone(known.sections.native_key_generators)};
}
async function checkWitness({bytes,witnessBytes,expectedWitnessSha256,schema,ownerApproval=false}){
 if(ownerApproval!==true)fail('approbation explicite requise');
 if(typeof expectedWitnessSha256!=='string'||!/^([a-f0-9]{64})$/.test(expectedWitnessSha256))fail('empreinte indépendante attendue requise');
 if(!(witnessBytes instanceof Uint8Array))fail('preuve historique indépendante requise');
 // Freeze both inputs prior to hashing or asynchronous calls.
 const legacyCopy=new Uint8Array(bytes),wcopy=new Uint8Array(witnessBytes);
 const inspection=await analyzeLegacy(legacyCopy,schema);
 if(!inspection.structuralCandidate)fail('analyse structurelle refusée : '+inspection.reason);
 const {parsed:witness}=safeJson(wcopy);
 const actualWitnessSha=await sha(wcopy);
 if(actualWitnessSha!==expectedWitnessSha256)fail('SHA preuve indépendante incohérent');
 if(!exact(witness,W_KEYS)||witness.format!=='OV_V15_CAPTURE_WITNESS_V1'||witness.appId!=='OV'||witness.schemaVersion!==OV_SCHEMA||!Number.isFinite(Date.parse(witness.capturedAt))||
    !Array.isArray(witness.tables)||witness.tables.length!==ALL_BACKUP_TABLES.length||!Array.isArray(witness.nativeKeyGenerators))fail('preuve historique inconnue ou incomplète');
 if(witness.legacySha256!==inspection.sourceSha256)fail('archive source ne correspond pas à preuve historique');
 const legacy=parseLegacy(legacyCopy).parsed;
 const map=new Map();
 for(const t of witness.tables){
  if(!exact(t,['table','count','sha256'])||!ALL_BACKUP_TABLES.includes(t.table)||map.has(t.table)||!Number.isSafeInteger(t.count)||t.count<0||!/^([a-f0-9]{64})$/.test(t.sha256))fail('preuve table invalide');
  map.set(t.table,t);
 }
 for(const n of ALL_BACKUP_TABLES){
  const t=map.get(n),rows=legacy.tables[n];
  if(t.count!==rows.length||t.sha256!==await rowDigest(rows))fail('table legacy non conforme à preuve indépendante '+n);
 }
 const sections={...legacy.tables,native_key_generators:structuredClone(witness.nativeKeyGenerators)};
 validateOVDomain(sections,schema);
 const audit=auditMigrationLinks(sections,schema);
 if(!audit.eligible)fail('liens historiques à examiner, restauration automatique bloquée');
 return {sections,inspection,witnessSha256:actualWitnessSha};
}
export async function convertApprovedLegacy({bytes,witnessBytes,expectedWitnessSha256,dexie,ownerApproval=false}){
 // Snapshot bytes before even schema lookup.
 const legacy=new Uint8Array(bytes),wcopy=witnessBytes instanceof Uint8Array?new Uint8Array(witnessBytes):undefined;
 const schema=await schemaOf(dexie);
 const checked=await checkWitness({bytes:legacy,witnessBytes:wcopy,expectedWitnessSha256,schema,ownerApproval});
 // Create a new integrity envelope -- never suggest retroactive authentication.
 const container=await createBackup({appId:'OV',schemaVersion:OV_SCHEMA,createdAt:new Date().toISOString(),sections:checked.sections},{requiredSections:OV_SECTIONS});
 await previewOV(container,schema);
 // C6 restores exclusively to fresh, verified independent native DB.
 const staging=await restoreOVToIndependentDb(container,dexie);
 return {container,receipt:{kind:'OV_LEGACY_APPROVED_MIGRATION_RECEIPT',legacySha256:checked.inspection.sourceSha256,
   witnessSha256:checked.witnessSha256,migratedSha256:container.manifest.sha256,
   ...staging,provenance:'legacy-unverified-but-independent-witness-matched',productionRestore:false,
   warning:'SHA non signé : aucune authentification rétroactive ; copie indépendante uniquement. Conserver les octets source et la preuve.'}};
}
