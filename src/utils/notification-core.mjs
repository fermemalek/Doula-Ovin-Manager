/** Pure planner + isolated adapter bridge. No timer, permission or native API invoked here. */
export const APPS=Object.freeze(['AG','OV','AM','VA','CO']);
const bad=(m)=>{throw new TypeError('FM_NOTIF: '+m);};
const keys=(o)=>Object.keys(o??{});
const positive=(n)=>Number.isSafeInteger(n)&&n>=0;
const text=(s)=>typeof s==='string'&&s.trim().length>0&&s.length<=256;
const appCheck=(x)=>{if(!APPS.includes(x))bad('appId inconnu');};
const iso=(v)=>{
 const match=typeof v==='string'&&/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(v);
 if(!match)bad('date avec fuseau explicite requise');
 const [,y,m,d,h,min,sec,sign,oh,om]=match;const year=+y,month=+m,day=+d;
 const leap=year%4===0&&(year%100!==0||year%400===0);
 const ms=Date.parse(v);
 if(!Number.isFinite(ms)||month<1||month>12||day<1||day>[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1]||+h>23||+min>59||+sec>59||+oh>23||+om>59)bad('date impossible');
 return ms;
};
const utc=(ms)=>new Date(ms).toISOString();
export function nativeId(key){
 if(typeof key!=='string')bad('clé invalide');
 let hash=2166136261;
 for(const b of new TextEncoder().encode(key)){hash^=b;hash=Math.imul(hash,16777619);}
 return (hash>>>0)%2147483646+1;
}
function keyOf(appId,recordId,occurrence){return JSON.stringify([appId,recordId,occurrence]);}
function spec(event,appId,now,prefs,restore){
 if(!event||typeof event!=='object'||event.appId!==appId)bad('événement hors application');
 if(!text(event.recordId)||!text(event.occurrence)||!positive(event.revision))bad('identité ou révision invalide');
 if(!['scheduled','completed','cancelled','deleted','draft'].includes(event.status))bad('statut invalide');
 if(!text(event.title))bad('titre manquant');
 if(event.urgent!==undefined&&typeof event.urgent!=='boolean')bad('urgence invalide');
 if(event.approved!==undefined&&typeof event.approved!=='boolean')bad('approbation invalide');
 const due=iso(event.dueAt),key=keyOf(appId,event.recordId,event.occurrence),id=nativeId(key);
 const normalized={appId,key,id,revision:event.revision,dueAt:utc(due),title:event.title,urgent:event.urgent===true,approved:event.approved===true,status:event.status};
 // Restoration never catches up expired data. Ordinary scheduling also omits stale items.
 let state='ready';
 if(event.status!=='scheduled')state='inactive';
 else if(!normalized.approved)state='unapproved';
 else if(due<=now)state=restore?'restored-expired':'expired';
 else if(!prefs.enabled)state='disabled';
 else if(!prefs.notificationPermission)state='blocked-permission';
 const urgent=normalized.urgent&&prefs.allowUrgent;
 return { ...normalized,requestedUrgent:normalized.urgent,state,mode:prefs.exactPermission?'exact':'approximate',silent:prefs.silent,urgent:urgent&&!prefs.silent,visibility:'private',lockscreenTitle:'Rappel Ferme Malek'};
}
export function planNotifications(input){return buildPlan(input,false);}
function buildPlan({appId,events,now,preferences={},restoreMode=false,maxCount=400},allowTest){
 appCheck(appId);const instant=iso(now);
 if(!Array.isArray(events)||!positive(maxCount)||maxCount>10000||events.length>10000||typeof restoreMode!=='boolean')bad('liste ou limite invalide');
 const defaults={enabled:true,notificationPermission:false,exactPermission:false,silent:false,allowUrgent:false};
 for(const k of keys(preferences))if(!Object.prototype.hasOwnProperty.call(defaults,k)||typeof preferences[k]!=='boolean')bad('préférence invalide');
 const prefs={...defaults,...preferences};
 const byKey=new Map(),byId=new Map();
 for(const event of events){
  if(!allowTest&&typeof event?.recordId==='string'&&event.recordId.startsWith('test:'))bad('identité réservée au test');
  const row=spec(event,appId,instant,prefs,restoreMode),old=byKey.get(row.key);
  if(old){if(JSON.stringify(old)!==JSON.stringify(row))bad('doublon divergent ou révision en conflit');continue;}
  if(byId.has(row.id)&&byId.get(row.id)!==row.key)bad('collision ID native: plan refusé');
  byId.set(row.id,row.key);byKey.set(row.key,row);
 }
 const desired=Array.from(byKey.values()).filter(n=>n.state==='ready').sort((a,b)=>a.dueAt.localeCompare(b.dueAt)||a.key.localeCompare(b.key));
 if(desired.length>maxCount)bad('nombre maximum dépassé : aucune suppression automatique');
 return {appId,now:utc(instant),desired,ignored:Array.from(byKey.values()).filter(n=>n.state!=='ready'),restoreMode,warning:!prefs.exactPermission?'Déclenchement approximatif : non garanti à la minute':null};
}
function checkRows(rows,appId,{desired=false}={}){
 if(!Array.isArray(rows))bad('journal ou plan invalide');
 const byId=new Map(),byKey=new Map();
 for(const r of rows){
  if(!r||r.appId!==appId||(typeof r.key!=='string'||r.key.length>4096)||!positive(r.id)||r.id!==nativeId(r.key)||!positive(r.revision))bad('identité native incohérente');
  let tuple;
  try{tuple=JSON.parse(r.key);}catch{bad('clé native invalide');}
  if(!Array.isArray(tuple)||tuple.length!==3||tuple[0]!==appId||!text(tuple[1])||!text(tuple[2])||keyOf(...tuple)!==r.key)bad('clé native hors espace');
  if(byKey.has(r.key)||byId.has(r.id))bad('collision ou doublon journal');
  if(desired){iso(r.dueAt);if(r.status!=='scheduled'||r.approved!==true||!text(r.title)||r.state!=='ready'||!['exact','approximate'].includes(r.mode)||typeof r.silent!=='boolean'||typeof r.urgent!=='boolean'||r.visibility!=='private'||r.lockscreenTitle!=='Rappel Ferme Malek')bad('plan incohérent');}
  byId.set(r.id,r);byKey.set(r.key,r);
 }
 return {byId,byKey};
}
function versionOf(r){return JSON.stringify([r.revision,r.dueAt,r.title,r.mode,r.silent,r.urgent,r.visibility,r.lockscreenTitle]);}
/** adapter.schedule(row) must replace an existing SAME key atomically or reject without destroying old alarm.
 * adapter.cancel({appId,key,id}) cancels only that key. Persist returned actual records and journal externally.
 * Serialise calls externally with an app-specific lock; this function never clears the native queue.
 */
