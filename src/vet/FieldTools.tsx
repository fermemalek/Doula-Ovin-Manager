import { uiText } from '../utils/uiText';
import { useEffect, useRef, useState } from 'react';
import { db, type VetDiseaseRecord as Disease, type VetCaseRecord, type VetProductRecord as Product, type FieldPhoto } from '../db';
import { useLanguage } from '../context/LanguageContext';
import { getTodayLocalYmd } from '../utils/gestation';
import {
  getReferenceGapForDisease,
  getReferenceAtlasImageUrl,
  getReferencePhotosForDisease,
  type ReferenceAtlasPhoto
} from './referenceAtlasData';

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
export function ReferencePhotoLightbox({
  photo,
  onClose
}: {
  photo: ReferenceAtlasPhoto | null;
  onClose: () => void;
}) {
  const isAr = useLanguage().language === 'ar';
  if (!photo) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-3.5 space-y-2.5 shadow-2xl text-xs"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="bg-emerald-100 text-emerald-900 font-extrabold px-2 py-0.5 rounded-full text-[10px]">
            {isAr ? 'مرجع بيطري موثق · دون اتصال' : 'Référence vétérinaire · hors ligne'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-2.5 py-1 rounded-lg"
          >
            {isAr ? 'إغلاق' : 'Fermer'}
          </button>
        </div>
        <img
          src={getReferenceAtlasImageUrl(photo.file)}
          alt={isAr ? photo.captionAr : photo.captionFr}
          className="w-full max-h-[55vh] object-contain rounded-xl bg-slate-100"
        />
        <p className="font-bold text-slate-900 text-sm">
          {isAr ? photo.captionAr : photo.captionFr}
        </p>
        <p className="text-[11px] text-slate-600">
          <strong>{isAr ? 'الموضع:' : 'Zone :'}</strong> {isAr ? photo.zoneAr : photo.zoneFr}
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px] text-slate-700 space-y-1">
          <p><strong>{isAr ? 'المؤلف:' : 'Auteur :'}</strong> {photo.author}</p>
          <p><strong>{isAr ? 'المصدر / المؤسسة:' : 'Institution / Source :'}</strong> {photo.institution}</p>
          <p>
            <strong>{isAr ? 'الرخصة:' : 'Licence :'}</strong>{' '}
            <a href={photo.licenseUrl} target="_blank" rel="noreferrer" className="text-blue-700 underline">
              {photo.license}
            </a>{' '}
            · {isAr ? 'تاريخ المراجعة:' : 'Consulté le'} {photo.consultedDate}
          </p>
          <p className="break-all">
            <strong>{isAr ? 'صفحة المصدر:' : 'Page source :'}</strong>{' '}
            <a href={photo.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-700 underline">
              {photo.sourceUrl}
            </a>
          </p>
        </div>
        <p className="text-[10px] text-slate-500">
          {isAr
            ? 'المصدر الوثائقي منفصل عن الاعتماد البيطري الطبي للبطاقة. لا يوجد أي تشخيص آلي.'
            : 'Provenance documentaire vérifiée — distincte de la validation vétérinaire médicale. Aucun diagnostic automatique.'}
        </p>
      </div>
    </div>
  );
}

