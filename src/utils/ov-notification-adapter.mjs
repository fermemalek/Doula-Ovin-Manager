// Candidat OV ; transforme les vrais rappels en événements FM_NOTIF.
// Aucun appel OS, aucune écriture métier et aucune modification Firebase.
import {planNotifications,reconcileNotifications} from './notification-core.mjs';
import {readReminders} from '../reminderEngine';
const kinds=Object.freeze({P30:'Pesée P30',P90:'Pesée P90',P0:'Pesée P0','T+35h':'Contrôle agneau',VET:'Suivi vétérinaire',FEED:'Distribution',FARM:'Tâche ferme',GESTATION:'Suivi gestation',STOCK:'Stock alimentation'});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const key=(id)=>JSON.stringify(['OV',id,'due']);
const fail=m=>{throw Error('OV_NOTIF: '+m)};
// previous = journal local effectif, jamais importé avec les données métier.
// Le titre transmis est générique ; aucune boucle, identité animal, produit ou quantité dans notification.
export function createOVPlan({rows,now,preferences={},previous=[],restoreMode=false,maxCount=400}){
 if(!Array.isArray(rows)||!Array.isArray(previous))fail('liste invalide');
 const previousKeys=new Map(previous.map(p=>[p.key,p]));
 const events=new Map();
 for(const row of rows){
   if(!row||!Object.hasOwn(kinds,row.type)||typeof row.id!=='string'||!row.id.trim()||!['waiting','urgent','overdue','done'].includes(row.status))fail('rappel métier invalide');
   const recordId=row.type+':'+row.id;
   const k=key(recordId),prior=previousKeys.get(k),title=kinds[row.type];
   // Ce n'est pas la priorité métier qui autorise une sonnerie urgente OS.
   const urgent=false;
   const dueAt=row.dueDate;
   const revision=prior?(prior.dueAt===dueAt&&prior.title===title&&prior.requestedUrgent===urgent?prior.revision:prior.revision+1):0;
   const event={appId:'OV',recordId,occurrence:'due',revision,dueAt,title,urgent,
     approved:!row.blockedByStep1,status:row.status==='done'?'completed':row.blockedByStep1?'draft':'scheduled'};
   const group=(preferences.silent===true||row.silent===true)?'silent':'ordinary';
   const normalized={event,group};
   if(events.has(k)&&!same(events.get(k),normalized))fail('doublon divergeant');
   events.set(k,normalized);
 }
 // Noyau déjà commun ; groupes nécessaires car silence du plan est global.
 // Ne jamais fusionner sans détecter collisions/doublons entre groupes.
 const plans=['ordinary','silent'].map(group=>planNotifications({appId:'OV',now,
   events:[...events.values()].filter(x=>x.group===group).map(x=>x.event),
   preferences:{...preferences,silent:group==='silent'},restoreMode,maxCount}));
 const all=plans.flatMap(p=>[...p.desired,...p.ignored]),ids=new Set(),ks=new Set();
 for(const row of all){if(ids.has(row.id)||ks.has(row.key))fail('collision entre groupes');ids.add(row.id);ks.add(row.key);}
 const desired=plans.flatMap(p=>p.desired).sort((a,b)=>a.dueAt.localeCompare(b.dueAt)||a.key.localeCompare(b.key));
 if(desired.length>maxCount)fail('limite commune dépassée');
 return {appId:'OV',now:plans[0].now,desired,ignored:plans.flatMap(p=>p.ignored),restoreMode,warning:plans[0].warning};
}
export async function readOVNotificationPlan(options={}){
 const rows=await readReminders();
 return createOVPlan({...options,rows});
}
// Pour adapter OS futur : sérialiser par app, conserver le journal local,
// garantir replace/cancel atomiques et exact/approximatif authentiquement signalés.
// Le transport fourni en C1 est un simulateur; aucune permission OS touchée.
export async function reconcileOV({adapter,previous=[],...options}){
 const plan=await readOVNotificationPlan({...options,previous});
 return reconcileNotifications({plan,previous,adapter});
}
