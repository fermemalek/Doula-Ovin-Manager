import {StrictMode} from 'react';import {createRoot} from 'react-dom/client';import './index.css';
import {readRegistry,setBootProfileName,withProfileLock} from './utils/ov-profile-registry.mjs';
import {qualifyProfileRuntime} from './utils/ov-profile-native';
const root=createRoot(document.getElementById('root')!);const params=new URLSearchParams(location.search);
const maint=params.get('fm-profile-maintenance')==='1',recovery=params.get('fm-profile-recovery')==='1';
const go=(query='')=>location.assign(location.pathname+query);
const hold=(cleanup:()=>void)=>new Promise<void>(resolve=>window.addEventListener('pagehide',()=>{try{cleanup()}finally{resolve()}},{once:true}));
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function main(){
 if(maint&&recovery)throw Error('Route ambiguë');
 const runtime=await qualifyProfileRuntime();(window as any).__fmProfileRuntime=runtime;
 await withProfileLock(maint||recovery?'exclusive':'shared',async()=>{
  const state=await readRegistry();if(state.active!=='DoulaOvinDB'){const info=(await indexedDB.databases()).find(x=>x.name===state.active);if(!info||info.version!==150)throw Error('Profil sélectionné absent/version incompatible; pas de repli');}
  setBootProfileName(state.active);
  if(maint){const m=await import('./utils/ov-profile-maintenance.mjs');(window as any).__fmProfile=m;root.render(<main id="fm-profile-maintenance">Qualification profil fictif — verrou exclusif. <button id="fm-profile-maintenance-back" onClick={()=>{if(!m.profileMutationBusy())go()}}>Retour à l'application TEST</button></main>);await hold(()=>root.unmount());return;}
  if(recovery){const m=await import('./utils/ov-profile-maintenance.mjs');const report=await m.inspectProfiles();const prepared=report.state.prepared?await m.inspectNamedProfile(report.state.prepared.targetName):null;
   const recovered={active:report.state.active,epoch:report.state.epoch,activeHash:report.activeHash,animals:report.animals.length,mediaReferences:report.media.length,prepared:prepared?{name:prepared.name,hash:prepared.hash,rows:prepared.rows,counters:prepared.counters.length,hashVerified:prepared.hash===report.state.prepared.targetHash,strictEqual:report.activeHash===prepared.hash}:null,readOnly:true};
   (window as any).__fmProfileRecovery=recovered;root.render(<main id="fm-profile-recovery"><h1>Récupération profil TEST — lecture seule</h1><p>Profil actif: {recovered.active}</p><p>Empreinte: {recovered.activeHash}</p><p>Animaux: {recovered.animals}</p><p>Références externes: {recovered.mediaReferences} (fichiers non restaurés)</p>{recovered.prepared&&<p>Profil indépendant: {recovered.prepared.name} · hash {recovered.prepared.hashVerified?'vérifié':'discordant'} · {recovered.prepared.strictEqual?'égal':'divergent'}</p>}<button id="fm-profile-recovery-back" onClick={()=>go()}>Retour à l'application TEST</button></main>);await hold(()=>root.unmount());return;}
  localStorage.setItem('doula-notifications-enabled','no');
  const existing=(await indexedDB.databases()).find(x=>x.name===state.active);if(existing&&existing.version!==150)throw Error('Version profil existant non qualifiée: aucune migration automatique');const {db}=await import('./db');await db.open();if(db.name!==state.active)throw Error('Profil actif discordant');if(db.name!=='DoulaOvinDB'&&!(await db.migration_meta.get('v12-reproduction-genealogy-gestation-147')))throw Error('Migration de démarrage non attestée');
  const {enableCleanWrites}=await import('./utils/ov-json-writes.mjs');await enableCleanWrites(db);
  const {default:App}=await import('./App.tsx');(window as any).__fmProfileActive=db.name;
  root.render(<StrictMode><div className="p-2 flex gap-2"><button id="fm-profile-open-recovery" onClick={()=>go('?fm-profile-recovery=1')}>Récupération profil TEST</button><button id="fm-profile-open-maintenance" onClick={()=>go('?fm-profile-maintenance=1')}>Maintenance TEST</button></div><App/></StrictMode>);await hold(()=>{root.unmount();db.close({disableAutoOpen:true})});
 });
}
void main().catch(e=>root.render(<main id="fm-profile-blocked">Profil bloqué : {String(e.message??e)}. Aucun repli ni effacement.</main>));