export async function reconcileNotifications({plan,previous=[],adapter}){
 if(!plan||!adapter||typeof adapter.schedule!=='function'||typeof adapter.cancel!=='function')bad('adaptateur requis');
 const appId=plan.appId;appCheck(appId);const now=iso(plan.now);
 const next=checkRows(plan.desired,appId,{desired:true}),old=checkRows(previous,appId);
 const ignored=checkRows(plan.ignored??[],appId);
 // A stale or conflicting inactive event is not permission to delete a newer live alarm.
 for(const [id,row] of ignored.byId){
  if(next.byId.has(id))bad('collision entre plan et événements ignorés');
  if(old.byId.has(id)&&old.byId.get(id).key!==row.key)bad('collision avec alarme précédente ignorée');
  const prev=old.byKey.get(row.key);
  if(prev&&row.revision<prev.revision)bad('révision obsolète : annulation refusée');
 }
 for(const row of plan.ignored??[]){
  if(!['inactive','unapproved','expired','restored-expired','disabled','blocked-permission'].includes(row.state))bad('état ignoré invalide');
  iso(row.dueAt);
 }

 for(const row of plan.desired)if(iso(row.dueAt)<=now)bad('plan expiré');
 // A reused native ID for a different previous key would overwrite an existing alarm: fail BEFORE any call.
 for(const [id,row] of next.byId)if(old.byId.has(id)&&old.byId.get(id).key!==row.key)bad('collision avec alarme précédente');
 for(const [key,row] of next.byKey){const prev=old.byKey.get(key);if(prev&&row.revision<prev.revision)bad('révision obsolète');if(prev&&row.revision===prev.revision&&(row.dueAt!==prev.dueAt||row.title!==prev.title||row.requestedUrgent!==prev.requestedUrgent))bad('contenu changé sans révision');}
 const actual=new Map(old.byKey),journal=[];
 // Programme/replace all valid new targets before destructive stale cleanup.
 for(const row of plan.desired){
  const prev=actual.get(row.key);
  if(prev&&versionOf(prev)===versionOf(row)&&prev.actualMode===row.mode){journal.push({key:row.key,result:'unchanged'});continue;}
  try{
   const result=await adapter.schedule({...row});
   if(!result||!['exact','approximate'].includes(result.mode)||(row.mode==='approximate'&&result.mode==='exact'))bad('résultat natif incohérent');
   actual.set(row.key,{...row,actualMode:result.mode});
   journal.push({key:row.key,result:row.mode==='exact'&&result.mode==='approximate'?'scheduled-degraded':'scheduled',mode:result.mode});
  }catch(error){journal.push({key:row.key,result:'schedule-failed',message:String(error?.message??error)});}
 }
 // Keep old valid alarms if scheduling failed (including replacement failure). Cancel only stale keys.
 for(const [key,row] of old.byKey)if(!next.byKey.has(key)){
  try{await adapter.cancel({appId,key,id:row.id});actual.delete(key);journal.push({key,result:'cancelled'});}
  catch(error){journal.push({key,result:'cancel-failed',message:String(error?.message??error)});}
 }
 return {appId,actual:Array.from(actual.values()),journal,ignored:plan.ignored??[],complete:journal.every(r=>!r.result.endsWith('-failed')),degraded:Array.from(actual.values()).some(r=>r.actualMode==='approximate')};
}
export async function scheduleTestNotification({appId,nonce,now,adapter,preferences={},previous=[]}){
 appCheck(appId);if(!text(nonce)||nonce.includes('test:'))bad('nonce test invalide');
 const t=iso(now);
 const plan=buildPlan({appId,now,preferences,events:[{appId,recordId:'test:'+nonce,occurrence:'isolated',revision:0,status:'scheduled',approved:true,dueAt:utc(t+60000),title:'Notification de test',urgent:false}]},true);
 checkRows(previous,appId);
 if(plan.desired.some(n=>previous.some(p=>p.id===n.id||p.key===n.key)))bad('collision avec alarme existante');
 // No previous set passed: test cannot cancel unrelated callbacks.
 if(!plan.desired.length)return {appId,actual:[],journal:[],ignored:plan.ignored,complete:false,degraded:false,testState:plan.ignored[0]?.state??'not-planned'};
 const result=await reconcileNotifications({plan,previous:[],adapter});
 return {...result,testState:result.complete?'scheduled':'failed'};
}
