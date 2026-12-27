import {createBackup,verifyBackup} from './backup-core.mjs';
export const OV_SCHEMA='ovin-indexeddb-v15-export-readonly-v1';
export const OV_TABLES=Object.freeze(["animals","pesees","lots","ingredients","formulas","feeding_plans","health_records","reminder_overrides","farm_tasks","task_logs","vet_observations","gestations","mises_bas","issues_gestation","adoptions","historique_identification","compteurs_naissances","migration_meta","vet_diseases","vet_products","vet_cases","vet_interventions","death_records","death_rectification_logs","feed_products","feed_stock_batches","feed_stock_movements","animal_stays","boarding_allocations","owner_settlements"]);
export const OV_SECTIONS=Object.freeze([...OV_TABLES,'native_key_generators','undefined_fields','media_inventory','export_metadata']);
const AUTO=new Set(['pesees','lots','ingredients','formulas','feeding_plans','health_records','farm_tasks','task_logs','vet_observations','gestations','issues_gestation','adoptions','historique_identification','death_rectification_logs']);
const MAX_BYTES=12*1024*1024,MAX_ROWS=100000,enc=new TextEncoder(),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),bad=new Set(['__proto__','prototype','constructor']);
const fail=m=>{throw Error('OV_EXPORT: '+m)};
export const OV_OPTIONS={expectedAppId:'OV',expectedSchemaVersion:OV_SCHEMA,requiredSections:[...OV_SECTIONS]};
const byteSize=x=>enc.encode(JSON.stringify(x)).length;
function cloneRow(v,undefinedFields,mediaFields,table,rowKey){
 const stack=new Set();
 function visit(x,path,depth){
  if(depth>128)fail('profondeur excessive '+table);
  if(x===null||typeof x==='boolean')return x;
  if(typeof x==='string'){if(x.startsWith('data:')||(/^(https?:|file:|content:|blob:|\/)/i.test(x)&&path.some(p=>typeof p==='string'&&/(photo|atlas|notice|document|video|justificatif|piece|image|ref)/i.test(p))))mediaFields.push({table,rowKey,path,value:x});return x;}
  if(typeof x==='number'){if(!Number.isFinite(x)||Object.is(x,-0)||(Number.isInteger(x)&&!Number.isSafeInteger(x)))fail('nombre non JSON '+table);return x;}
  if(typeof x!=='object'||stack.has(x))fail('valeur non JSON ou cycle '+table);
  stack.add(x);
  try {
   if(Array.isArray(x)){if(Object.getPrototypeOf(x)!==Array.prototype||Reflect.ownKeys(x).length!==x.length+1)fail('tableau creux '+table);const a=[];for(let i=0;i<x.length;i++){const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d?.enumerable||!own(d,'value')||d.value===undefined)fail('entrée de liste non JSON '+table);a.push(visit(d.value,[...path,i],depth+1));}return a;}
   if(![Object.prototype,null].includes(Object.getPrototypeOf(x)))fail('objet non JSON '+table);
   const o={};for(const k of Reflect.ownKeys(x)){const d=Object.getOwnPropertyDescriptor(x,k);if(typeof k!=='string'||bad.has(k)||!d?.enumerable||!own(d,'value'))fail('propriété non JSON '+table);const p=[...path,k];if(d.value===undefined){undefinedFields.push({table,rowKey,path:p});continue;}o[k]=visit(d.value,p,depth+1);}return o;
  } finally{stack.delete(x);}
 }
 if(!v||typeof v!=='object'||Array.isArray(v))fail('ligne invalide '+table);
 return visit(v,[],0);
}
export function captureLocalReadOnly(connection) {
 if(!connection||connection.version!==150||connection.objectStoreNames.length!==OV_TABLES.length||!OV_TABLES.every(n=>connection.objectStoreNames.contains(n)))fail('schéma local attendu absent/inaccessible; aucun export partiel');
 return new Promise((resolve,reject)=>{
  const tx=connection.transaction([...OV_TABLES],'readonly'),sections=Object.fromEntries(OV_TABLES.map(n=>[n,[]])),undefinedFields=[],mediaFields=[],counterInventory=[];
  let fault,totalRows=0,bytes=0;
  const capturedAt=new Date().toISOString();
  const stop=e=>{if(!fault)fault=e instanceof Error?e:Error('Lecture interrompue');try{tx.abort()}catch{}};
  tx.onabort=()=>reject(fault??tx.error??Error('Lecture interrompue'));
  tx.onerror=()=>{if(!fault)fault=tx.error??Error('Lecture interrompue')};
  tx.oncomplete=()=>{if(fault){reject(fault);return}resolve({sections,undefinedFields,mediaFields,counterInventory:counterInventory.sort((a,b)=>a.table.localeCompare(b.table)),capturedAt,completedAt:new Date().toISOString(),totalRows})};
  try {
   for(const n of OV_TABLES){
    const s=tx.objectStore(n),auto=AUTO.has(n),keyPath=n==='death_records'?'animal_id':'id';
    if(s.keyPath!==keyPath||s.autoIncrement!==auto)fail('clé/schéma discordant '+n);
    const counter=auto?{table:n,nextKey:null,maxVisibleKey:null,state:'not-readable-in-readonly'}:null;if(counter)counterInventory.push(counter);
    const req=s.openCursor();
    req.onerror=()=>stop(req.error);
    req.onsuccess=()=>{try{const c=req.result;if(!c)return;
     if(++totalRows>MAX_ROWS)fail('limite lignes dépassée; aucun fichier partiel');
     const key=c.primaryKey;
     if(auto?(!Number.isSafeInteger(key)||key<=0):(typeof key!=='string'||!key.trim()))fail('clé non représentable '+n);
     if(c.value?.[keyPath]!==key)fail('clé primaire discordante '+n);
     const prev=undefinedFields.length,row=cloneRow(c.value,undefinedFields,mediaFields,n,key);
     bytes+=byteSize(row)+1;
     for(let i=prev;i<undefinedFields.length;i++)bytes+=byteSize(undefinedFields[i])+1;
     if(bytes>MAX_BYTES)fail('limite export local; aucun fichier partiel');
     sections[n].push(row);if(counter)counter.maxVisibleKey=counter.maxVisibleKey===null?key:Math.max(counter.maxVisibleKey,key);
     c.continue();
    }catch(e){stop(e)}};
   }
  }catch(e){stop(e)}
 });
}
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
async function inventoryMedia(fields){
 const out=[];for(const {value,...location} of fields){
  const match=/^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
  if(match){let raw;try{raw=atob(match[2]);if(btoa(raw)!==match[2])throw Error('base64')}catch{fail('média embarqué illisible '+location.table)}
   const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));try{out.push({...location,kind:'embedded-base64',mime:match[1],bytes:bytes.length,sha256:await digest(bytes)})}finally{bytes.fill(0)}
  }else out.push({...location,kind:'reference-only-or-unverified',bytes:null,sha256:null});
 }
 return out;
}
export async function exportOVReadOnly(dexie,appVersion){
 if(!globalThis.crypto?.subtle||!dexie?.isOpen?.())fail('base déjà ouverte et WebCrypto requis; aucun repli');
 const connection=dexie.backendDB();
 if(connection.name!=='DoulaOvinDB')fail('profil local attendu absent');
 const snap=await captureLocalReadOnly(connection);
 if(snap.counterInventory.length!==14)fail('inventaire compteurs discordant');
 const media=await inventoryMedia(snap.mediaFields);
 const sections={...snap.sections,native_key_generators:snap.counterInventory,undefined_fields:snap.undefinedFields,media_inventory:media,export_metadata:[{appVersion:String(appVersion),databaseVersion:15,source:'local-indexeddb-current-device',capturedAt:snap.capturedAt,completedAt:snap.completedAt,tableCount:30,totalRows:snap.totalRows,restorationQualified:false,relationsQualified:false,countersExact:false,remoteDataIncluded:false,localStorageIncluded:false,externalFilesIncluded:false,undefinedEncoding:'object-properties listed by table/rowKey/path; absent in JSON row only',notes:['nextKey not accessible in readonly; maxVisibleKey is not nextKey','cloud not queried; local rows only','localStorage preferences and daily meal configuration excluded','external media references retained as strings; files not retrieved','embedded base64 media hashes only where detected']} ]};
 const container=await createBackup({appId:'OV',schemaVersion:OV_SCHEMA,createdAt:new Date().toISOString(),sections},{requiredSections:[...OV_SECTIONS],maxBytes:MAX_BYTES});
 await verifyBackup(container,{...OV_OPTIONS,maxBytes:MAX_BYTES});
 return {container,summary:{tables:30,rows:snap.totalRows,counters:14,undefinedProperties:snap.undefinedFields.length,embeddedFiles:media.filter(m=>m.kind==='embedded-base64').length,externalOrUnverified:media.filter(m=>m.kind!=='embedded-base64').length,sha256:container.manifest.sha256}};
}
export function ovExportFilename(now=new Date(),id=crypto.randomUUID()){if(!/^[a-f0-9-]{36}$/.test(id))fail('identifiant fichier non valide');return 'DoulaOvin-export-v1-'+now.toISOString().replace(/[:.]/g,'-')+'-'+id+'.encrypted.json'}
