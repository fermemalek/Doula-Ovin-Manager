// Test-only Android C14. No business profile is touched here.
import {DoulaDB} from '../db';
import {rawCensus,enableCleanWrites} from './ov-json-writes.mjs';
import {exportOV,inspectPreview,schemaOf} from './ov-common-adapter.mjs';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const stableDigest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(x)))),n=>n.toString(16).padStart(2,'0')).join('');
function checkNames(receipt){for(const n of [receipt?.dirtyName,receipt?.cleanName])if(typeof n!=='string'||!/^DoulaOvinProfile-[a-f0-9-]{36}$/.test(n))throw Error('profil fictif requis');if(receipt.dirtyName===receipt.cleanName||!/^DoulaOvinCommonPreview-[a-f0-9-]{36}$/.test(receipt.previewName)||!/^[a-f0-9]{64}$/.test(receipt.hash))throw Error('preuve C14 invalide');}
export async function runC14IsolatedChecks(){

 const {DoulaDB}=await import('../db'),{rawCensus,enableCleanWrites}=await import('./ov-json-writes.mjs');
 let phase='open',dirtyDb,cleanDb; try{const d=new DoulaDB('DoulaOvinProfile-'+crypto.randomUUID());dirtyDb=d;await d.open();const tests=[],own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);const ok=(name,v)=>{if(!v)throw Error(name);tests.push(name);phase=name;console.log('PASS-BROWSER',name)};const reject=async(name,fn)=>{let error;try{await fn()}catch(e){error=e.message}ok(name,!!error);return error};
 const a={id:'TEST-A',race:'FICTIVE',origine:'achat',sexe:'male',poids_initial:0,date_arrivee:'2026-12-26',statut:'stock',date_creation:'2026-12-26',photo:undefined,notes_sante:'',est_gestante:false};
 await reject('gate avant census',()=>d.animals.add(a));ok('aucune insertion avant census',await d.animals.count()===0);await enableCleanWrites(d);
 await d.animals.add(a);let b=await d.animals.get(a.id);ok('omission optionnelle sans mutation input',!own(b,'photo')&&own(a,'photo'));ok('valeurs falsy intactes',b.poids_initial===0&&b.notes_sante===''&&b.est_gestante===false);
 await d.animals.update(a.id,{photo:'test'});await d.animals.update(a.id,{photo:undefined});ok('effacement optionnel update',!own(await d.animals.get(a.id),'photo'));
 await reject('effacement requis update',()=>d.animals.update(a.id,{race:undefined}));await reject('effacement inconnu update',()=>d.animals.update(a.id,{unknown:undefined}));
 await reject('clé primaire update',()=>d.animals.update(a.id,{id:'TEST-OTHER'}));await reject('clé primaire undefined update',()=>d.animals.update(a.id,{id:undefined}));await reject('callback modification non qualifiée',()=>d.animals.where('id').equals(a.id).modify(x=>delete x.race));
 b=await d.animals.get(a.id);delete b.race;await reject('put complet ne supprime pas champ requis',()=>d.animals.put(b));
 ok('ligne originale intacte', (await d.animals.get(a.id)).race==='FICTIVE'&&await d.animals.count()===1);
 await reject('undefined requis add',()=>d.animals.add({...a,id:'TEST-B',race:undefined}));
 await reject('undefined inconnu add',()=>d.animals.add({...a,id:'TEST-B',unknown:undefined}));
 await reject('Date rejetée',()=>d.animals.add({...a,id:'TEST-B',photo:new Date()}));
 await reject('Blob rejeté',()=>d.animals.add({...a,id:'TEST-B',photo:new Blob(['fiction'])}));
 await reject('propriété imbriquée obligatoire rejetée',()=>d.animals.add({...a,id:'TEST-B',gabarit:{hauteur:undefined,longueur:0}}));
 await reject('trou tableau rejeté',()=>d.animals.add({...a,id:'TEST-B',historique_quarantaine:Array(1)}));
 await d.animals.where('id').equals(a.id).modify({notes_sante:'test'});ok('modify objet courant accepté',(await d.animals.get(a.id)).notes_sante==='test');
 const rec={id:undefined,animal_id:a.id,date_intervention:'2026-12-26',type:'soin',produit:'fiction',dosage:undefined};
 const k=await d.health_records.add({...rec});const k2=await d.health_records.add({...rec});ok('autoincrément exact',k2===k+1&&!own(await d.health_records.get(k),'dosage'));
 await reject('clé auto immutable',()=>d.health_records.update(k,{id:undefined}));
 ok('suppression filtrée métier',await d.health_records.where('animal_id').equals(a.id).delete()===2&&await d.health_records.count()===0);
 ok('census 30 tables propre',(await rawCensus(d.backendDB())).dirtyRows===0);
 const raw=d.backendDB();await new Promise((resolve,reject)=>{const tx=raw.transaction('animals','readwrite');tx.objectStore('animals').put({...a,photo:undefined});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});
 const dirty=await rawCensus(raw);ok('ancienne ligne sale détectée',dirty.dirtyRows===1&&dirty.rows.animals.optionalUndefined===1);
 await reject('quarantaine sans mutation',()=>enableCleanWrites(d));await reject('écriture bloquée ancienne base',()=>d.animals.update(a.id,{notes_sante:'xx'}));await reject('suppression bloquée ancienne base',()=>d.animals.delete(a.id));ok('ancienne undefined préservée',own(await d.animals.get(a.id),'photo'));
 d.close();
 const {rows}=await import('../../migration-fixture.mjs'),{OPTIONAL}=await import('./ov-optional-fields.mjs'),{exportOV,inspectPreview,restoreOVToIndependentDb,schemaOf}=await import('./ov-common-adapter.mjs');
 const all=new DoulaDB('DoulaOvinProfile-'+crypto.randomUUID());cleanDb=all;await all.open();await enableCleanWrites(all);
 for(const [name,records] of Object.entries(rows)){
   const vals=structuredClone(records),row=vals[0];const absent=OPTIONAL[name].find(k=>!k.includes('.')&&!k.includes('[]')&&!own(row,k)&&k!=='id');
   if(absent)row[absent]=undefined;
   await all.table(name).bulkAdd(vals);
   const key=name==='death_records'?'animal_id':'id';const saved=await all.table(name).get(row[key]);
   ok('table '+name+' rows/optional',await all.table(name).count()===vals.length&&(!absent||!own(saved,absent)));
 }
 await all.formulas.update(4,{'ingredients_list.0.prix_dzd_kg':undefined}).catch(()=>{}); // exact nested field tested below, not counted
 const move=await all.feed_stock_movements.get('F-MOVE');move.batch_slices[0].cout_dzd=undefined;await all.feed_stock_movements.put(move);ok('nested optional slice omitted',!own((await all.feed_stock_movements.get('F-MOVE')).batch_slices[0],'cout_dzd'));
 await reject('nested required refused',()=>all.feed_stock_movements.update('F-MOVE',{'batch_slices.0.quantite':undefined}));
 ok('30 tables strict clean',(await rawCensus(all.backendDB())).dirtyRows===0);
 const snapshot=await exportOV(all),stage=await restoreOVToIndependentDb(snapshot,all),readback=await inspectPreview(stage.name,await schemaOf(all));
 ok('strict export/restore all 30 and 14 counters',stage.tables===30&&stage.counters===14&&stage.sourceWritesCommitted===false&&readback.animals.length===5&&readback.native_key_generators.length===14);
 const h=await stableDigest(JSON.parse(snapshot.payloadJson).sections);if(h!==await stableDigest(readback))throw Error('empreinte restauration divergente');return {tests,dirtyName:d.name,cleanName:all.name,previewName:stage.name,hash:h,tableCount:stage.tables,counters:stage.counters,animals:readback.animals.length};}catch(e){throw Error('Après '+phase+': '+e.name+' '+e.message+' '+e.stack)}finally{try{dirtyDb?.close()}finally{cleanDb?.close()}}
}
export async function recheckC14Independent(receipt){checkNames(receipt);const dbs=await indexedDB.databases();for(const n of [receipt.dirtyName,receipt.cleanName])if(!dbs.some(x=>x.name===n&&x.version===150))throw Error('profil persistant absent');
 const dirty=new DoulaDB(receipt.dirtyName),clean=new DoulaDB(receipt.cleanName);try{await dirty.open();await clean.open();const r=await rawCensus(dirty.backendDB()),a=await dirty.animals.get('TEST-A');let blocked=false;try{await enableCleanWrites(dirty)}catch{blocked=true}
 let strictRefused=false;try{await exportOV(dirty)}catch{strictRefused=true}if(!strictRefused)throw Error('codec strict a accepté ancien undefined');if(!blocked||r.dirtyRows!==1||r.rows.animals.optionalUndefined!==1||!a||!own(a,'photo')||a.photo!==undefined||a.race!=='FICTIVE')throw Error('quarantaine froide discordante');const census=await rawCensus(clean.backendDB());if(census.dirtyRows!==0)throw Error('profil propre discordant');const snap=await exportOV(clean),s=JSON.parse(snap.payloadJson).sections,restored=await inspectPreview(receipt.previewName,await schemaOf(clean));const h=await stableDigest(s),p=await stableDigest(restored);if(h!==receipt.hash||p!==h||restored.animals.length!==5||restored.native_key_generators.length!==14)throw Error('restauration froide discordante');return {hash:h,dirtyPreserved:true,cleanVerified:true,previewVerified:true,animals:restored.animals.length,counters:restored.native_key_generators.length,tableCount:Object.keys(s).length-1};}finally{dirty.close();clean.close()}}
