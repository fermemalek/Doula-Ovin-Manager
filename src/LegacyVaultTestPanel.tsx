import {useEffect,useRef,useState} from 'react';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {db} from './db';
import {schemaOf} from './utils/ov-common-adapter.mjs';
import {analyzeHistorical,extractHistorical,inspectQuarantine,listQuarantines,deleteQuarantine} from './utils/ov-legacy-quarantine.mjs';
import type {HistoricalReport} from './utils/ov-legacy-quarantine.mjs';

const SHA='5538a6b29067d4bc6123b5235d87213054033f45dcfcb85222c609519b544039', LENGTH=4597;
type R={status:string;sha256?:string;bytes?:number;base64?:string};
interface FixtureBridge {qualification():Promise<R>;createFixture():Promise<R>;openFixture():Promise<R>}
const Bridge=registerPlugin<FixtureBridge>('FmLegacyFixture');
async function qualify(){
 if(!Capacitor.isNativePlatform()||Capacitor.getPlatform()!=='android'||!Capacitor.isPluginAvailable('FmLegacyFixture'))throw Error('Recette native fictive indisponible.');
 const r=await Bridge.qualification();if(r.status!=='fixture-only'||r.sha256!==SHA||r.bytes!==LENGTH)throw Error('Sandbox et fixture non confirmés.');
}
async function exactFixture(bytes:Uint8Array<ArrayBuffer>){
 if(bytes.length!==LENGTH)throw Error('Taille fictive incorrecte.');
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(sha!==SHA)throw Error('Octets fictifs non conformes.');
}
export function LegacyVaultTestPanel(){
 const [native,setNative]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[approved,setApproved]=useState(false),[deleteApproved,setDeleteApproved]=useState(false);
 const [report,setReport]=useState<HistoricalReport|null>(null),[names,setNames]=useState<string[]>([]),[name,setName]=useState('');
 const pending=useRef<Uint8Array<ArrayBuffer>|null>(null),password=useRef<HTMLInputElement>(null),confirm=useRef<HTMLInputElement>(null),lock=useRef(false);
 useEffect(()=>{let alive=true;void qualify().then(async()=>{const list=await listQuarantines();if(alive){setNames(list);setNative(true)}}).catch(()=>{});return()=>{alive=false;pending.current?.fill(0);pending.current=null}},[]);
 const readPassword=()=>{const p=password.current?.value??'',c=confirm.current?.value??'';if(password.current)password.current.value='';if(confirm.current)confirm.current.value='';return {p,c}};
 const clear=()=>{pending.current?.fill(0);pending.current=null;setReport(null);setApproved(false)};
 async function go(mode:'create'|'choose'|'extract'|'unlock'|'delete'){
  if(lock.current||!native)return;lock.current=true;setBusy(true);setMessage('');
  const {p,c}=readPassword();
  try {
   await qualify();
   if(mode==='create'){clear();const r=await Bridge.createFixture();if(r.status==='cancelled'){setMessage('Création fictive annulée');return;}if(r.status!=='saved'||r.sha256!==SHA||r.bytes!==LENGTH)throw Error('Enregistrement fictif non confirmé');setMessage('Fichier V15 fictif enregistré et relu intégralement');return;}
   if(mode==='choose'){clear();const r=await Bridge.openFixture();if(r.status==='cancelled'){setMessage('Sélection fictive annulée');return;}if(r.status!=='opened'||r.sha256!==SHA||r.bytes!==LENGTH||typeof r.base64!=='string')throw Error('Fichier non autorisé');
    const bytes=Uint8Array.from(atob(r.base64),x=>x.charCodeAt(0));await exactFixture(bytes);
    const parsed=await analyzeHistorical(bytes,await schemaOf(db));if(parsed.kind!=='V15_RECOGNIZED'||!parsed.eligible||parsed.sourceSha256!==SHA)throw Error('Aperçu fictif incohérent');
    pending.current=bytes;setReport(parsed);setMessage('V15 FICTIF : aperçu lecture seule, '+parsed.tableAudit.length+' attentes, absence inconnue');return;}
   if(mode==='extract'){if(!pending.current||!report||!approved||p!==c)throw Error('Confirmation et mot de passe concordant requis');
    await exactFixture(pending.current);const r=await extractHistorical({input:pending.current,schema:await schemaOf(db),expectedSourceSha256:SHA,approved:true,testSandbox:true,password:p});
    if(r.productionRestore||r.mergeAllowed||r.sourceSha256!==SHA)throw Error('Coffre documentaire non validé');
    clear();setName(r.name);setNames(await listQuarantines());setMessage('COFFRE FICTIF CHIFFRÉ créé et relu : '+r.sections+' sections observées ; aucune restauration');return;}
   if(mode==='unlock'){if(!names.includes(name))throw Error('Sélectionner le coffre exact');clear();const q=await inspectQuarantine(name,p);
    if(q.meta.productionRestore||q.meta.mergeAllowed||q.meta.report.sourceSha256!==SHA)throw Error('Coffre fictif non conforme');
    const raw=new Uint8Array(q.meta.original);try{await exactFixture(raw)}finally{raw.fill(0);q.meta.original.fill(0);}
    const r=q.meta.report;setReport(r);setMessage('COFFRE FICTIF RELU : brut SHA vérifié, '+q.sections.length+' sections observées ; aucune restauration');return;}
   if(!names.includes(name)||!deleteApproved)throw Error('Confirmer suppression du coffre sélectionné seulement');
   await deleteQuarantine(name,{approved:true,confirmName:name,testSandbox:true});clear();setNames(await listQuarantines());setName('');setDeleteApproved(false);setMessage('Coffre sélectionné supprimé, archive fictive originale conservée');
  }catch(err){if(mode==='unlock'||mode==='choose')clear();setMessage('REFUS : '+(err instanceof Error?err.message:'contrôle non confirmé'))}
  finally{lock.current=false;setBusy(false);}
 }
 if(!native)return null;
 return <section id="ov-legacy-test-panel" className="border p-3 rounded-xl space-y-2">
 <h3 className="font-bold">TEST uniquement — Coffre historique V15 fictif / اختبار تجريبي فقط</h3>
 <p className="text-xs">Seul le fichier fictif embarqué exact est autorisé. Aucun fichier ancien réel, aucun import métier. Rétention 24 h, suppression ciblée.</p>
 <button id="ov-legacy-create-fixture" type="button" disabled={busy} onClick={()=>void go('create')} className="block border rounded p-2">Créer document V15 fictif</button>
 <button id="ov-legacy-open-fixture" type="button" disabled={busy} onClick={()=>void go('choose')} className="block border rounded p-2">Sélectionner document V15 fictif exact</button>
 <label className="block">Mot de passe<input id="ov-legacy-password" ref={password} type="password" autoComplete="new-password" disabled={busy} className="block border rounded w-full"/></label>
 <label className="block">Confirmation création<input id="ov-legacy-confirm" ref={confirm} type="password" autoComplete="new-password" disabled={busy} className="block border rounded w-full"/></label>
 <label><input id="ov-legacy-approve" type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)} disabled={!pending.current||busy}/> Autoriser seulement coffre fictif indépendant</label>
 <button id="ov-legacy-extract" type="button" disabled={!approved||!pending.current||busy} onClick={()=>void go('extract')} className="block border rounded p-2 disabled:opacity-40">Créer coffre chiffré</button>
 <label className="block">Coffre fictif à vérifier<select id="ov-legacy-vault-name" value={name} onChange={e=>{setName(e.target.value);setDeleteApproved(false);clear()}} disabled={busy} className="block border rounded w-full"><option value="">Choisir</option>{names.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
 <button id="ov-legacy-unlock" type="button" disabled={!names.includes(name)||busy} onClick={()=>void go('unlock')} className="block border rounded p-2">Déverrouiller et relire</button>
 <label><input id="ov-legacy-delete-approve" type="checkbox" checked={deleteApproved} onChange={e=>setDeleteApproved(e.target.checked)} disabled={!name||busy}/> Confirmer suppression du coffre sélectionné</label>
 <button id="ov-legacy-delete" type="button" disabled={!deleteApproved||!name||busy} onClick={()=>void go('delete')} className="block border rounded p-2 disabled:opacity-40">Supprimer uniquement ce coffre</button>
 <p id="ov-legacy-status" role="status" className="break-words">{busy?'Vérification fictive en cours…':message}</p>
 {report&&<details open><summary>Inventaire non authentifié — aucune restauration</summary><ul id="ov-legacy-inventory">{report.tableAudit.map((r)=><li key={r.table}>{r.table}: {r.status} ({r.rows===null?'INCONNU':r.rows})</li>)}</ul></details>}
 </section>
}
