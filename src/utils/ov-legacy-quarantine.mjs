// Test-only historical evidence extraction. Deliberately NOT an OV data DB or backup.
import {ALL_BACKUP_TABLES} from './backupRestore';
import {safeJson as parseStrict} from './ov-legacy-controlled.mjs';
import {createBackup} from './backup-core.mjs';
import {encryptBackup,decryptBackup,MAX_PLAINTEXT_BYTES} from './encryption.mjs';
const fail=m=>{throw Error('OV_RECOVERY: '+m)};
const own=(o,k)=>Object.hasOwn(o,k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const canonical=x=>JSON.stringify(x,(_,v)=>obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const validName=name=>/^DoulaOvinLegacyVault-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(name);
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('transaction annulée'));tx.onerror=()=>{}});
const required=[['feed_stock_batches','product_id','feed_products'],['feed_stock_movements','product_id','feed_products'],['boarding_allocations','movement_id','feed_stock_movements'],['animal_stays','animal_id','animals'],['health_records','animal_id','animals'],['pesees','animal_id','animals']];
const optional=[['gestations','animal_id','animals'],['reminder_overrides','animal_id','animals'],['vet_observations','animal_id','animals'],['feeding_plans','lot_id','lots'],['mises_bas','mere_id','animals'],['mises_bas','pere_id','animals'],['mises_bas','gestation_id','gestations'],['issues_gestation','animal_id','animals'],['issues_gestation','gestation_id','gestations'],['adoptions','agneau_id','animals'],['historique_identification','animal_id','animals'],['animals','id_mere','animals'],['animals','id_pere','animals'],['death_records','animal_id','animals'],['death_rectification_logs','animal_id','animals'],['boarding_allocations','animal_id','animals']];
export async function analyzeHistorical(input,schema){
 const bytes=new Uint8Array(input);
 const parsed=parseStrict(bytes).parsed;
 const source={sourceSha256:await sha(bytes),sourceBytes:bytes.length,productionRestore:false,mergeAllowed:false,authenticity:'unverified',nativeCounters:'unknown-not-inferred'};
 if(!obj(parsed))return {...source,kind:'UNKNOWN',reason:'racine inconnue',eligible:false,tableAudit:[],extra:[],issues:[]};
 if(parsed.format==='FM_BACKUP_V1'||parsed.format==='FM_BACKUP_ENCRYPTED_V1'||parsed.formatVersion===16)return {...source,kind:'OTHER_KNOWN_FORMAT',reason:'utiliser parcours sauvegarde commun ou V16 séparé',eligible:false,tableAudit:[],extra:[],issues:[]};
 if(parsed.formatVersion!==15)return {...source,kind:'UNKNOWN_VERSION',reason:'version ancienne ou inconnue: aucune interprétation ni migration',eligible:false,tableAudit:[],extra:[],issues:[]};
 const keys=['formatVersion','appVersion','exportedAt','tables'];
 const meta=typeof parsed.appVersion==='string'&&!!parsed.appVersion.trim()&&typeof parsed.exportedAt==='string'&&Number.isFinite(Date.parse(parsed.exportedAt))&&Object.keys(parsed).every(k=>keys.includes(k));
 if(!meta)return {...source,kind:'V15_UNRECOGNIZED',reason:'métadonnées V15 non conformes',eligible:false,tableAudit:[],extra:[],issues:[]};
 const tables=obj(parsed.tables)?parsed.tables:null, index=new Map(),audit=[],issues=[];
 const safeNumbers=v=>typeof v==='number'?Number.isFinite(v)&&!Object.is(v,-0)&&(!Number.isInteger(v)||Number.isSafeInteger(v)):v&&typeof v==='object'?Object.values(v).every(safeNumbers):true;
 for(const n of ALL_BACKUP_TABLES){
  if(!tables||!own(tables,n)){audit.push({table:n,status:'missing-unknown',rows:null});continue}
  const rows=tables[n];
  if(!Array.isArray(rows)){audit.push({table:n,status:'invalid-section',rows:null});continue}
  if(!schema[n]||typeof schema[n].keyPath!=='string')fail('schéma local inconnu: '+n);
  const seen=new Set(),key=schema[n].keyPath;let bad=false;
  for(const r of rows){
   const id=obj(r)&&own(r,key)?r[key]:undefined;
   if(!safeNumbers(r)||!(schema[n].auto?Number.isSafeInteger(id)&&id>0:typeof id==='string'&&!!id.trim())||seen.has(id)){bad=true;break}
   seen.add(id);
  }
  audit.push({table:n,status:bad?'quarantine-invalid-key-or-number':rows.length===0?'explicit-empty-unverified':'observed-unverified',rows:rows.length});
  if(!bad)index.set(n,seen);
 }
 const extra=tables?Object.keys(tables).filter(n=>!ALL_BACKUP_TABLES.includes(n)).sort():[];
 function relation(n,key,parent,val,row){
   if(!index.has(parent)){issues.push({table:n,row,key,parent,status:'unresolved-parent-section'});return}
   if(!index.get(parent).has(val))issues.push({table:n,row,key,parent,status:'reference-not-observed'});
 }
 for(const [n,key,parent] of [...required,...optional]){
  if(!index.has(n))continue;
  const must=required.some(x=>x[0]===n&&x[1]===key&&x[2]===parent);
  tables[n].forEach((r,i)=>{let val=r[key];if(val===undefined||val===null||val===''){if(must)issues.push({table:n,row:i,key,parent,status:'missing-required-reference'});return}relation(n,key,parent,val,i)});
 }
 if(index.has('lots'))tables.lots.forEach((r,i)=>{if(r.animal_ids!==undefined){if(!Array.isArray(r.animal_ids)){issues.push({table:'lots',row:i,key:'animal_ids',parent:'animals',status:'invalid-list'});return}for(const id of r.animal_ids)relation('lots','animal_ids','animals',id,i)}});
 const problem=new Set(issues.map(x=>x.table));
 for(const item of audit)if(problem.has(item.table)&&item.status==='observed-unverified')item.status='quarantine-unresolved-relation';
 return {...source,kind:tables?'V15_RECOGNIZED':own(parsed,'tables')?'V15_INVALID_INVENTORY':'V15_NO_INVENTORY',reason:tables?'extraction documentaire non fiable, jamais restauration':'aucun inventaire exploitable; original seulement',eligible:true,tableAudit:audit,extra,issues};
}
function payloads(parsed,report){
 // Keep only PRESENT sections, including invalid and extra values as inert evidence.
 // No invented [] for absent, no primary keys/generated business IDs.
 if(!obj(parsed.tables))return [];
 const known=new Map(report.tableAudit.map(r=>[r.table,r.status]));
 return Object.keys(parsed.tables).sort().map(name=>({name,status:known.get(name)??'quarantine-foreign-section',value:parsed.tables[name]}));
}
// Schema deliberately incompatible with OV business restoration. Only strings in
// documentary wrapper to preserve arbitrary old JSON as evidence, not live rows.
const VAULT_SCHEMA='ov-legacy-documentary-vault-v1';
const REQUIRED=['vault_record'];
const opts={expectedAppId:'OV',expectedSchemaVersion:VAULT_SCHEMA,requiredSections:REQUIRED};
const RETENTION_MS=24*60*60*1000;
const MAX_RAW=3*1024*1024; // Bound expansion within common 16MiB ciphertext input.
function base64(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)}
function from64(s){if(typeof s!=='string'||s.length>4*Math.ceil(MAX_RAW/3)||!(/^[A-Za-z0-9+/]*={0,2}$/).test(s))fail('source encodée invalide');const b=Uint8Array.from(atob(s),x=>x.charCodeAt(0));if(b.length>MAX_RAW||base64(b)!==s)fail('source base64 non canonique');return b}
function exact(o,ks){return obj(o)&&Object.keys(o).length===ks.length&&ks.every(k=>own(o,k))}
async function openNew(name){
 let created=false;const r=indexedDB.open(name,1);
 r.onupgradeneeded=e=>{if(e.oldVersion!==0){r.transaction.abort();return}created=true;r.result.createObjectStore('vault',{keyPath:'id'})};
 const conn=await req(r);if(!created){conn.close();fail('collision du nom; aucun remplacement')}return conn;
}
async function makeVault({name,original,report,sections,password}){
 const createdAt=new Date().toISOString(),expiresAt=new Date(Date.parse(createdAt)+RETENTION_MS).toISOString();
 const evidenceSha256=await sha(new TextEncoder().encode(canonical({report,sections})));
 const record={kind:'OV_DOCUMENTARY_VAULT_V1',name,createdAt,expiresAt,productionRestore:false,mergeAllowed:false,
   originalBase64:base64(original),reportJson:JSON.stringify(report),sectionsJson:JSON.stringify(sections),evidenceSha256};
 const backup=await createBackup({appId:'OV',schemaVersion:VAULT_SCHEMA,createdAt,sections:{vault_record:[record]}},{requiredSections:REQUIRED,maxBytes:MAX_PLAINTEXT_BYTES});
 // Reuse C7 crypto, no new cipher algorithm. No clear fallback.
 return encryptBackup(JSON.stringify(backup),password,opts);
}
async function read(conn,name,password){
 if([...conn.objectStoreNames].join(',')!=='vault')fail('ancien espace clair ou inconnu refusé');
 const tx=conn.transaction('vault','readonly'),finish=done(tx),rows=await req(tx.objectStore('vault').getAll());await finish;
 if(rows.length!==1||!exact(rows[0],['id','ciphertext'])||rows[0].id!=='encrypted'||typeof rows[0].ciphertext!=='string')fail('enregistrement chiffré absent/inconnu');
 const {payload}=await decryptBackup(rows[0].ciphertext,password,opts);
 if(payload.sections.vault_record.length!==1)fail('inventaire de coffre invalide');
 const x=payload.sections.vault_record[0],keys=['kind','name','createdAt','expiresAt','productionRestore','mergeAllowed','originalBase64','reportJson','sectionsJson','evidenceSha256'];
 if(!exact(x,keys)||x.kind!=='OV_DOCUMENTARY_VAULT_V1'||x.name!==name||x.productionRestore!==false||x.mergeAllowed!==false||x.createdAt!==payload.createdAt||
    !Number.isFinite(Date.parse(x.createdAt))||Date.parse(x.expiresAt)!==Date.parse(x.createdAt)+RETENTION_MS)fail('coffre incompatible ou interverti');
 // Expiry authenticated, no automatic expiry deletion or stale metadata trust.
 if(Date.now()>=Date.parse(x.expiresAt))fail('rétention expirée; suppression ciblée disponible');
 const original=from64(x.originalBase64),report=JSON.parse(x.reportJson),sections=JSON.parse(x.sectionsJson);
 if(!obj(report)||!Array.isArray(sections)||report.productionRestore!==false||report.mergeAllowed!==false||await sha(original)!==report.sourceSha256||
   await sha(new TextEncoder().encode(canonical({report,sections})))!==x.evidenceSha256)fail('contenu documentaire incohérent');
 if(report.sourceBytes!==original.length||!['V15_RECOGNIZED','V15_NO_INVENTORY','V15_INVALID_INVENTORY'].includes(report.kind)||canonical(payloads(parseStrict(original).parsed,report))!==canonical(sections))fail('sections documentaires non concordantes avec original brut');
 return {meta:{id:'review',kind:x.kind,productionRestore:false,mergeAllowed:false,report,original,evidenceSha256:x.evidenceSha256,createdAt:x.createdAt,expiresAt:x.expiresAt},sections};
}
export async function listQuarantines(){return (await indexedDB.databases()).map(x=>x.name).filter(validName).sort()}
export async function inspectQuarantine(name,password){
 if(!validName(name))fail('nom de coffre invalide ou ancien espace clair');
 if(!(await indexedDB.databases()).some(d=>d.name===name))fail('espace absent');
 const r=indexedDB.open(name);r.onupgradeneeded=()=>r.transaction.abort();const c=await req(r);
 try{return await read(c,name,password)}finally{c.close()}
}
async function removeOwned(name){
 if(!validName(name))fail('nom de coffre invalide');
 const r=indexedDB.deleteDatabase(name);
 return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('suppression bloquée'))});
}
export async function deleteQuarantine(name,{approved=false,confirmName,testSandbox=false}={}){
 if(testSandbox!==true||approved!==true||confirmName!==name||!validName(name))fail('suppression ciblée non approuvée');
 if(!(await indexedDB.databases()).some(d=>d.name===name))fail('espace absent');
 await removeOwned(name);
}
export async function extractHistorical({input,schema,expectedSourceSha256,approved=false,testSandbox=false,signal,password}){
 if(testSandbox!==true)fail('production bloquée; sandbox explicite requis');
 if(approved!==true)fail('approbation explicite requise');
 if(signal?.aborted)fail('annulé avant écriture');
 const original=new Uint8Array(input),s=structuredClone(schema);
 if(original.length>MAX_RAW)fail('archive trop grande pour le coffre de test (3 Mio)');
 const report=await analyzeHistorical(original,s);
 if(!report.eligible)fail(report.reason);
 if(expectedSourceSha256!==report.sourceSha256)fail('archive différente de l’aperçu');
 const sections=payloads(parseStrict(original).parsed,report);
 const name='DoulaOvinLegacyVault-'+crypto.randomUUID();
 // Password, format, integrity and size all checked before creating a DB.
 const ciphertext=await makeVault({name,original,report,sections,password});
 if(signal?.aborted)fail('annulé avant écriture');
 let conn,owned=false;
 try{
  conn=await openNew(name);owned=true;
  if(signal?.aborted)fail('annulé avant transaction');
  const tx=conn.transaction('vault','readwrite'),finish=done(tx);
  const abort=()=>{try{tx.abort()}catch{}};
  signal?.addEventListener('abort',abort,{once:true});
  try{tx.objectStore('vault').add({id:'encrypted',ciphertext});await finish;}
  catch(e){abort();await finish.catch(()=>{});throw e}
  finally{signal?.removeEventListener('abort',abort)}
  if(signal?.aborted)fail('annulé après transaction');
  const checked=await read(conn,name,password);
  if(canonical(checked.sections)!==canonical(sections)||checked.meta.report.sourceSha256!==report.sourceSha256||checked.meta.original.length!==original.length||
     !checked.meta.original.every((v,i)=>v===original[i]))fail('relecture discordante');
  if(signal?.aborted)fail('annulé après vérification');
  conn.close();conn=undefined;
  return {name,sourceSha256:report.sourceSha256,evidenceSha256:checked.meta.evidenceSha256,kind:report.kind,sections:sections.length,expiresAt:checked.meta.expiresAt,productionRestore:false,mergeAllowed:false};
 }catch(e){conn?.close();if(owned)await removeOwned(name);throw e}
}
