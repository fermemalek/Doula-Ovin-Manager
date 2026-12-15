import { useState,useEffect } from 'react';
import { android, enabled, exact, status, test, toggle, sync } from './useAlarms';

export function AlarmControls(){
  const [,refresh]=useState(0);
  useEffect(()=>{
    const update=()=>refresh(i=>i+1);
    window.addEventListener('doula-status',update);
    return ()=>window.removeEventListener('doula-status',update);
  },[]);
  const action=(label:string,fn:()=>Promise<void>)=><button className="rounded-xl bg-green-800 text-white p-3" onClick={()=>void fn().catch(()=>alert('Action impossible. Vérifiez les autorisations.'))}>{label}</button>;
  return <section className="m-4 p-4 rounded-xl bg-white text-gray-800 space-y-2">
    <strong>Notifications {android?'Android':'web'}</strong>
    <p className="text-sm">Alimentation, soins, pesées et tâches de la ferme sur un moteur unique. {android?'':'Gardez cette page ouverte.'}</p>
    <div className="flex gap-2 flex-wrap">
      {action(enabled()?'Désactiver':'Activer',toggle)}
      {enabled() && <>{action('Tester dans 5 s',test)}{action('Actualiser',sync)}{android&&action('Alarmes précises',exact)}</>}
    </div>
    <p role="status" className="text-sm">{status()}</p>
  </section>
}
