import { uiText } from '../utils/uiText';
import { useState } from 'react';
import { db, type VetDiseaseRecord as Disease, type VetCaseRecord, type VetProductRecord as Product, type FieldPhoto } from '../db';
import { useLanguage } from '../context/LanguageContext';
import { getTodayLocalYmd } from '../utils/gestation';

const input='border rounded-lg p-2 w-full min-w-0 bg-white';
const button='bg-[#2C5E43] text-white rounded-lg px-3 py-2 font-bold';
const panel='rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-3 text-sm';
function useLabel(){
  const ar=useLanguage().language==='ar';
  return (fr:string,arabic:string)=>ar?arabic:fr;
}
async function compress(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12000000) throw Error('JPEG / PNG / WebP · 12 MB');
  const bmp=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,1440/Math.max(bmp.width,bmp.height));
  canvas.width=Math.max(1,Math.round(bmp.width*scale));
  canvas.height=Math.max(1,Math.round(bmp.height*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Image');
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bmp,0,0,canvas.width,canvas.height);
  bmp.close();
  return canvas.toDataURL('image/jpeg',0.84);
}
function Photos({photos,save,notice=false}:{photos:FieldPhoto[];save:(v:FieldPhoto[])=>Promise<boolean|void>;notice?:boolean}){
  const t=useLabel();
  const [busy,setBusy]=useState(false);
  return <div className="space-y-2">
    {photos.map((x,i)=><figure key={i} className="bg-white rounded-lg p-2 break-words">
      <img className="w-full rounded" src={x.image.startsWith('data:image/jpeg;base64,')?x.image:undefined} alt={t(x.fr,x.ar)}/>
      <figcaption>{t(x.fr,x.ar)} · {x.zone} {x.stage} · {x.source} · {x.date}</figcaption>
      <button disabled={busy} className="text-red-800" onClick={async()=>{
        if(!confirm(t('Retirer cette photo ?','حذف الصورة؟')))return;
        try{await save(photos.filter((_,j)=>j!==i))}catch(e){alert(String(e))}
      }}>{t('Retirer','حذف')}</button></figure>)}
    <details><summary className="cursor-pointer font-bold">{notice?t('+ Photo de notice','إضافة صورة النشرة'):t('+ Photo documentée','إضافة صورة موثقة')}</summary>
      <form className="space-y-2 mt-2" onSubmit={async e=>{
        e.preventDefault();const form=e.currentTarget;const data=new FormData(form);
        const field=(k:string)=>String(data.get(k)||'').trim();
        setBusy(true);
        try{
          if(!field('source')||(!field('ar')&&!field('fr')))throw Error(t('Source et légende requises','المصدر والوصف مطلوبان'));
          const image=await compress(data.get('image') as File);
          const stored=await save([...photos,{image,source:field('source'),ar:field('ar')||field('fr'),fr:field('fr')||field('ar'),zone:field('zone'),stage:field('stage'),date:getTodayLocalYmd()}]);
          if(stored!==false)form.reset();
        }catch(err){alert(String(err))}finally{setBusy(false)}
      }}>
        <input className={input} required type="file" name="image" accept="image/jpeg,image/png,image/webp"/>
        <input className={input} name="source" required placeholder={t('Source et droits','المصدر وحقوق الاستخدام')}/>
        <input className={input} name="fr" placeholder="Légende FR"/><input className={input} name="ar" dir="rtl" placeholder="الوصف بالعربية"/>
        {!notice&&<><input className={input} name="zone" placeholder={t('Zone','الموضع')}/><input className={input} name="stage" placeholder={t('Stade observé','المرحلة الملاحظة')}/></>}
        <label className="block"><input required type="checkbox"/> {t('Image autorisée. Incluse dans les sauvegardes.','لدي حق استخدام الصورة. ستُحفظ ضمن النسخ الاحتياطية.')}</label>
        <button className={button} disabled={busy}>{t('Enregistrer','حفظ')}</button>
      </form>
    </details>
  </div>
}
export function Atlas({items,cases,reload}:{items:Disease[];cases:VetCaseRecord[];reload:()=>Promise<void>}){
  const t=useLabel();
  const [ids,setIds]=useState(['','']);
  const [example,setExample]=useState('');
  const name=(d:Disease)=>t(d.nom_fr,d.nom_ar||d.nom_fr);
  const count=(id:string)=>new Set(cases.filter(c=>c.maladie_id===id&&c.statut_diagnostic!=='hypothese_ecartee'&&['en_cours','rechute'].includes(c.evolution)).flatMap(c=>c.animal_ids)).size;
  return <section className={panel}>
    {items.filter(d=>d.seuil_animaux&&count(d.id)>=d.seuil_animaux).map(d=><p className="text-red-800" key={d.id}>{t('Seuil atteint','بلوغ الحد')} · {name(d)} · {count(d.id)} / {d.seuil_animaux}</p>)}
    <details><summary className="cursor-pointer font-bold">{t('Atlas photos · Comparer deux fiches','أطلس الصور · مقارنة حالتين')}</summary>
      <p className="py-2">{t('Références hors ligne. Aucun diagnostic automatique.','مراجع دون اتصال. لا يوجد تشخيص آلي.')}</p>
      <div className="grid grid-cols-2 gap-2">{ids.map((id,i)=>{
        const d=items.find(x=>x.id===id);
        return <div key={i} className="min-w-0 space-y-2">
          <select className={input} value={id} onChange={e=>setIds(ids.map((v,j)=>i===j?e.target.value:v))}>
            <option value="">{t('Fiche','بطاقة')} {i+1}</option>
            {items.filter(x=>!x.archivee&&x.id!==ids[1-i]).map(x=><option key={x.id} value={x.id}>{name(x)} ({x.atlas?.length||0})</option>)}
          </select>
          {d&&<div key={d.id} className="space-y-2 break-words">
            <b>{name(d)}</b><p>{d.signes.map(uiText).join(' · ')}</p>
            <p>{d.source}</p>
            <Photos photos={d.atlas||[]} save={async atlas=>{
              await db.transaction('rw',db.vet_diseases,async()=>{
                const fresh=await db.vet_diseases.get(d.id);
                if(!fresh||JSON.stringify(fresh.atlas)!==JSON.stringify(d.atlas))throw Error(t('Actualiser la fiche','حدّث البطاقة'));
                await db.vet_diseases.update(d.id,{atlas});
              });await reload()
            }}/>
            <form onSubmit={async e=>{
              e.preventDefault();const n=Number(new FormData(e.currentTarget).get('limit'));
              await db.vet_diseases.update(d.id,{seuil_animaux:n||undefined});await reload()
            }}>
              <label>{t('Seuil en animaux distincts, cas en cours ou rechutes, suspicions incluses. Vide pour désactiver.','حد الحيوانات المختلفة في الحالات الجارية والانتكاسات بما فيها الاشتباه. اتركه فارغًا للتعطيل.')}
                <input className={input} type="number" min="1" step="1" name="limit" defaultValue={d.seuil_animaux}/></label>
              <button className={button}>{t('Appliquer','تطبيق')}</button>
            </form>
          </div>}
        </div>
      })}</div>
      <label className="block pt-3">{t('Photo de la ferme à comparer, non enregistrée','صورة من المزرعة للمقارنة فقط دون حفظ')}
        <input className={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
          const file=e.target.files?.[0];setExample('');
          if(file)try{setExample(await compress(file))}catch(err){alert(String(err))}
        }}/></label>
      {example&&<button onClick={()=>setExample('')}><img src={example} alt="Comparaison"/>{t('Fermer la photo','إغلاق الصورة')}</button>}
    </details>
  </section>
}

