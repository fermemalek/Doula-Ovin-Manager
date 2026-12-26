import {checkState,validName} from './ov-profile-guards.mjs';
export const LOCK='fm-ov-profile-test-switch-v1';
const REG='DoulaOvinProfileTestRegistry-v1',STORE='state',KEY='pointer';
export const INITIAL=()=>({epoch:0,active:'DoulaOvinDB',prepared:null,previous:null,activationHash:null});
let bootName='DoulaOvinDB',bootSet=false;
export function bootProfileName(){return bootName;}
export function setBootProfileName(name){if(bootSet||!validName(name))throw Error('Sélection profil non valide');bootName=name;bootSet=true;}
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(REG,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Registre bloqué'))})}
function checked(row){const s=row??INITIAL();checkState(s);if(s.active!=='DoulaOvinDB'&&(!s.previous||!validName(s.previous.name)||s.previous.name===s.active||!/^([a-f0-9]{64})$/.test(s.previous.hash)||!/^([a-f0-9]{64})$/.test(s.activationHash)))throw Error('Pointeur profil invalide');return s;}
export async function readRegistry(){const con=await open();try{return await new Promise((resolve,reject)=>{const r=con.transaction(STORE,'readonly').objectStore(STORE).get(KEY);r.onsuccess=()=>{try{resolve(checked(r.result))}catch(e){reject(e)}};r.onerror=()=>reject(r.error)})}finally{con.close()}}
export async function casRegistry(old,next){checked(next);if(next.epoch!==old.epoch+1)throw Error('Epoch non monotone');const con=await open();try{return await new Promise((resolve,reject)=>{const tx=con.transaction(STORE,'readwrite'),st=tx.objectStore(STORE);let error;const req=st.get(KEY);req.onsuccess=()=>{try{const actual=checked(req.result);if(actual.epoch!==old.epoch||actual.active!==old.active){error=Error('Conflit registre');tx.abort();return;}st.put(next,KEY);}catch(e){error=e;tx.abort();}};tx.oncomplete=()=>resolve(next);tx.onabort=()=>reject(error??tx.error??Error('Bascule abortée'));tx.onerror=()=>{};})}finally{con.close()}}
export function withProfileLock(mode,fn){if(!navigator.locks)throw Error('Web Locks requis; aucune bascule');return navigator.locks.request(LOCK,{mode,ifAvailable:true},lock=>{if(!lock)throw Error('Fermer les autres instances Doula Ovin');return fn(lock)})}
