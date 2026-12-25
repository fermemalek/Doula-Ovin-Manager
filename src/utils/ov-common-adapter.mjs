// C6 candidate: common envelope, read-only export and cold independent preview.
// No function here replaces a live herd, nor connects to Firebase.
import {createBackup,verifyBackup} from './backup-core.mjs';
import {ALL_BACKUP_TABLES,previewLegacyRecovery} from './backupRestore';
export const OV_SCHEMA='ovin-indexeddb-v15-native-keys-v1';
export const OV_SECTIONS=[...ALL_BACKUP_TABLES,'native_key_generators'];
const PREVIEW_META="__ov_common_preview_meta";
const fail=m=>{throw Error('OV_BACKUP: '+m)};
const owns=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const canonical=x=>JSON.stringify(x,(_,v)=>obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const reqResult=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const completion=tx=>new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Transaction aborted'));tx.onerror=()=>{}});
export async function schemaOf(dexie){
  await dexie.open();const connection=dexie.backendDB();
  if(connection.objectStoreNames.length!==ALL_BACKUP_TABLES.length||!ALL_BACKUP_TABLES.every(n=>connection.objectStoreNames.contains(n)))fail('unexpected source schema inventory');
  const tx=connection.transaction(ALL_BACKUP_TABLES,'readonly');
  const schema=Object.fromEntries(ALL_BACKUP_TABLES.map(name=>{
    const store=tx.objectStore(name);
    const indexes=Array.from(store.indexNames).map(indexName=>{const i=store.index(indexName);return {name:i.name,keyPath:i.keyPath,unique:i.unique,multiEntry:i.multiEntry}});
    return [name,{keyPath:store.keyPath,auto:store.autoIncrement,indexes}];
  }));
  await completion(tx);return schema;
}
// Snapshot and next native keys in one source readwrite transaction, deliberate abort.
// Read and probe all stores; no generated key or witness survives the abort.
export function captureNative(connection,schema){
  return new Promise((resolve,reject)=>{
    const tx=connection.transaction(ALL_BACKUP_TABLES,'readwrite');
    const sections={}; const counters=[];let pending=ALL_BACKUP_TABLES.length;let deliberate=false;let fault;
    tx.onabort=()=>deliberate&&!fault?resolve({...sections,native_key_generators:counters.sort((a,b)=>a.table.localeCompare(b.table))}):reject(fault??tx.error??Error('OV snapshot aborted unexpectedly'));
    tx.oncomplete=()=>reject(Error('OV snapshot unexpected commit'));
    function done(){if(--pending===0){deliberate=true;tx.abort()}}
    function error(e){fault=e.target.error??Error('OV read/probe failed');}
    try{
      for(const n of ALL_BACKUP_TABLES){
        const s=tx.objectStore(n), read=s.getAll();read.onerror=error;
        read.onsuccess=()=>{
          sections[n]=read.result;
          if(!schema[n].auto){done();return}
          try{
            const r=s.add({});r.onerror=error;
            r.onsuccess=()=>{const nextKey=r.result;if(!Number.isSafeInteger(nextKey)||nextKey<1){fault=Error('Unsupported native key generator');tx.abort();return}counters.push({table:n,nextKey});done()};
          }catch(e){fault=e;tx.abort()}
        };
      }
    }catch(e){fault=e;tx.abort()}
  });
}
export function validateOVDomain(sections,schema,{checkCounters=true}={}){
  const keys={};
  for(const n of ALL_BACKUP_TABLES){
    const rows=sections[n],key=schema[n].keyPath;
    if(typeof key!=='string')fail('unsupported compound primary key');
    const ids=new Set();
    for(const r of rows){
      if(!obj(r)||!owns(r,key))fail('missing primary key '+n);
      const id=r[key];
      if(schema[n].auto ? !Number.isSafeInteger(id)||id<=0 : typeof id!=='string'||!id.trim()) fail('invalid primary key '+n);
      if(ids.has(id))fail('duplicate primary key '+n);
      ids.add(id);
    }
    keys[n]=ids;
  }
  for(const [n,k,p] of [
    ['feed_stock_batches','product_id','feed_products'],['feed_stock_movements','product_id','feed_products'],
    ['boarding_allocations','movement_id','feed_stock_movements'],['animal_stays','animal_id','animals'],
    ['health_records','animal_id','animals'],['pesees','animal_id','animals']
  ])for(const r of sections[n])if(!keys[p].has(r[k]))fail('orphan FK '+n+'.'+k);
  // Additional unambiguous link checks when supplied by schema rows; do not
  // invent mandatory links for historical/optional records.
  for(const [n,k,p] of [['gestations','animal_id','animals'],['reminder_overrides','animal_id','animals'],
    ['vet_observations','animal_id','animals'],['feeding_plans','lot_id','lots'],
    ['mises_bas','mere_id','animals'],['mises_bas','pere_id','animals'],['mises_bas','gestation_id','gestations'],
    ['issues_gestation','animal_id','animals'],['issues_gestation','gestation_id','gestations'],
    ['adoptions','agneau_id','animals'],['historique_identification','animal_id','animals'],
    ['animals','id_mere','animals'],['animals','id_pere','animals'],
    ['death_records','animal_id','animals'],['death_rectification_logs','animal_id','animals'],
    ['boarding_allocations','animal_id','animals']]){
    for(const r of sections[n])if(r[k]!==undefined&&r[k]!==null&&r[k]!==''&&!keys[p].has(r[k]))fail('orphan FK '+n+'.'+k);
  }
  for(const r of sections.lots)if(r.animal_ids!==undefined&&(!Array.isArray(r.animal_ids)||r.animal_ids.some(id=>!keys.animals.has(id))))fail('orphan FK lots.animal_ids');
  if(!checkCounters)return;
  const autos=ALL_BACKUP_TABLES.filter(n=>schema[n].auto), counters=sections.native_key_generators;
  if(counters.length!==autos.length)fail('native counter inventory mismatch');
  const seen=new Set();
  for(const c of counters){
    if(!obj(c)||Object.keys(c).length!==2||!owns(c,'table')||!owns(c,'nextKey')||!autos.includes(c.table)||seen.has(c.table)||!Number.isSafeInteger(c.nextKey)||c.nextKey<1)fail('invalid native counter');
    seen.add(c.table);
    for(const id of keys[c.table])if(id>=c.nextKey)fail('counter not ahead of visible keys '+c.table);
  }
}
export async function exportOV(dexie){
  const schema=await schemaOf(dexie),sections=await captureNative(dexie.backendDB(),schema);
  validateOVDomain(sections,schema);
  return createBackup({appId:'OV',schemaVersion:OV_SCHEMA,createdAt:new Date().toISOString(),sections},{requiredSections:OV_SECTIONS});
}
export async function previewOV(container,schema){
  const payload=await verifyBackup(container,{expectedAppId:'OV',expectedSchemaVersion:OV_SCHEMA,requiredSections:OV_SECTIONS});
  validateOVDomain(payload.sections,schema);
  return payload;
}
export function previewLegacyV15Only(bytes){return previewLegacyRecovery(bytes)}
function createNew(name,schema){
  return new Promise((resolve,reject)=>{
    let created=false;const request=indexedDB.open(name,1);
    request.onupgradeneeded=e=>{
      if(e.oldVersion!==0){request.transaction.abort();return;}
      created=true;
      const d=request.result;
      d.createObjectStore(PREVIEW_META,{keyPath:"id"});
      for(const n of ALL_BACKUP_TABLES){const s=d.createObjectStore(n,{keyPath:schema[n].keyPath,autoIncrement:schema[n].auto});
        for(const i of schema[n].indexes)s.createIndex(i.name,i.keyPath,{unique:i.unique,multiEntry:i.multiEntry});}
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{if(!created){request.result.close();reject(Error('OV staging name collision'));return}resolve(request.result)};
    request.onblocked=()=>reject(Error('OV staging open blocked'));
  });
}
export async function removePreview(name){
  if(!/^DoulaOvinCommonPreview-[a-f0-9-]{36}$/.test(name))fail('not a staging database');
  return new Promise((resolve,reject)=>{let r=indexedDB.deleteDatabase(name);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('staging deletion blocked'))});
}
export async function inspectPreview(name,schema){
  if(!/^DoulaOvinCommonPreview-[a-f0-9-]{36}$/.test(name))fail('not a staging database');
  // Do not create missing staging databases.
  if(!(await indexedDB.databases()).some(d=>d.name===name))fail('preview absent');
  const open=indexedDB.open(name);open.onupgradeneeded=()=>open.transaction.abort();
  let c=await reqResult(open);
  try{
    if(!c.objectStoreNames.contains(PREVIEW_META))fail('incomplete preview – marker missing');
    const tx=c.transaction(PREVIEW_META,'readonly'),done=completion(tx);
    const marker=await reqResult(tx.objectStore(PREVIEW_META).get('verified'));
    await done;
    if(!marker||marker.status!=='verified'||!/^([a-f0-9]{64})$/.test(marker.sourceSha256))fail('incomplete preview – marker missing');
    return await captureNative(c,schema)
  }finally{c.close()}
}
// Cold restoration to a genuinely new native DB; return name only after
// exact stable comparison of rows + counters. Source never replaced.
export async function restoreOVToIndependentDb(container,dexie){
  const frozen=structuredClone(container);
  const schema=await schemaOf(dexie);
  const payload=await previewOV(frozen,schema);
  const name='DoulaOvinCommonPreview-'+crypto.randomUUID();
  if(name===dexie.name)fail('unsafe target');
  let conn;let owned=false;
  try{
    conn=await createNew(name,schema);owned=true;
    const tx=conn.transaction(ALL_BACKUP_TABLES,'readwrite'),end=completion(tx);
    try{
      for(const n of ALL_BACKUP_TABLES){
        const s=tx.objectStore(n);
        for(const row of payload.sections[n])s.add(row);
        if(schema[n].auto){
          const c=payload.sections.native_key_generators.find(c=>c.table===n);
          // If target key generator needs to advance beyond existing rows,
          // add then delete a temporary explicit key in the same transaction.
          const max=payload.sections[n].reduce((v,r)=>Math.max(v,r[schema[n].keyPath]),0);
          if(c.nextKey-1>max){
            const marker=c.nextKey-1;s.add({[schema[n].keyPath]:marker});s.delete(marker);
          }
        }
      }
    }catch(e){tx.abort();await end.catch(()=>{});throw e}
    await end;
    const actual=await captureNative(conn,schema);
    validateOVDomain(actual,schema);
    for(const n of OV_SECTIONS)if(canonical(actual[n])!==canonical(payload.sections[n]))fail('cold readback mismatch '+n);
    // Only committed success marker grants access to inspectPreview.
    // A power loss before this commit leaves an isolated non-adoptable orphan.
    const meta=conn.transaction(PREVIEW_META,'readwrite'),metaDone=completion(meta);
    try{meta.objectStore(PREVIEW_META).add({id:'verified',status:'verified',sourceSha256:frozen.manifest.sha256})}
    catch(e){meta.abort();await metaDone.catch(()=>{});throw e}
    await metaDone;
    conn.close();conn=undefined;
    return {name,rows:ALL_BACKUP_TABLES.reduce((a,n)=>a+actual[n].length,0),tables:ALL_BACKUP_TABLES.length,counters:actual.native_key_generators.length,sourceWritesCommitted:false,productionRestore:false};
  }catch(e){
    conn?.close();
    if(owned){try{await removePreview(name)}catch{throw Error('OV staging failed; cleanup not confirmed: '+name)}}
    throw e;
  }
}
