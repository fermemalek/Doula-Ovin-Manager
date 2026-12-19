import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications as N } from '@capacitor/local-notifications';
import { liveQuery } from 'dexie';
import { readReminders } from './reminderEngine';
import { plan, type AlarmAction } from './alarmPlan';

export const android = Capacitor.getPlatform()==='android';
const channelId='doula-ovin-v1';
const silentChannelId='doula-ovin-silent-v1';
const key='doula-notifications-enabled';
export const enabled=()=>localStorage.getItem(key)==='yes';
let queue=Promise.resolve();
let web:ReturnType<typeof plan>=[];
let info='';
export const status=()=>info;
function report(s:string){info=s;window.dispatchEvent(new Event('doula-status'))}
async function channel(){
  await N.createChannel({id:channelId,name:'Suivi du troupeau',importance:5,vibration:true});
  await N.createChannel({id:silentChannelId,name:'Rappels silencieux',importance:3,vibration:false});
}
function deliver(a:ReturnType<typeof plan>[number]){
  if(window.Notification?.permission==='granted'){
    try{
      const n=new Notification(a.title,{body:a.body,tag:String(a.id),silent:a.silent});
      n.onclick=()=>{window.focus();window.dispatchEvent(new CustomEvent<AlarmAction>('doula-open',{detail:a.action}))};
      return;
    }catch{ /* fallback for mobile browsers */ }
  }
  if(!a.silent) window.alert(a.title+' — '+a.body);
}
async function reconcile(){
  const wanted=enabled()?plan(await readReminders(),Date.now()):[];
  if(!android){web=wanted;report(enabled()?'Alertes actives tant que la page reste ouverte.':'Alertes désactivées');return}
  const pending=(await N.getPending()).notifications.filter(n=>n.id>=100000000&&n.id<=999999999);
  const keep=new Set(wanted.map(a=>a.id));
  const obsolete=pending.filter(n=>!keep.has(n.id)).map(({id})=>({id}));
  if(obsolete.length)await N.cancel({notifications:obsolete});
  if(!enabled()){report('Alertes désactivées');return}
  if((await N.checkPermissions()).display!=='granted'){report('Autorisez les notifications Android.');return}
  await channel();
  const existing=new Set(pending.map(n=>n.id));
  const notifications=wanted.filter(a=>!existing.has(a.id)&&a.at>Date.now()).map(({id,title,body,at,silent,action})=>({
    id,title,body,channelId:silent?silentChannelId:channelId,extra:action,schedule:{at:new Date(at),allowWhileIdle:true}
  }));
  if(notifications.length)await N.schedule({notifications});
  const exact=(await N.checkExactNotificationSetting()).exact_alarm==='granted';
  report(wanted.length+' échéance(s) future(s) · '+(exact?'horaire précis autorisé':'horaire approximatif'));
}
export function sync(){
  queue=queue.then(reconcile).catch(()=>report('Échec de synchronisation. Vérifiez les autorisations puis réessayez.'));
  return queue;
}
export async function toggle(){
  if(!enabled()){
    if(android && (await N.requestPermissions()).display!=='granted'){report('Notifications refusées dans Android.');return}
    if(!android && window.Notification?.permission==='default')await Notification.requestPermission();
  }
  localStorage.setItem(key,enabled()?'no':'yes');
  await sync();
}
export async function test(){
  const a={id:42,title:'Doula Ovin',body:'Votre alerte de test fonctionne.',action:{targetView:'reminders'} as AlarmAction};
  if(android){
    await channel();
    await N.schedule({notifications:[{...a,channelId,extra:a.action,schedule:{at:new Date(Date.now()+5000),allowWhileIdle:true}}]});
  }else setTimeout(()=>deliver({...a,at:Date.now(),silent:false}),5000);
  report('Test demandé dans 5 secondes');
}
export async function exact(){await N.changeExactNotificationSetting();await sync()}
export function useAlarms(open:(action?:AlarmAction)=>void){
  const ref=useRef(open);
  ref.current=open;
  useEffect(()=>{
    const showWeb=(e:Event)=>{
      const detail=(e as CustomEvent<AlarmAction>).detail;
      ref.current(detail);
    };
    const showAndroid=(event:{notification?:{extra?:AlarmAction}})=>{
      ref.current(event?.notification?.extra);
    };
    const refresh=()=>{if(!document.hidden&&enabled())void sync()};
    const sub=liveQuery(readReminders).subscribe({next:()=>{if(enabled())void sync()},error:()=>report('Lecture des rappels impossible')});
    const listener=android?N.addListener('localNotificationActionPerformed',showAndroid):undefined;
    const timer=android?undefined:window.setInterval(()=>{
      while(enabled()&&web.length&&web[0].at<=Date.now())deliver(web.shift()!);
    },1000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('doula-open',showWeb);
    return ()=>{sub.unsubscribe();void listener?.then(l=>l.remove());clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);window.removeEventListener('doula-open',showWeb)};
  },[]);
}