export function Pharmacy({items,reload}:{items:Product[];reload:()=>Promise<void>}){
  const t=useLabel();
  const [id,select]=useState('');
  const p=items.find(x=>x.id===id);
  const today=getTodayLocalYmd();
  const lots=(x:Product)=>x.lots_pharmacie??(x.numero_lot?[{numero:x.numero_lot,peremption:x.date_peremption||''}]:[]);
  const expired=items.flatMap(x=>lots(x).filter(l=>l.peremption&&l.peremption<=today).map(l=>x.nom_commercial+' · '+l.numero+' · '+l.peremption));
  async function update(p:Product,patch:Partial<Product>){
    try{
      await db.transaction('rw',db.vet_products,async()=>{
        const fresh=await db.vet_products.get(p.id);
        if(!fresh||JSON.stringify(fresh)!==JSON.stringify(p))throw Error(t('Fiche modifiée, actualiser','حدّث البطاقة'));
        await db.vet_products.update(p.id,patch)
      });await reload();return true
    }catch(e){alert(String(e));return false}
  }
  return <section className={panel}>
    {!!expired.length&&<p className="text-red-800">{t('Échéance atteinte','انتهاء الصلاحية')} · {expired.join(' / ')}</p>}
    <details><summary className="font-bold cursor-pointer">{t('Pharmacie · Lots, péremption et notices','الصيدلية · الدفعات والصلاحية والنشرات')}</summary>
      <select className={input} value={id} onChange={e=>select(e.target.value)}>
        <option value="">{t('Choisir un produit','اختيار منتج')}</option>
        {items.map(x=><option key={x.id} value={x.id}>{x.nom_commercial}</option>)}
      </select>
      {p&&<div key={p.id} className="space-y-2 mt-2">
        {lots(p).map((l,i)=><div className="flex justify-between bg-white rounded p-2" key={l.numero}>
          <span>{l.numero} · {l.peremption||'—'}</span>
          <button onClick={()=>{if(confirm(t('Retirer ce lot de la liste ?','إزالة الدفعة؟')))void update(p,{lots_pharmacie:lots(p).filter((_,j)=>i!==j)})}}>{t('Retirer','إزالة')}</button>
        </div>)}
        <form className="space-y-2" onSubmit={async e=>{
          e.preventDefault();const form=e.currentTarget,data=new FormData(form);
          const numero=String(data.get('lot')).trim(),peremption=String(data.get('date'));
          if(!numero||lots(p).some(l=>l.numero.toLowerCase()===numero.toLowerCase()))return alert(t('Numéro vide ou déjà utilisé','رقم فارغ أو مكرر'));
          if(await update(p,{lots_pharmacie:[...lots(p),{numero,peremption}]}))form.reset()
        }}>
          <input required className={input} name="lot" placeholder={t('N° de lot','رقم الدفعة')}/>
          <label>{t('Péremption','انتهاء الصلاحية')}<input required className={input} name="date" type="date"/></label>
          <button className={button}>{t('Ajouter le lot','إضافة الدفعة')}</button>
        </form>
        <Photos notice photos={p.notices||[]} save={notices=>update(p,{notices})}/>
      </div>}
    </details>
  </section>
}
