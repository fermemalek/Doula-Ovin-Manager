import {useRef,useState} from 'react';
import {db} from './db';
import {useLanguage} from './context/LanguageContext';
import {exportOV, previewOV, schemaOf, OV_SCHEMA, OV_SECTIONS} from './utils/ov-common-adapter.mjs';
import {analyzeLegacy} from './utils/ov-legacy-controlled.mjs';
import {encryptBackup,decryptBackup,MAX_PLAINTEXT_BYTES} from './utils/encryption.mjs';
import {parseBackupJson} from './utils/backup-core.mjs';

const opts={expectedAppId:'OV',expectedSchemaVersion:OV_SCHEMA,requiredSections:OV_SECTIONS};
const MAX_FILE=4*Math.ceil((MAX_PLAINTEXT_BYTES+16)/3)+2048;
export function CommonBackupPanel(){
 const {language}=useLanguage(), ar=language==='ar';
 const [busy,setBusy]=useState(false), [file,setFile]=useState<File|null>(null), [report,setReport]=useState<string>(''), [counts,setCounts]=useState<{table:string,status:string,rows:number|null}[]>([]);
 const pwd=useRef<HTMLInputElement>(null), conf=useRef<HTMLInputElement>(null), reader=useRef<HTMLInputElement>(null), lock=useRef(false);
 const tr=(fr:string,ara:string)=>ar?ara:fr;
 const reset=()=>{setReport('');setCounts([])};
 const clearPasswords=()=>{if(pwd.current)pwd.current.value='';if(conf.current)conf.current.value=''};
 function save(text:string) {
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  try{const a=document.createElement('a');a.href=url;a.download='DoulaOvin-FM-Backup-'+new Date().toISOString().slice(0,10)+'.encrypted.json';document.body.append(a);a.click();a.remove();}
  finally{setTimeout(()=>URL.revokeObjectURL(url),2000)}
 }
 async function act(mode:'export'|'preview'){
  if(lock.current)return;
  lock.current=true;setBusy(true);reset();
  const password=pwd.current?.value??'',confirmation=conf.current?.value??'';
  clearPasswords();
  try{
   if(mode==='export'){
    if(password!==confirmation)throw Error(tr('Les mots de passe diffèrent.','كلمتا المرور غير متطابقتين.'));
    if([...password].length<12||!password.trim())throw Error(tr('Saisir au moins 12 caractères.','أدخل 12 حرفًا على الأقل.'));
    const container=await exportOV(db);
    const text=await encryptBackup(JSON.stringify(container),password,opts);
    save(text);
    setReport(tr('Export commun chiffré téléchargé. Conserver le mot de passe séparément.','تم تنزيل نسخة احتياطية مشتركة مشفرة. احفظ كلمة المرور بشكل منفصل.'));
    return;
   }
   if(!file)throw Error(tr('Choisir un fichier.','اختر ملفًا.'));
   if(file.size>MAX_FILE)throw Error(tr('Fichier trop volumineux pour cet écran.','الملف كبير جدًا.'));
   const bytes=new Uint8Array(await file.arrayBuffer());
   const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
   const kind=JSON.parse(text);
   const schema=await schemaOf(db);
   if(kind?.formatVersion===15){
    const legacy=await analyzeLegacy(bytes,schema);
    setCounts(legacy.tableAudit);
    setReport(tr('V15 non authentifiée : '+legacy.availableTables+'/30 tables lisibles. Aperçu seulement ; preuve historique indépendante requise ; conserver l’original. '+legacy.reason,'نسخة V15 غير موثقة: '+legacy.availableTables+'/30 جدولًا قابلاً للقراءة. معاينة فقط؛ يلزم دليل تاريخي مستقل. احتفظ بالأصل.'));
   }else{
    const encrypted=kind?.format==='FM_BACKUP_ENCRYPTED_V1';
    const container=encrypted?(await decryptBackup(text,password,opts)).container:parseBackupJson(text,{maxEnvelopeBytes:MAX_PLAINTEXT_BYTES});
    const data=await previewOV(container,schema);
    setCounts(OV_SECTIONS.map((table:string)=>({table,status:'validé',rows:data.sections[table].length})));
    setReport((encrypted?tr('Archive chiffrée : authentifiée par mot de passe, intégrité interne vérifiée.','النسخة المشفرة: تم التحقق بكلمة المرور وسلامة البيانات.'):tr('Archive commune non chiffrée : intégrité structurelle seulement.','نسخة مشتركة غير مشفرة: تحقق بنيوي فقط.'))+tr(' 30 tables + 14 générateurs natifs. Aperçu lecture seule.',' 30 جدولًا و14 مولدًا للمفاتيح. معاينة للقراءة فقط.'));
   }
  }catch(err){reset();setReport(tr('REFUS : ','رفض: ')+(err instanceof Error?err.message:tr('Erreur inconnue','خطأ غير معروف')))}
  finally{lock.current=false;setBusy(false)}
 }
 return <section id="ov-common-backup" className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
 <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">{tr('Sauvegarde commune sécurisée','النسخ الاحتياطي المشترك الآمن')}</h2>
 <p className="text-sm">{tr('Export chiffré AES-GCM. Aperçu en lecture seule uniquement. Aucun remplacement du troupeau depuis cet écran.','تصدير مشفر AES-GCM. معاينة للقراءة فقط. لا استبدال لبيانات القطيع من هذه الشاشة.')}</p>
 <label className="block text-xs">{tr('Mot de passe (12 caractères minimum)','كلمة المرور (12 حرفًا على الأقل)')}<input id="ov-backup-password" ref={pwd} type="password" autoComplete="new-password" disabled={busy} className="w-full border rounded p-2"/></label>
 <label className="block text-xs">{tr('Confirmation pour export','تأكيد كلمة المرور للتصدير')}<input id="ov-backup-confirm" ref={conf} type="password" autoComplete="new-password" disabled={busy} className="w-full border rounded p-2"/></label>
 <button id="ov-backup-export" type="button" disabled={busy} onClick={()=>void act('export')} className="w-full bg-[#2C5E43] text-white rounded-xl p-3 disabled:opacity-50">{tr('Exporter sauvegarde commune chiffrée','تصدير نسخة احتياطية مشتركة مشفرة')}</button>
 <label className="block text-xs">{tr('Fichier à vérifier (aucune importation)','ملف للتحقق (بدون استيراد)')}<input ref={reader} id="ov-backup-file" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);reset()}} className="block w-full"/></label>
 <button id="ov-backup-preview" type="button" disabled={busy||!file} onClick={()=>void act('preview')} className="w-full bg-slate-100 rounded-xl p-3 disabled:opacity-50">{tr('Aperçu lecture seule','معاينة للقراءة فقط')}</button>
 <p id="ov-backup-status" role="status" className="text-sm break-words">{busy?tr('Vérification en cours…','جارٍ التحقق…'):report}</p>
 {counts.length>0&&<details open><summary>{tr('Inventaire déclaré','جرد البيانات المعلنة')}</summary><ul className="text-xs break-words">{counts.map(x=><li key={x.table}>{x.table}: {x.status} ({x.rows??'?'})</li>)}</ul></details>}
 <p className="text-xs text-slate-500">{tr('Le mot de passe perdu ne peut être récupéré. Restauration, migration et adoption de profil neuf restent des procédures séparées.','لا يمكن استعادة كلمة مرور مفقودة. الاستعادة والترحيل واعتماد ملف جديد إجراءات منفصلة.')}</p>
 </section>
}
