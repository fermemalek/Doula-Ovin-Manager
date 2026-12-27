import {useRef,useState} from 'react';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {db} from './db';
import {useLanguage} from './context/LanguageContext';
import {APP_VERSION} from './utils/appVersion';
import {exportOVReadOnly,ovExportFilename,OV_OPTIONS} from './utils/ov-export-readonly.mjs';
import {encryptBackup,decryptBackup} from './utils/encryption.mjs';

const ANDROID_MAX_WIRE=4*1024*1024;
type NativeResult={status:'saved'|'cancelled';bytes?:number;sha256?:string;displayName?:string};
const NativeExport=registerPlugin<{createEncrypted(options:{filename:string;text:string;sha256:string}):Promise<NativeResult>}>('FmOvinExport');
export function OvinExportPanel(){
 const {language}=useLanguage(),ar=language==='ar';
 const tr=(fr:string,ara:string)=>ar?ara:fr;
 const pwd=useRef<HTMLInputElement>(null),confirm=useRef<HTMLInputElement>(null),lock=useRef(false);
 const [busy,setBusy]=useState(false),[report,setReport]=useState('');
 const native=Capacitor.isNativePlatform();
 const android=native&&Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('FmOvinExport');
 const clear=()=>{if(pwd.current)pwd.current.value='';if(confirm.current)confirm.current.value=''};
 async function run(){
  if(lock.current||(native&&!android))return; lock.current=true;setBusy(true);setReport('');
  try{
   const password=pwd.current?.value??'';
   if([...password].length<12||password!==confirm.current?.value)throw Error(tr('Deux mots de passe identiques (12 caractères minimum) requis.','يجب إدخال كلمتي مرور متطابقتين (12 حرفاً على الأقل).'));
   clear();
   const r=await exportOVReadOnly(db,APP_VERSION);
   const plaintext=JSON.stringify(r.container);
   const encrypted=await encryptBackup(plaintext,password,OV_OPTIONS);
   const check=await decryptBackup(encrypted,password,OV_OPTIONS);
   if(check.container.payloadJson!==r.container.payloadJson||check.container.manifest.sha256!==r.summary.sha256)throw Error(tr('Intégrité non confirmée.','لم يتم التحقق من سلامة الملف.'));
   const wireBytes=new TextEncoder().encode(encrypted);
   const fileHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',wireBytes)),n=>n.toString(16).padStart(2,'0')).join('');
   const wireSize=wireBytes.byteLength;wireBytes.fill(0);
   const filename=ovExportFilename();
   let locationLabel=filename;
   if(android){
    if(wireSize>ANDROID_MAX_WIRE)throw Error(tr('Archive chiffrée trop volumineuse pour Android (4 Mio maximum). Aucun fichier créé.','الملف المشفر أكبر من الحد المسموح في أندرويد (4 ميبيبايت). لم يتم إنشاء ملف.'));
    const saved=await NativeExport.createEncrypted({filename,text:encrypted,sha256:fileHash});
    if(saved.status==='cancelled'){setReport(tr('Export annulé. Aucun fichier confirmé.','تم إلغاء التصدير. لم يتم تأكيد أي ملف.'));return;}
    if(saved.status!=='saved'||saved.bytes!==wireSize||saved.sha256!==fileHash)throw Error(tr('Fichier Android non vérifié; il peut être incomplet. Ne pas l’utiliser.','لم يتم التحقق من ملف أندرويد؛ قد يكون ناقصاً. لا تستخدمه.'));
    locationLabel=saved.displayName||tr('Nom proposé : ','الاسم المقترح: ')+filename;
   }else{
    const url=URL.createObjectURL(new Blob([encrypted],{type:'application/json;charset=utf-8'}));
    try{const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();}
    finally{setTimeout(()=>URL.revokeObjectURL(url),2000);}
   }
   setReport((android?tr('Fichier chiffré enregistré et relu : ','تم حفظ الملف المشفر وإعادة قراءته: '):tr('Téléchargement chiffré demandé : ','تم طلب تنزيل الملف المشفر: '))+locationLabel+' · '+r.summary.tables+' '+tr('tables','جداول')+' · '+r.summary.rows+' '+tr('lignes','سجلات')+' · '+r.summary.counters+' '+tr('compteurs identifiés, valeurs futures inconnues','عدادات محددة، قيمها التالية غير معروفة')+' · '+r.summary.embeddedFiles+' '+tr('médias embarqués vérifiés','ملفات مضمّنة تم التحقق منها')+' · '+r.summary.externalOrUnverified+' '+tr('références sans fichier vérifié','مراجع دون ملف موثق')+' · '+r.summary.undefinedProperties+' '+tr('champs non définis inventoriés','حقول غير معرّفة مفهرسة')+' · '+wireSize+' '+tr('octets chiffrés','بايت مشفر')+' · '+tr('SHA-256 données','SHA-256 البيانات')+' '+r.summary.sha256+' · '+tr('SHA-256 fichier chiffré','SHA-256 الملف المشفر')+' '+fileHash+'. '+(android?tr('Vérifiez le fichier dans le dossier local choisi. Ne perdez pas le mot de passe.','تحقق من الملف في المجلد المحلي الذي اخترته. احتفظ بكلمة المرور.'):tr('Vérifiez le fichier dans Téléchargements. Ne perdez pas le mot de passe.','تحقق من الملف في التنزيلات. احتفظ بكلمة المرور.')));
  }catch(e){setReport(tr('Export refusé : aucun fichier confirmé. ','تم رفض التصدير: لم يتم تأكيد أي ملف. ')+(e instanceof Error?e.message:''));}
  finally{clear();lock.current=false;setBusy(false);}
 }
 return <section aria-label={tr('Sauvegarde locale','نسخة احتياطية محلية')} className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3" data-testid="ov-export-panel">
  <h2 className="text-sm font-bold text-slate-700">{tr('Sauvegarde locale chiffrée — export seul','نسخة محلية مشفرة — تصدير فقط')}</h2>
  <p className="text-xs text-slate-600">{tr('30 tables locales de cet appareil. Les 14 compteurs sont identifiés mais leur prochaine valeur est inaccessible en lecture seule. Les données cloud non locales, préférences et programme repas, ainsi que les fichiers externes ne sont pas inclus. Archive non qualifiée pour restauration.','30 جدولاً محلياً على هذا الجهاز. تم تحديد 14 عداداً لكن قيمها التالية غير متاحة بالقراءة فقط. لا تشمل البيانات السحابية غير المحلية أو التفضيلات أو برنامج الوجبات أو الملفات الخارجية. لم تُعتمد للاستعادة.')}</p>
  {native&&!android?<p role="status" className="text-xs text-amber-700">{tr('Export de fichier depuis Android non qualifié dans cette version. Utilisez le navigateur uniquement pour ses propres données locales; il ne récupère pas la base de votre APK. Aucun fichier en clair.','لم يتم اعتماد تصدير الملفات من أندرويد في هذه النسخة. المتصفح يصدّر بياناته المحلية فقط، وليس قاعدة بيانات تطبيق أندرويد. لا يوجد ملف غير مشفر.')}</p>:<>
   <label className="block text-xs font-semibold">{tr('Mot de passe local (12 caractères min.)','كلمة المرور المحلية (12 حرفاً على الأقل)')}<input ref={pwd} type="password" autoComplete="new-password" minLength={12} maxLength={256} disabled={busy} data-testid="ov-export-password" className="block w-full border rounded-lg p-2"/></label>
   <label className="block text-xs font-semibold">{tr('Confirmer le mot de passe','تأكيد كلمة المرور')}<input ref={confirm} type="password" autoComplete="new-password" minLength={12} maxLength={256} disabled={busy} data-testid="ov-export-confirm" className="block w-full border rounded-lg p-2"/></label>
   <button type="button" disabled={busy} onClick={()=>void run()} data-testid="ov-export-button" className="bg-[#2C5E43] disabled:opacity-50 text-white text-xs font-bold py-2.5 px-3 rounded-xl">{busy?tr('Vérification…','جارٍ التحقق…'):tr('Sauvegarder / Exporter','حفظ / تصدير')}</button>
  </>}
  {android&&<p className="text-xs text-slate-600">{tr('Android : choisissez un dossier local (4 Mio chiffrés maximum). Annulation/interruption : aucun fichier confirmé, ne pas utiliser un fichier incomplet.','أندرويد: اختر مجلداً محلياً (4 ميبيبايت مشفرة كحد أقصى). عند الإلغاء أو الانقطاع لا يتم تأكيد أي ملف؛ لا تستخدم ملفاً ناقصاً.')}</p>}
  <p role="status" data-testid="ov-export-result" className="break-all text-xs text-slate-700">{report}</p>
 </section>;
}