export function DiseasePhotoGallery({
  disease,
  reload,
  onCompare
}: {
  disease: Disease;
  reload: () => Promise<void>;
  onCompare?: (diseaseId: string) => void;
}) {
  const isAr = useLanguage().language === 'ar';
  const [zoomPhoto, setZoomPhoto] = useState<ReferenceAtlasPhoto | null>(null);
  const refPhotos = getReferencePhotosForDisease(disease.id);
  const gap = getReferenceGapForDisease(disease.id);
  const privatePhotos = disease.atlas || [];

  const savePrivatePhotos = async (atlas: FieldPhoto[]) => {
    await db.transaction('rw', db.vet_diseases, async () => {
      const fresh = await db.vet_diseases.get(disease.id);
      if (!fresh || JSON.stringify(fresh.atlas) !== JSON.stringify(disease.atlas)) {
        throw Error(isAr ? 'حدّث البطاقة' : 'Actualiser la fiche');
      }
      await db.vet_diseases.update(disease.id, { atlas });
    });
    await reload();
  };

  return (
    <div className="space-y-2.5 pt-1" dir={isAr ? 'rtl' : 'ltr'} onClick={e => e.stopPropagation()}>
      <ReferencePhotoLightbox photo={zoomPhoto} onClose={() => setZoomPhoto(null)} />

      {/* Bloc 1 : Photos de référence vétérinaire (hors ligne) */}
      <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-extrabold text-emerald-900">
            {isAr
              ? `صور مرجعية بيطرية (دون اتصال · ${refPhotos.length})`
              : `Photos de référence vétérinaire (hors ligne · ${refPhotos.length})`}
          </span>
          {onCompare && (
            <button
              type="button"
              onClick={() => onCompare(disease.id)}
              className="bg-[#2C5E43] text-white text-[10px] font-bold px-2.5 py-1 rounded-lg"
            >
              {isAr ? 'مقارنة في الأطلس' : 'Comparer dans l’Atlas'}
            </button>
          )}
        </div>

        {refPhotos.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {refPhotos.map(p => (
              <figure key={p.id} className="bg-white rounded-lg border border-emerald-100 p-2 space-y-1.5">
                <button
                  type="button"
                  onClick={() => setZoomPhoto(p)}
                  className="block w-full text-left group relative"
                  aria-label={isAr ? 'تكبير الصورة' : 'Agrandir la photo'}
                >
                  <img
                    src={getReferenceAtlasImageUrl(p.file)}
                    alt={isAr ? p.captionAr : p.captionFr}
                    loading="lazy"
                    className="w-full h-36 object-cover rounded-md bg-slate-100 group-hover:opacity-95 transition-opacity"
                  />
                  <span className="absolute bottom-1.5 right-1.5 bg-black/65 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                    {isAr ? 'تكبير' : 'Agrandir'}
                  </span>
                </button>
                <figcaption className="text-[11px] text-slate-800 font-semibold leading-snug">
                  {isAr ? p.captionAr : p.captionFr}
                </figcaption>
                <p className="text-[10px] text-slate-500 leading-tight">
                  <strong>{isAr ? 'المصدر:' : 'Crédit :'}</strong> {p.author} · {p.license} ·{' '}
                  <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-700 underline">
                    {isAr ? 'الرابط' : 'Source'}
                  </a>
                </p>
              </figure>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
            {isAr
              ? gap?.reasonAr || 'لا تتوفر حالياً صورة مرجعية موثقة لهذه البطاقة.'
              : gap?.reasonFr || 'Aucune photo de référence vérifiée n’est encore disponible pour cette fiche.'}
          </p>
        )}

        <p className="text-[10px] text-emerald-800/80">
          {isAr
            ? 'مراجع بصرية موثقة المصدر فقط (منفصلة عن الاعتماد الطبي البيطري) · لا يوجد تشخيص آلي.'
            : 'Références visuelles sourcées (distinctes de la validation vétérinaire médicale) · Aucun diagnostic automatique.'}
        </p>
      </div>

      {/* Bloc 2 : Photos privées de l'élevage (locales uniquement) */}
      <div className="bg-amber-50/40 border border-amber-200 rounded-xl p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-amber-900">
            {isAr
              ? `صور خاصة بالمزرعة (محلية فقط · ${privatePhotos.length})`
              : `Photos privées de l’élevage (locales · ${privatePhotos.length})`}
          </span>
        </div>
        <Photos photos={privatePhotos} save={savePrivatePhotos} />
      </div>
    </div>
  );
}

export function Atlas({
  items,
  cases,
  reload,
  focusDiseaseId,
  focusTrigger = 0
}: {
  items: Disease[];
  cases: VetCaseRecord[];
  reload: () => Promise<void>;
  focusDiseaseId?: string;
  focusTrigger?: number;
}) {
  const isAr = useLanguage().language === 'ar';
  const t = useLabel();
  const [ids, setIds] = useState(['', '']);
  const [example, setExample] = useState('');
  const [zoomPhoto, setZoomPhoto] = useState<ReferenceAtlasPhoto | null>(null);
  const detailsRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    if (focusTrigger > 0 && focusDiseaseId) {
      setIds(prev => [focusDiseaseId, prev[1] === focusDiseaseId ? '' : prev[1]]);
      if (detailsRef.current) {
        detailsRef.current.open = true;
        detailsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [focusDiseaseId, focusTrigger]);

  const name = (d: Disease) => t(d.nom_fr, d.nom_ar || d.nom_fr);
  const count = (id: string) =>
    new Set(
      cases
        .filter(
          c =>
            c.maladie_id === id &&
            c.statut_diagnostic !== 'hypothese_ecartee' &&
            ['en_cours', 'rechute'].includes(c.evolution)
        )
        .flatMap(c => c.animal_ids)
    ).size;

  return (
    <section className={panel} dir={isAr ? 'rtl' : 'ltr'}>
      <ReferencePhotoLightbox photo={zoomPhoto} onClose={() => setZoomPhoto(null)} />
      {items
        .filter(d => d.seuil_animaux && count(d.id) >= d.seuil_animaux)
        .map(d => (
          <p className="text-red-800" key={d.id}>
            {t('Seuil atteint', 'بلوغ الحد')} · {name(d)} · {count(d.id)} / {d.seuil_animaux}
          </p>
        ))}
      <details ref={detailsRef}>
        <summary className="cursor-pointer font-bold">
          {t('Atlas photos · Comparer deux fiches', 'أطلس الصور · مقارنة حالتين')}
        </summary>
        <p className="py-2">
          {t('Références hors ligne. Aucun diagnostic automatique.', 'مراجع دون اتصال. لا يوجد تشخيص آلي.')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {ids.map((id, i) => {
            const d = items.find(x => x.id === id);
            const refs = d ? getReferencePhotosForDisease(d.id) : [];
            const gap = d ? getReferenceGapForDisease(d.id) : undefined;
            return (
              <div key={i} className="min-w-0 space-y-2 bg-white/70 rounded-xl p-2 border border-emerald-100">
                <select
                  className={input}
                  value={id}
                  onChange={e => setIds(ids.map((v, j) => (i === j ? e.target.value : v)))}
                >
                  <option value="">
                    {t('Fiche', 'بطاقة')} {i + 1}
                  </option>
                  {items
                    .filter(x => !x.archivee && x.id !== ids[1 - i])
                    .map(x => {
                      const nRef = getReferencePhotosForDisease(x.id).length;
                      const nPriv = x.atlas?.length || 0;
                      return (
                        <option key={x.id} value={x.id}>
                          {name(x)} ({nRef} {t('réf.', 'مرجع')}{nPriv > 0 ? ` + ${nPriv} ${t('priv.', 'خاص')}` : ''})
                        </option>
                      );
                    })}
                </select>
                {d && (
                  <div key={d.id} className="space-y-2 break-words">
                    <b className="block text-slate-900">{name(d)}</b>
                    <p className="text-xs text-slate-700">{d.signes.map(uiText).join(' · ')}</p>
                    <p className="text-[11px] text-slate-500">{uiText(d.source)}</p>

                    {/* Photos de référence */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-extrabold text-emerald-900">
                        {t('Photos de référence', 'صور مرجعية')} ({refs.length})
                      </p>
                      {refs.length > 0 ? (
                        refs.map(p => (
                          <figure key={p.id} className="bg-white rounded-lg p-1.5 border border-emerald-100 space-y-1">
                            <button type="button" onClick={() => setZoomPhoto(p)} className="block w-full">
                              <img
                                className="w-full h-36 object-cover rounded"
                                src={getReferenceAtlasImageUrl(p.file)}
                                alt={isAr ? p.captionAr : p.captionFr}
                                loading="lazy"
                              />
                            </button>
                            <figcaption className="text-[11px] text-slate-700">
                              {isAr ? p.captionAr : p.captionFr}
                            </figcaption>
                            <p className="text-[10px] text-slate-500">
                              {p.author} · {p.license}
                            </p>
                          </figure>
                        ))
                      ) : (
                        <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded p-1.5">
                          {isAr ? gap?.reasonAr : gap?.reasonFr}
                        </p>
                      )}
                    </div>

                    {/* Photos privées de l'élevage */}
                    <div className="space-y-1">
                      <p className="text-[11px] font-extrabold text-amber-900">
                        {t('Photos privées élevage', 'صور خاصة بالمزرعة')} ({d.atlas?.length || 0})
                      </p>
                      <Photos
                        photos={d.atlas || []}
                        save={async atlas => {
                          await db.transaction('rw', db.vet_diseases, async () => {
                            const fresh = await db.vet_diseases.get(d.id);
                            if (!fresh || JSON.stringify(fresh.atlas) !== JSON.stringify(d.atlas))
                              throw Error(t('Actualiser la fiche', 'حدّث البطاقة'));
                            await db.vet_diseases.update(d.id, { atlas });
                          });
                          await reload();
                        }}
                      />
                    </div>

                    <form
                      onSubmit={async e => {
                        e.preventDefault();
                        const n = Number(new FormData(e.currentTarget).get('limit'));
                        await db.vet_diseases.update(d.id, { seuil_animaux: n || undefined });
                        await reload();
                      }}
                    >
                      <label className="text-xs">
                        {t(
                          'Seuil en animaux distincts, cas en cours ou rechutes, suspicions incluses. Vide pour désactiver.',
                          'حد الحيوانات المختلفة في الحالات الجارية والانتكاسات بما فيها الاشتباه. اتركه فارغًا للتعطيل.'
                        )}
                        <input
                          className={input}
                          type="number"
                          min="1"
                          step="1"
                          name="limit"
                          defaultValue={d.seuil_animaux}
                        />
                      </label>
                      <button className={button}>{t('Appliquer', 'تطبيق')}</button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <label className="block pt-3">
          {t('Photo de la ferme à comparer, non enregistrée', 'صورة من المزرعة للمقارنة فقط دون حفظ')}
          <input
            className={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={async e => {
              const file = e.target.files?.[0];
              setExample('');
              if (file)
                try {
                  setExample(await compress(file));
                } catch (err) {
                  alert(String(err));
                }
            }}
          />
        </label>
        {example && (
          <button onClick={() => setExample('')}>
            <img src={example} alt="Comparaison" />
            {t('Fermer la photo', 'إغلاق الصورة')}
          </button>
        )}
      </details>
    </section>
  );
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
