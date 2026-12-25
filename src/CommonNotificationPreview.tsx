import { useState } from 'react';
import { readOVNotificationPlan } from './utils/ov-notification-adapter.mjs';
import { enabled, android } from './useAlarms';

export function CommonNotificationPreview(){
  const [message,setMessage]=useState('');
  const [rows,setRows]=useState<Array<{title:string,dueAt:string,silent:boolean}>>([]);
  const read=async()=>{
    try{
      // Web permission read-only. Android candidate not yet qualified: do not
      // infer Android permission from browser permission, or request either.
      const permission=!android&&typeof Notification!=='undefined'&&Notification.permission==='granted';
      const plan=await readOVNotificationPlan({now:new Date().toISOString(),
        preferences:{enabled:enabled(),notificationPermission:permission,exactPermission:false,silent:false,allowUrgent:false}});
      setRows(plan.desired);
      setMessage(`Aperçu commun uniquement : ${plan.desired.length} disponible(s), ${plan.ignored.length} ignoré(s). ${permission?'Permission Web présente.':'Permission OS/Web non confirmée.'} Aucun envoi, aucun réveil OS.`);
    }catch(e:any){setRows([]);setMessage('Aperçu refusé : '+e.message);}
  };
  return <section className="border border-slate-200 p-3 rounded-xl space-y-2">
    <button type="button" onClick={()=>void read()} className="bg-slate-700 text-white rounded-xl p-2">Aperçu notifications communes (test)</button>
    <p id="fm-common-preview" role="status">{message}</p>
    <ul>{rows.map((r,i)=><li key={i}>{r.title} — {r.dueAt} {r.silent?'(silencieux)':''}</li>)}</ul>
  </section>;
}
