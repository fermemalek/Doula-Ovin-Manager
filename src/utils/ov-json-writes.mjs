import {OPTIONAL} from './ov-optional-fields.mjs';
const forbidden=new Set(['__proto__','prototype','constructor']),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),gates=new WeakMap();
const fail=m=>{throw new TypeError('OV_JSON_WRITE: '+m)};
export function cleanCompleteRecord(table,input,onOmit=()=>{}){
 if(!own(OPTIONAL,table))fail('table non répertoriée');const allowed=new Set(OPTIONAL[table]),stack=new Set();
 function walk(v,path,depth){if(depth>128)fail('profondeur excessive');if(v===null||typeof v==='boolean'||typeof v==='string')return v;if(typeof v==='number'){if(!Number.isFinite(v)||Object.is(v,-0)||(Number.isInteger(v)&&!Number.isSafeInteger(v)))fail('nombre non représentable');return v}if(typeof v!=='object')fail('valeur non JSON '+path);if(stack.has(v))fail('cycle');stack.add(v);try{
  if(Array.isArray(v)){if(Object.getPrototypeOf(v)!==Array.prototype||Reflect.ownKeys(v).length!==v.length+1)fail('liste creuse ou propriété supplémentaire '+path);const result=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d?.enumerable||!own(d,'value'))fail('entrée de liste non JSON '+path);result.push(walk(d.value,path+'[]',depth+1))}return result;}
  if(![Object.prototype,null].includes(Object.getPrototypeOf(v)))fail('objet non JSON '+path);const out={};for(const k of Reflect.ownKeys(v)){if(typeof k!=='string'||forbidden.has(k)||k.includes('.')||k.includes('[')||k.includes(']'))fail('clé interdite ou ambiguë');const d=Object.getOwnPropertyDescriptor(v,k);if(!d?.enumerable||!own(d,'value'))fail('propriété non JSON');const p=path?path+'.'+k:k;
   if(d.value===undefined){if(!allowed.has(p))fail('undefined non optionnel '+p);onOmit(p);continue}out[k]=walk(d.value,p,depth+1)}return out;
 }finally{stack.delete(v)}}
 if(!input||typeof input!=='object'||Array.isArray(input))fail('ligne non objet');return walk(input,'',0);
}
export function rawCensus(connection,{maxRows=500000}={}){
 if(!Number.isSafeInteger(maxRows)||maxRows<1)fail('limite census invalide');const tables=Object.keys(OPTIONAL);if(connection.objectStoreNames.length!==tables.length||!tables.every(t=>connection.objectStoreNames.contains(t)))fail('schéma inattendu');
 return new Promise((resolve,reject)=>{const tx=connection.transaction(tables,'readonly'),rows=Object.fromEntries(tables.map(t=>[t,{rows:0,dirtyRows:0,optionalUndefined:0,invalidRows:0}]));let total=0,fault;tx.oncomplete=()=>resolve({rows,total,dirtyRows:Object.values(rows).reduce((a,x)=>a+x.dirtyRows,0),invalidRows:Object.values(rows).reduce((a,x)=>a+x.invalidRows,0),writesCommitted:false});tx.onerror=()=>{};tx.onabort=()=>reject(fault??tx.error??Error('Census aborté'));
 for(const t of tables){const c=tx.objectStore(t).openCursor();c.onerror=()=>{fault=c.error;try{tx.abort()}catch{}};c.onsuccess=()=>{const cur=c.result;if(!cur)return;if(++total>maxRows){fault=Error('Limite census, aucune mutation');tx.abort();return;}const r=rows[t];r.rows++;let n=0;try{cleanCompleteRecord(t,cur.value,()=>n++);if(n){r.dirtyRows++;r.optionalUndefined+=n}}catch{r.invalidRows++;r.dirtyRows++;r.optionalUndefined+=n}cur.continue()}}
 });
}
function checkDeleteSpecs(table,req){
 const allowed=new Set(OPTIONAL[table]??[]);const specs=[req.changeSpec,...(req.updates?.changeSpecs??[])].filter(Boolean);
 for(const spec of specs)for(const k of Reflect.ownKeys(spec)){const d=Object.getOwnPropertyDescriptor(spec,k);if(typeof k!=='string'||!d||!own(d,'value'))fail('update metadata non JSON');if(k==='id'||k.startsWith('id.'))fail('clé primaire immuable');if(d.value!==undefined)continue;const path=k.split('.').reduce((p,s)=>/^\d+$/.test(s)?p+'[]':p?p+'.'+s:s,'');if(!allowed.has(path))fail('effacement non optionnel '+path)}
}
function assertNoRequiredRemoval(table,before,after){
 const allowed=new Set(OPTIONAL[table]??[]);const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
 const identity=v=>{if(!plain(v))return null;for(const k of ['ingredient_id','batch_id','id'])if(typeof v[k]==='string'||typeof v[k]==='number')return k+':'+v[k];return null};
 function walk(a,b,path){if(plain(a)&&plain(b)){for(const k of Object.keys(a)){const p=path?path+'.'+k:k;if(!own(b,k)){if(p==='id'||!allowed.has(p))fail('suppression champ existant non optionnel '+p);continue;}walk(a[k],b[k],p)}return}if(Array.isArray(a)&&Array.isArray(b)){for(let i=0;i<a.length;i++){const id=identity(a[i]);if(id!==null){const at=b.findIndex(x=>identity(x)===id);if(at>=0)walk(a[i],b[at],path+'[]');}else if(a.length===b.length)walk(a[i],b[i],path+'[]');}}}
 walk(before,after,'');
}
export function installTestJsonWrites(dexie,authorized){
 if(authorized!==true)fail('build/runtime TEST requis');if(gates.has(dexie))fail('middleware déjà installé');
 const gate={connection:null};gates.set(dexie,gate);
 // Qualify only object updates, not arbitrary modify callbacks, except Dexie's own deletion path.
 const proto=dexie.Collection.prototype,origModify=proto.modify,origDelete=proto.delete,deleting=new WeakSet();
 proto.modify=function(changes){if(typeof changes==='function'){if(!deleting.has(this))fail('modify callback non qualifié');return origModify.call(this,changes)}checkDeleteSpecs(this._ctx.table.name,{changeSpec:changes});return origModify.call(this,changes)};
 proto.delete=function(...args){deleting.add(this);try{return origDelete.apply(this,args)}finally{deleting.delete(this)}};
 
 dexie.use({stack:'dbcore',name:'OVStrictWriteBoundary-test',level:-2,create:down=>({table:name=>{const t=down.table(name);return {...t,mutate(req){
 if(!gate.connection||req.trans.db!==gate.connection)fail('Census propre requis avant mutation');
 if(req.type==='add'||req.type==='put'){
 if(req.type==='put')checkDeleteSpecs(name,req);
 const values=req.values.map(v=>cleanCompleteRecord(name,v)),next={...req,values};if(req.type==='add'||!values.length)return t.mutate(next);
 const positions=[],keys=[],seen=new Set();for(let i=0;i<values.length;i++){const key=req.keys?.[i]??t.schema.primaryKey.extractKey?.(values[i]);if(key===undefined)continue;if(typeof key!=='string'&&typeof key!=='number')fail('clé put non supportée');if(seen.has(key))fail('clé put dupliquée');seen.add(key);positions.push(i);keys.push(key)}if(!keys.length)return t.mutate(next);
 return t.getMany({trans:req.trans,keys}).then(old=>{if(old.length!==keys.length)fail('lecture préalable discordante');for(let j=0;j<old.length;j++)if(old[j]!==undefined)assertNoRequiredRemoval(name,old[j],values[positions[j]]);return t.mutate(next)});
 }
 return t.mutate(req)
 }}}})});
}
export async function enableCleanWrites(dexie){const gate=gates.get(dexie);if(!gate)fail('middleware TEST absent');gate.connection=null;const c=dexie.backendDB();const report=await rawCensus(c);if(report.dirtyRows||report.invalidRows)fail('Profil existant non compatible: quarantaine sans modification; lignes sales='+report.dirtyRows+', invalides='+report.invalidRows+', tables='+Object.entries(report.rows).filter(([,x])=>x.dirtyRows).map(([t])=>t).join(','));if(dexie.backendDB()!==c)fail('connexion changée');gate.connection=c;return report;}
