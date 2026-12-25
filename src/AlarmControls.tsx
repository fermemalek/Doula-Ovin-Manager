import { CommonNotificationPreview } from './CommonNotificationPreview';
import { uiText } from './utils/uiText';
import { useState,useEffect } from 'react';
import { android, enabled, exact, status, test, toggle, sync } from './useAlarms';

export function AlarmControls(){
  const [,refresh]=useState(0);
  useEffect(()=>{
    const update=()=>refresh(i=>i+1);
    window.addEventListener('doula-status',update);
    return ()=>window.removeEventListener('doula-status',update);
  },[]);
  const action=(label:string,fn:()=>Promise<void>,id:string)=><button id={id} className="rounded-xl bg-green-800 text-white p-3" onClick={()=>void fn().catch(()=>alert(uiText('Action impossible. Vérifiez les autorisations.')))}>{label}</button>;
  return <section className="m-4 p-4 rounded-xl bg-white text-gray-800 space-y-2">
    <strong>{uiText("Notifications")} {android?'Android':'web'}</strong>
    <p className="text-sm">{uiText("Alimentation, soins, pesées et tâches de la ferme sur un moteur unique.")} {android?'':uiText('Gardez cette page ouverte.')}</p>
    <div className="flex gap-2 flex-wrap">
      {action(enabled()?uiText('Désactiver'):uiText('Activer'),toggle,'fm-alarm-toggle')}
      {enabled() && <>{action(uiText('Tester dans 60 s'),test,'fm-alarm-test')}{action(uiText('Actualiser'),sync,'fm-alarm-sync')}{android&&action(uiText('Alarmes précises'),exact,'fm-alarm-exact')}</>}
    </div>
    <p id="fm-alarm-status" role="status" className="text-sm">{uiText(status())}</p>
    <CommonNotificationPreview />
  </section>
}
