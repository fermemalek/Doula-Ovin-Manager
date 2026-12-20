import { uiText } from '../utils/uiText';
// src/purchase/BatchPurchaseForm.tsx
import React, { useState, useMemo } from 'react';
import { genererChronoAutomatique } from '../utils/chrono';
import { useLanguage } from '../context/LanguageContext';
import { getTodayLocalYmd } from '../utils/gestation';
import {
  buildBatchTags,
  createBatchPurchaseAtomic,
  type BatchEweGestationOverride
} from './batchPurchase';
import {
  GestationSection,
  createInitialGestationFormValue,
  type GestationFormValue
} from '../components/GestationSection';

export const BatchPurchaseForm: React.FC = () => {
  const { language } = useLanguage();
  const isAr = language === 'ar';

  const [dateArrivee, setDateArrivee] = useState(new Date().toISOString().split('T')[0]);
  const [annee, setAnnee] = useState(new Date().getFullYear().toString().slice(-2));
  const [wilaya, setWilaya] = useState('');
  const [startChrono, setStartChrono] = useState('00001');
  const [race, setRace] = useState('');
  const [provenance, setProvenance] = useState('');
  const [dateNaissance, setDateNaissance] = useState('');

  // Composition : brebis, moutons, ou mixte
  const [nbBrebis, setNbBrebis] = useState<string>('0');
  const [poidsMoyenBrebis, setPoidsMoyenBrebis] = useState<string>('');
  const [gestationForm, setGestationForm] = useState<GestationFormValue>(() =>
    createInitialGestationFormValue()
  );
  const [customizePerEwe, setCustomizePerEwe] = useState(false);
  const [eweOverrides, setEweOverrides] = useState<Record<number, BatchEweGestationOverride>>({});

  const [nbMoutons, setNbMoutons] = useState<string>('0');
  const [poidsMoyenMoutons, setPoidsMoyenMoutons] = useState<string>('');

  // Prix total ou unitaire
  const [prixMode, setPrixMode] = useState<'total' | 'unitaire'>('total');
  const [prixSaisi, setPrixSaisi] = useState<string>('');
  const [signes, setSignes] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const countBrebis = Math.max(0, parseInt(nbBrebis, 10) || 0);
  const countMoutons = Math.max(0, parseInt(nbMoutons, 10) || 0);
  const totalCount = countBrebis + countMoutons;

  const tagPreview = useMemo(() => {
    if (!annee.trim() || !wilaya.trim() || !/^\d+$/.test(startChrono.trim()) || totalCount <= 0) {
      return null;
    }
    try {
      const tags = buildBatchTags(annee, wilaya, startChrono, Math.min(totalCount, 500));
      if (tags.length === 0) return null;
      return tags.length === 1 ? tags[0] : `${tags[0]} → ${tags[tags.length - 1]}`;
    } catch {
      return null;
    }
  }, [annee, wilaya, startChrono, totalCount]);

  const priceSummary = useMemo(() => {
    const val = parseFloat(prixSaisi);
    if (isNaN(val) || val < 0 || totalCount <= 0) return null;
    if (prixMode === 'total') {
      return { total: val, perHead: val / totalCount };
    }
    return { total: val * totalCount, perHead: val };
  }, [prixSaisi, prixMode, totalCount]);

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDateArrivee(val);
    if (val) setAnnee(val.substring(2, 4));
  };

  const handleWilayaChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setWilaya(val);
    if (val.length === 2) {
      const nextChrono = await genererChronoAutomatique(annee, val);
      setStartChrono(nextChrono);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg(null);
    setIsSaving(true);

    try {
      const res = await createBatchPurchaseAtomic({
        annee,
        wilaya,
        startChrono,
        race,
        dateArrivee,
        provenance,
        dateNaissance: dateNaissance || undefined,
        nbBrebis: countBrebis,
        poidsMoyenBrebis: parseFloat(poidsMoyenBrebis) || 0,
        brebisGestantes: gestationForm.estGestante,
        gestationMode: gestationForm.estGestante ? gestationForm.mode : undefined,
        dateSaillie: gestationForm.estGestante ? gestationForm.dateSaillie || undefined : undefined,
        dateConstatGestation: gestationForm.dateConstat || getTodayLocalYmd(),
        moisGestation:
          gestationForm.estGestante && gestationForm.mode === 'duree_estimee'
            ? parseFloat(gestationForm.moisEstimes)
            : undefined,
        joursGestationSup:
          gestationForm.estGestante && gestationForm.mode === 'duree_estimee'
            ? parseInt(gestationForm.joursSup, 10) || 0
            : 0,
        eweGestationOverrides: customizePerEwe ? eweOverrides : undefined,
        nbMoutons: countMoutons,
        poidsMoyenMoutons: parseFloat(poidsMoyenMoutons) || 0,
        prixMode,
        prixSaisi: prixSaisi ? parseFloat(prixSaisi) : 0,
        signes: signes || undefined
      });

      const detailsParts: string[] = [];
      if (res.nbBrebis > 0) detailsParts.push(`${res.nbBrebis} brebis`);
      if (res.nbMoutons > 0) detailsParts.push(`${res.nbMoutons} mouton${res.nbMoutons > 1 ? 's' : ''}`);

      alert(
        isAr
          ? `تم تسجيل ${res.count} رأس في الاحتياطي بنجاح (${res.firstTag} → ${res.lastTag}) !`
          : `Achat par lot enregistré en Réserve : ${res.count} têtes (${detailsParts.join(' + ')})\nBoucles : ${res.firstTag}${res.count > 1 ? ` → ${res.lastTag}` : ''}`
      );

      // Préparer le prochain chrono libre si la wilaya reste la même
      if (wilaya.length === 2) {
        const nextChrono = await genererChronoAutomatique(annee, wilaya);
        setStartChrono(nextChrono);
      }
      setNbBrebis('0');
      setPoidsMoyenBrebis('');
      setGestationForm(createInitialGestationFormValue());
      setCustomizePerEwe(false);
      setEweOverrides({});
      setNbMoutons('0');
      setPoidsMoyenMoutons('');
      setPrixSaisi('');
      setSignes('');
    } catch (err: any) {
      setErrorMsg(err?.message || "Erreur lors de l'enregistrement de l'achat par lot.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 space-y-5 max-w-2xl mx-auto">
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold p-3 rounded-xl">
          {errorMsg}
        </div>
      )}

      {/* 1. Identification & Infos communes */}
      <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
          {isAr ? 'معلومات الدفعة والترقيم' : 'Identification du lot d’achat'}
        </h2>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {isAr ? 'أول رقم تسلسلي (AA-WW-CCCCC) *' : '1ᵉʳ numéro de boucle (AA-WW-CCCCC) *'}
          </label>
          <div className="flex items-center gap-1.5 min-w-0">
            <input
              type="text"
              maxLength={2}
              required
              value={annee}
              onChange={e => setAnnee(e.target.value)}
              className="w-14 flex-shrink-0 text-center border border-gray-300 rounded-lg p-2.5 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
              placeholder="26"
            />
            <span className="text-gray-500 font-bold">-</span>
            <input
              type="text"
              maxLength={2}
              required
              value={wilaya}
              onChange={handleWilayaChange}
              className="w-14 flex-shrink-0 text-center border border-gray-300 rounded-lg p-2.5 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
              placeholder="17"
            />
            <span className="text-gray-500 font-bold">-</span>
            <input
              type="text"
              required
              value={startChrono}
              onChange={e => setStartChrono(e.target.value)}
              placeholder="00001"
              className="flex-1 min-w-0 text-center border border-gray-300 bg-white rounded-lg p-2.5 font-bold text-gray-800 outline-none focus:ring-2 focus:ring-[#2C5E43]"
            />
          </div>
          {tagPreview && (
            <p className="text-xs font-bold text-[#2C5E43] mt-1.5">
              {uiText("Plage générée (")}{totalCount} {uiText("tête")}{totalCount > 1 ? 's' : ''}) : {tagPreview}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {isAr ? 'السلالة' : 'Race'}
            </label>
            <input
              type="text"
              list="races-list-batch"
              value={race}
              onChange={e => setRace(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              placeholder={isAr ? 'اختر أو أدخل السلالة' : 'Ex: Ouled Djellal'}
            />
            <datalist id="races-list-batch">
              <option value="Ouled Djellal" />
              <option value="Hamra" />
              <option value="Rhemra" />
              <option value="Barberine" />
              <option value="D'man" />
            </datalist>
          </div>
          <div className="min-w-0">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {isAr ? 'تاريخ الوصول' : "Date d'arrivée"}
            </label>
            <input
              type="date"
              value={dateArrivee}
              onChange={handleDateChange}
              className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {isAr ? 'المصدر' : 'Provenance'}
            </label>
            <input
              type="text"
              value={provenance}
              onChange={e => setProvenance(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              placeholder={isAr ? 'مثال: سوق الجلفة' : 'Ex: Marché de Djelfa'}
            />
          </div>
          <div className="min-w-0">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {isAr ? 'تاريخ الميلاد التقديري (اختياري)' : 'Date de naissance estimée (optionnel)'}
            </label>
            <input
              type="date"
              value={dateNaissance}
              onChange={e => setDateNaissance(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
            />
          </div>
        </div>
      </div>

      {/* 2. Composition du lot (Brebis / Moutons / Mixte) */}
      <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
        <div>
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            {isAr ? 'تركيبة الدفعة' : 'Composition du lot'}
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {isAr
              ? 'يمكنك إدخال نعاج فقط، أو خراف/ذكور فقط، أو كلاهما معاً.'
              : 'Brebis seules, moutons/mâles seuls, ou lot mixte (laissez 0 si absent).'}
          </p>
        </div>

        {/* Bloc Brebis (Femelles) */}
        <div className="bg-pink-50/60 border border-pink-200 rounded-xl p-3.5 space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-pink-900">
            {isAr ? 'النعاج (إناث)' : 'Brebis (Femelles)'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-pink-800 mb-1">
                {isAr ? 'عدد النعاج' : 'Nombre de brebis'}
              </label>
              <input
                type="number"
                min="0"
                max="500"
                value={nbBrebis}
                onChange={e => setNbBrebis(e.target.value)}
                className="w-full border border-pink-300 bg-white rounded-lg p-2.5 text-center font-extrabold text-base outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-pink-800 mb-1">
                {isAr ? 'الوزن المتوسط للنعجة (كغ)' : 'Poids moyen / brebis (kg)'}
                {countBrebis > 0 ? ' *' : ''}
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                required={countBrebis > 0}
                disabled={countBrebis === 0}
                value={poidsMoyenBrebis}
                onChange={e => setPoidsMoyenBrebis(e.target.value)}
                placeholder={uiText("Ex: 52")}
                className="w-full border border-pink-300 bg-white disabled:bg-gray-100 rounded-lg p-2.5 text-center font-bold text-base outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          </div>

          {countBrebis > 0 && (
            <div className="pt-1 space-y-2.5 border-t border-pink-200/70">
              <GestationSection value={gestationForm} onChange={setGestationForm} compact />

              {countBrebis > 1 && countBrebis <= 50 && (
                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-pink-900">
                    <input
                      type="checkbox"
                      checked={customizePerEwe}
                      onChange={e => setCustomizePerEwe(e.target.checked)}
                      className="w-4 h-4 text-[#2C5E43] rounded"
                    />
                    {uiText("Personnaliser la gestation par brebis (")}{countBrebis} {uiText("brebis)")}
                  </label>

                  {customizePerEwe && (
                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {Array.from({ length: countBrebis }).map((_, idx) => {
                        const ov = eweOverrides[idx] || {
                          statut: gestationForm.estGestante ? 'gestante' : 'non_gestante',
                          mode: gestationForm.mode,
                          moisEstimes:
                            gestationForm.moisEstimes !== ''
                              ? parseFloat(gestationForm.moisEstimes)
                              : undefined,
                          joursSup: parseInt(gestationForm.joursSup, 10) || 0
                        };
                        const setOv = (partial: Partial<BatchEweGestationOverride>) =>
                          setEweOverrides(prev => ({
                            ...prev,
                            [idx]: { ...ov, ...partial }
                          }));
                        return (
                          <div
                            key={idx}
                            className="bg-white border border-pink-200 rounded-lg p-2 flex flex-wrap items-center gap-2 text-xs"
                          >
                            <span className="font-extrabold text-pink-900 w-20">{uiText("Brebis #")}{idx + 1}</span>
                            <select
                              value={ov.statut}
                              onChange={e =>
                                setOv({ statut: e.target.value as BatchEweGestationOverride['statut'] })
                              }
                              className="border border-pink-200 rounded px-2 py-1 text-xs font-bold"
                            >
                              <option value="gestante">{uiText("Gestante")}</option>
                              <option value="non_gestante">{uiText("Non gestante")}</option>
                              <option value="inconnu">{uiText("Statut inconnu")}</option>
                            </select>
                            {ov.statut === 'gestante' && (
                              <>
                                <select
                                  value={ov.mode || 'duree_estimee'}
                                  onChange={e =>
                                    setOv({ mode: e.target.value as BatchEweGestationOverride['mode'] })
                                  }
                                  className="border border-pink-200 rounded px-1.5 py-1 text-[11px]"
                                >
                                  <option value="duree_estimee">{uiText("Durée estimée")}</option>
                                  <option value="duree_inconnue">{uiText("Durée inconnue")}</option>
                                </select>
                                {(ov.mode || 'duree_estimee') === 'duree_estimee' && (
                                  <input
                                    type="number"
                                    min="0"
                                    max="6"
                                    step="1"
                                    placeholder={uiText("Mois")}
                                    value={ov.moisEstimes ?? ''}
                                    onChange={e =>
                                      setOv({
                                        moisEstimes:
                                          e.target.value === '' ? undefined : parseFloat(e.target.value)
                                      })
                                    }
                                    className="w-16 border border-pink-200 rounded px-1.5 py-1 text-xs font-bold"
                                  />
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bloc Moutons / Béliers (Mâles) */}
        <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-blue-900">
            {isAr ? 'الخراف / الكباش (ذكور)' : 'Moutons / Béliers (Mâles)'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-blue-800 mb-1">
                {isAr ? 'عدد الذكور' : 'Nombre de moutons (mâles)'}
              </label>
              <input
                type="number"
                min="0"
                max="500"
                value={nbMoutons}
                onChange={e => setNbMoutons(e.target.value)}
                className="w-full border border-blue-300 bg-white rounded-lg p-2.5 text-center font-extrabold text-base outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-blue-800 mb-1">
                {isAr ? 'الوزن المتوسط للخروف (كغ)' : 'Poids moyen / mouton (kg)'}
                {countMoutons > 0 ? ' *' : ''}
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                required={countMoutons > 0}
                disabled={countMoutons === 0}
                value={poidsMoyenMoutons}
                onChange={e => setPoidsMoyenMoutons(e.target.value)}
                placeholder={uiText("Ex: 45")}
                className="w-full border border-blue-300 bg-white disabled:bg-gray-100 rounded-lg p-2.5 text-center font-bold text-base outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Prix & Note */}
      <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
          {isAr ? 'السعر والملاحظات' : 'Tarification & Remarque'}
        </h2>

        <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setPrixMode('total')}
            className={`py-2 rounded-lg transition-colors ${
              prixMode === 'total' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-gray-500'
            }`}
          >
            {uiText("Prix total du lot (DZD)")}
          </button>
          <button
            type="button"
            onClick={() => setPrixMode('unitaire')}
            className={`py-2 rounded-lg transition-colors ${
              prixMode === 'unitaire' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-gray-500'
            }`}
          >
            {uiText("Prix par tête (DZD)")}
          </button>
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-600 mb-1">
            {prixMode === 'total' ? 'Montant total du lot (DZD)' : 'Prix moyen par animal (DZD)'}
          </label>
          <input
            type="number"
            min="0"
            step="1"
            value={prixSaisi}
            onChange={e => setPrixSaisi(e.target.value)}
            placeholder="0"
            className="w-full border border-gray-300 rounded-lg p-3 text-lg font-bold text-center outline-none focus:ring-2 focus:ring-[#2C5E43]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-600 mb-1">
            {uiText("Note / Référence du lot d'achat (optionnel)")}
          </label>
          <input
            type="text"
            value={signes}
            onChange={e => setSignes(e.target.value)}
            placeholder={uiText("Ex: Lot acheté chez M. Karim, bon état général")}
            className="w-full border border-gray-300 rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
          />
        </div>
      </div>

      {/* Synthèse avant validation */}
      {totalCount > 0 && (
        <div className="bg-[#2C5E43] text-white p-4 rounded-xl shadow-lg space-y-2 text-sm">
          <p className="text-xs font-extrabold uppercase tracking-wider text-green-200">
            {uiText("Synthèse de l'achat par lot")}
          </p>
          <div className="flex justify-between">
            <span className="text-green-100">{uiText("Effectif total :")}</span>
            <span className="font-black">
              {totalCount} {uiText("tête")}{totalCount > 1 ? 's' : ''} ({countBrebis} {uiText("brebis,")} {countMoutons} {uiText("mâles)")}
            </span>
          </div>
          {priceSummary && (
            <>
              <div className="flex justify-between">
                <span className="text-green-100">{uiText("Prix total :")}</span>
                <span className="font-bold">
                  {Math.round(priceSummary.total).toLocaleString('fr-FR')} {uiText("DZD")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-green-100">{uiText("Coût par tête :")}</span>
                <span className="font-bold">
                  {Math.round(priceSummary.perHead).toLocaleString('fr-FR')} {uiText("DZD / tête")}
                </span>
              </div>
            </>
          )}
          <div className="flex justify-between border-t border-white/20 pt-2 text-xs text-green-100">
            <span>{uiText("Destination :")}</span>
            <span className="font-bold text-white">{uiText("Réserve (Stock) — ajustable par fiche")}</span>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={isSaving || totalCount === 0}
        className="w-full bg-[#2C5E43] hover:bg-[#245035] disabled:bg-gray-400 active:bg-[#1a3b28] text-white font-bold py-4 rounded-xl shadow-lg active:scale-[0.98] transition-all"
      >
        {isSaving
          ? 'Enregistrement en cours...'
          : `Enregistrer le lot (${totalCount} tête${totalCount > 1 ? 's' : ''}) en Réserve`}
      </button>
    </form>
  );
};
