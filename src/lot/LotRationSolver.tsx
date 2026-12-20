import { uiText } from '../utils/uiText';
import { groupById } from '../quarantine';
// src/lot/LotRationSolver.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db, type Lot, type Formula, type FeedingPlan } from '../db';
import { useLanguage } from '../context/LanguageContext';

interface Props { lotId: number; onBack: () => void; }

export const LotRationSolver: React.FC<Props> = ({ lotId, onBack }) => {
  const { t, language, isRtl } = useLanguage();
  const [lot, setLot] = useState<Lot | null>(null);
  const [formulas, setFormulas] = useState<Formula[]>([]);
  
  // Paramètres de saisie
  const [phase, setPhase] = useState<'entretien_gestation' | 'lactation'>('entretien_gestation');
  const [formuleId, setFormuleId] = useState<number | null>(null);
  const [quantiteFourrage, setQuantiteFourrage] = useState<string>('1.5'); // kg par jour

  // Paramètres de distribution
  const [heureDebut, setHeureDebut] = useState<string>('07:00');
  const [delaiMin, setDelaiMin] = useState<number>(30);
  const [intervalleH, setIntervalleH] = useState<number>(6);
  const [ordreAliments, setOrdreAliments] = useState<'fourrage_puis_concentre' | 'concentre_puis_fourrage'>('fourrage_puis_concentre');
  const [dependanceActive, setDependanceActive] = useState<boolean>(true);
  const [notificationSonore, setNotificationSonore] = useState<boolean>(true);

  useEffect(() => {
    const loadData = async () => {
      const l = await groupById(lotId);
      if (l) {
        setLot(l);
        if (l.formula_id) {
          setFormuleId(l.formula_id);
        }
      }
      const f = (await db.formulas.toArray()).filter(item=>item.statut_formule!=='archived');
      setFormulas(f);
      if(l?.formula_id&&!f.some(x=>x.id===l.formula_id))setFormuleId(null);
      if (f.length > 0 && !l?.formula_id) {
        setFormuleId(f[0].id || null); // Pré-sélectionner la première formule
      }

      // Charger le plan existant pour pré-remplir les heures
      const existingPlan = await db.feeding_plans.where('lot_id').equals(lotId).first();
      if (existingPlan) {
        setHeureDebut(existingPlan.heure_debut);
        setDelaiMin(existingPlan.delai_min);
        setIntervalleH(existingPlan.intervalle_h);
        if (existingPlan.ordre_aliments) setOrdreAliments(existingPlan.ordre_aliments);
        if (existingPlan.dependance_active !== undefined) setDependanceActive(existingPlan.dependance_active);
        if (existingPlan.notification_sonore !== undefined) setNotificationSonore(existingPlan.notification_sonore);
      }
    };
    loadData();
  }, [lotId]);

  const handleFormuleChange = async (newFormuleId: number) => {
    setFormuleId(newFormuleId);
    if (lot && lot.id) {
      await db.lots.update(lot.id, { formula_id: newFormuleId });
      setLot({ ...lot, formula_id: newFormuleId });
    }
  };

  const handleSaveFeedingPlan = async () => {
    if (!lot?.effectif_N || !formuleChoisie || !calculs) return;
    const qteFoinSession = parseFloat(quantiteFourrage) / 2;
    const qteConcentreSession = calculs.grammesConcentre / 2;

    const planData: Omit<FeedingPlan, 'id'> = {
      lot_id: lot.id!,
      lot_nom: lot.nom,
      date_creation: new Date().toISOString(),
      heure_debut: heureDebut,
      delai_min: delaiMin,
      intervalle_h: intervalleH,
      qte_foin_session_kg: qteFoinSession,
      qte_concentre_session_g: qteConcentreSession,
      nom_formule: formuleChoisie.nom,
      nom_fourrage: calculs.nomFourrage,
      effectif_N: lot.effectif_N,
      cout_journalier_lot: formuleChoisie.prix_incomplet?undefined:calculs.coutTotalLot,
      ordre_aliments: ordreAliments,
      dependance_active: dependanceActive,
      notification_sonore: notificationSonore
    };

    const existing = await db.feeding_plans.where('lot_id').equals(lot.id!).first();
    if (existing && existing.id) {
      await db.feeding_plans.update(existing.id, planData);
    } else {
      await db.feeding_plans.add(planData);
    }
    alert(uiText("Planning de nourrissage journalier activé avec succès !"));
  };

  const formuleChoisie = useMemo(() => formulas.find(f => f.id === formuleId), [formulas, formuleId]);

  // LES ÉQUATIONS BIOLOGIQUES ET LA SOUSTRACTION
  const calculs = useMemo(() => {
    if (!lot?.effectif_N || !formuleChoisie || !quantiteFourrage) return null;

    const W = lot.poids_moyen_W;
    const N = lot.effectif_N;
    const qteFourrage = parseFloat(quantiteFourrage) || 0;

    // 1. Valeurs fixes du Lest (Apport 1) selon la phase
    const uflFourrage = phase === 'lactation' ? 0.68 : 0.40; // Foin luzerne ou Paille
    const pdiFourrage = phase === 'lactation' ? 105 : 10;

    // 2. Besoin de la brebis (W^0.75) - Coefficient standard Entretien (0.042)
    const W075 = Math.pow(W, 0.75);
    const besoinUFLIndividuel = 0.042 * W075; 
    const besoinPDIIndividuel = 3.25 * W075;

    // 3. Ce que couvre le fourrage (Apport 1)
    const apportUFLFourrage = qteFourrage * uflFourrage;
    const apportPDIFourrage = qteFourrage * pdiFourrage;

    // 4. LE RESIDU (Ce qu'il manque à combler par le Concentré)
    const residuUFL = besoinUFLIndividuel - apportUFLFourrage;
    const residuPDI = besoinPDIIndividuel - apportPDIFourrage;

    // 5. LA RÈGLE D'OR : Calcul du concentré avec la sécurité des 100g
    // Formule : ((Besoin - Fourrage) / Taux UFL de la formule) * 1000
    let grammesConcentre = 0;
    if (formuleChoisie.ufl_final > 0 && residuUFL > 0) {
      const calculBrut = (residuUFL / formuleChoisie.ufl_final) * 1000;
      // SÉCURITÉ : Minimum absolu de 100g par jour
      grammesConcentre = Math.max(100, calculBrut);
    }

    // 6. Calculs économiques pour le LOT ENTIER
    const kgConcentreLot = (grammesConcentre / 1000) * N;
    const coutTotalLot = kgConcentreLot * formuleChoisie.cout_dzd_kg;

    return {
      W, N, W075,
      besoinUFLIndividuel: parseFloat(besoinUFLIndividuel.toFixed(3)),
      besoinPDIIndividuel: parseFloat(besoinPDIIndividuel.toFixed(1)),
      uflFourrage, pdiFourrage,
      apportUFLFourrage: parseFloat(apportUFLFourrage.toFixed(3)),
      apportPDIFourrage: parseFloat(apportPDIFourrage.toFixed(1)),
      residuUFL: parseFloat(residuUFL.toFixed(3)),
      residuPDI: parseFloat(residuPDI.toFixed(1)),
      grammesConcentre: parseFloat(grammesConcentre.toFixed(0)),
      kgConcentreLot: parseFloat(kgConcentreLot.toFixed(1)),
      coutTotalLot: parseFloat(coutTotalLot.toFixed(2)),
      nomFourrage: phase === 'lactation' ? 'Foin Luzerne' : 'Paille (Blé/Orge)'
    };
  }, [lot, phase, formuleChoisie, quantiteFourrage]);

  if (lot && !lot.effectif_N) return <button onClick={onBack}>{uiText("Aucun animal à nourrir en groupe · Retour")}</button>;
  if (!lot) return <div className="p-4">{uiText("Chargement...")}</div>;

  const fourrageNameTranslated = calculs?.nomFourrage === 'Lactation (Foin Luzerne)' || phase === 'lactation'
    ? (language === 'ar' ? 'برسيم' : 'Foin Luzerne')
    : (language === 'ar' ? 'قش' : 'Paille (Blé/Orge)');

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-white border-b border-gray-200 p-4 sticky top-0 z-10 flex items-center gap-3">
        <button onClick={onBack} className="p-2 rounded-full bg-gray-100 active:scale-95">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-800" style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <div>
          <h1 className="text-xl font-bold text-gray-800">{t('solver_title')}</h1>
          <p className="text-sm text-gray-500">{t('solver_lot')} : {lot.nom} ({lot.effectif_N} {t('tetes')})</p>
        </div>
      </header>

      <div className="p-4 space-y-4">
        
        {/* CARTES DE PARAMÉTRAGE */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h3 className="font-bold text-sm text-gray-500">{t('solver_param_title')}</h3>
          
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">{t('solver_phase_label')}</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" checked={phase === 'entretien_gestation'} onChange={() => setPhase('entretien_gestation')} className="w-4 h-4 text-[#2C5E43]" />
                <span className="text-sm font-medium">{t('solver_phase_maintenance')}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" checked={phase === 'lactation'} onChange={() => setPhase('lactation')} className="w-4 h-4 text-[#2C5E43]" />
                <span className="text-sm font-medium">{t('solver_phase_lactation')}</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">{t('solver_formula_label')}</label>
            <select value={formuleId || ''} onChange={e => handleFormuleChange(Number(e.target.value))} className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none">
              <option value="" disabled>{language==="ar"?"اختر تركيبة":"Choisir une formule"}</option>
              {formulas.map(f => <option key={f.id} value={f.id}>{f.nom} ({f.ufl_final} UFL)</option>)}
            </select>
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">
              {language === 'ar' ? `كمية الـ ${fourrageNameTranslated} الممنوحة / حيوان / يوم (كغ)` : `Quantité de ${fourrageNameTranslated} accordée / animal / jour (kg)`}
            </label>
            <input type="number" step="0.1" value={quantiteFourrage} onChange={e => setQuantiteFourrage(e.target.value)} className="w-full border-2 border-[#2C5E43] rounded-lg p-3 text-center text-xl font-bold outline-none" />
          </div>
        </div>

        {/* PARAMÈTRES DE DISTRIBUTION HIERARCHIQUE */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h3 className="font-bold text-sm text-gray-500">{t('solver_distribution_title')}</h3>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-gray-500 font-bold mb-1">{t('solver_dist_start')}</label>
              <input type="time" value={heureDebut} onChange={e => setHeureDebut(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43] text-center" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-500 font-bold mb-1">{t('solver_dist_delay')}</label>
              <input type="number" value={delaiMin} onChange={e => setDelaiMin(parseInt(e.target.value) || 0)} className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43] text-center" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-500 font-bold mb-1">{t('solver_dist_interval')}</label>
              <input type="number" value={intervalleH} onChange={e => setIntervalleH(parseInt(e.target.value) || 0)} className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43] text-center" />
            </div>
          </div>

          {/* Inversion de l'ordre des aliments */}
          <div className="pt-2 border-t border-gray-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-700">
                {language === 'ar' ? 'ترتيب التوزيع:' : 'Ordre des aliments :'}
              </span>
              <button
                type="button"
                onClick={() =>
                  setOrdreAliments(prev =>
                    prev === 'fourrage_puis_concentre'
                      ? 'concentre_puis_fourrage'
                      : 'fourrage_puis_concentre'
                  )
                }
                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors"
              >
                {ordreAliments === 'fourrage_puis_concentre'
                  ? 'Fourrage → Concentré ⇄'
                  : 'Concentré → Fourrage ⇄'}
              </button>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-gray-700">
              <input
                type="checkbox"
                checked={dependanceActive}
                onChange={e => setDependanceActive(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-[#2C5E43] rounded"
              />
              <span>
                <strong>{uiText("Tâche dépendante :")}</strong> {uiText("déclencher le 2ᵉ aliment")} {delaiMin} {uiText("min après confirmation effective du 1ᵉʳ (utile en cas de tournée en retard).")}
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer text-xs text-gray-700">
              <input
                type="checkbox"
                checked={notificationSonore}
                onChange={e => setNotificationSonore(e.target.checked)}
                className="w-4 h-4 text-[#2C5E43] rounded"
              />
              <span>{uiText("Notification sonore activée pour chaque distribution")}</span>
            </label>
          </div>
        </div>

        {/* RÉSULTAT DU CALCUL */}
        {calculs && (
          <div className="bg-[#2C5E43] text-white p-4 rounded-xl shadow-lg space-y-4">
            <h3 className="font-bold text-green-200 border-b border-white/20 pb-2">{t('solver_analysis_title')}</h3>
            
            <div className="grid grid-cols-2 gap-3 text-center bg-white/10 p-3 rounded-lg">
              <div>
                <p className="text-[10px] text-green-200">{t('solver_need_ufl')}</p>
                <p className="text-2xl font-black">{calculs.besoinUFLIndividuel}</p>
              </div>
              <div>
                <p className="text-[10px] text-green-200">{t('solver_covered_ufl')}</p>
                <p className="text-2xl font-black">{calculs.apportUFLFourrage}</p>
              </div>
            </div>

            <div className="bg-white/10 p-3 rounded-lg">
              <p className="text-[10px] text-green-200 text-center mb-1">{t('solver_rem_ufl')}</p>
              <p className="text-center font-black text-xl">
                {calculs.residuUFL} UFL 
                <span className="text-sm font-normal ml-2 mr-2">
                  {language === 'ar' ? `و ${calculs.residuPDI}غ PDI` : `et ${calculs.residuPDI} g PDI`}
                </span>
              </p>
            </div>

            <div className="border-t border-white/20 pt-4 text-center">
              <p className="text-xs text-green-200 mb-1">{t('solver_consign_title')}</p>
              <p className="text-4xl font-black">{calculs.grammesConcentre} <span className="text-lg font-normal">{t('solver_grams')}</span></p>
              <p className="text-sm text-green-200 mt-1">
                {language === 'ar' ? `من ${formuleChoisie?.nom || 'المركز'}` : `de ${formuleChoisie?.nom || 'Concentré'}`}
              </p>
              {calculs.grammesConcentre === 100 && <p className="text-[10px] text-yellow-300 mt-1 font-bold">{t('solver_safety_msg')}</p>}
            </div>

            <div className="border-t border-white/20 pt-4 grid grid-cols-2 gap-4 text-center">
              <div>
                <p className="text-[10px] text-green-200">{t('solver_lot_need')}</p>
                <p className="text-xl font-black">{calculs.kgConcentreLot} {uiText("kg")}</p>
              </div>
              <div>
                <p className="text-[10px] text-green-200">{t('solver_lot_cost')}</p>
                <p className="text-xl font-black">{formuleChoisie?.prix_incomplet?'—':calculs.coutTotalLot} <span className="text-sm font-normal">{uiText("DZD")}</span></p>
              </div>
            </div>

            <div className="border-t border-white/20 pt-4">
              <button
                onClick={handleSaveFeedingPlan}
                className="w-full bg-white text-[#2C5E43] font-black py-3 rounded-xl hover:bg-green-50 active:scale-[0.98] transition-transform text-sm"
              >
                {t('solver_activate_plan')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
