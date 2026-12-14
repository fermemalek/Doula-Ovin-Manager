// src/DailyTasksView.tsx
import { useState, useEffect, useMemo } from 'react';
import { db, type FeedingPlan, type Lot } from './db';
import { useLanguage } from './context/LanguageContext';

interface TacheChronologique {
  timeObj: Date;
  heureStr: string;
  lot_nom: string;
  effectif: number;
  type: 'fourrage' | 'concentre';
  label: string;
  detailTotal: string;
  detailParAnimal: string;
}

interface EnrichedPlan extends FeedingPlan {
  liveEffectif: number;
  liveLotNom: string;
}

export const DailyTasksView = () => {
  const [plans, setPlans] = useState<EnrichedPlan[]>([]);
  const { t, language } = useLanguage();

  useEffect(() => {
    const load = async () => {
      const [allPlans, allLots] = await Promise.all([
        db.feeding_plans.toArray(),
        db.lots.toArray()
      ]);

      const lotMap = new Map<number, Lot>();
      for (const l of allLots) {
        if (l.id !== undefined) lotMap.set(l.id, l);
      }

      // Nettoyer automatiquement les plannings orphelins (lots déjà supprimés)
      const validPlans: EnrichedPlan[] = [];
      for (const p of allPlans) {
        const lot = lotMap.get(p.lot_id);
        if (!lot) {
          if (p.id !== undefined) {
            await db.feeding_plans.delete(p.id);
          }
          continue;
        }
        validPlans.push({
          ...p,
          liveEffectif: lot.effectif_N || p.effectif_N || 1,
          liveLotNom: lot.nom || p.lot_nom
        });
      }

      setPlans(validPlans);
    };
    load();
  }, []);

  // LE VRAI MOTEUR DE MÉLANGE CHRONOLOGIQUE
  const timeline = useMemo(() => {
    const toutesLesTaches: TacheChronologique[] = [];

    plans.forEach(plan => {
      const [h, m] = plan.heure_debut.split(':').map(Number);
      const base = new Date(); base.setHours(h, m, 0, 0);
      const addTime = (mins: number) => new Date(base.getTime() + mins * 60000);
      const fmt = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

      const n = Math.max(1, plan.liveEffectif);
      const totalFoinKg = plan.qte_foin_session_kg * n;
      const totalConcentreG = plan.qte_concentre_session_g * n;

      const formatGramsOrKg = (grams: number, isAr: boolean) => {
        if (grams >= 1000) {
          return isAr ? `${(grams / 1000).toFixed(2)} كغ` : `${(grams / 1000).toFixed(2)} kg`;
        }
        return isAr ? `${grams.toFixed(0)} غ` : `${grams.toFixed(0)} g`;
      };

      // Quantité TOTALE pour le lot + détail PAR ANIMAL
      const detailTotalFourrage = language === 'ar'
        ? `${totalFoinKg.toFixed(1)} كغ ${plan.nom_fourrage}`
        : `${totalFoinKg.toFixed(1)} kg ${plan.nom_fourrage}`;

      const detailParAnimalFourrage = language === 'ar'
        ? `${plan.qte_foin_session_kg.toFixed(2)} كغ / رأس × ${n}`
        : `${plan.qte_foin_session_kg.toFixed(2)} kg / animal × ${n}`;

      const detailTotalConcentre = language === 'ar'
        ? `${formatGramsOrKg(totalConcentreG, true)} ${plan.nom_formule}`
        : `${formatGramsOrKg(totalConcentreG, false)} ${plan.nom_formule}`;

      const detailParAnimalConcentre = language === 'ar'
        ? `${plan.qte_concentre_session_g.toFixed(0)} غ / رأس × ${n}`
        : `${plan.qte_concentre_session_g.toFixed(0)} g / animal × ${n}`;

      const tachesLot: TacheChronologique[] = [
        {
          timeObj: base,
          heureStr: fmt(base),
          lot_nom: plan.liveLotNom,
          effectif: n,
          type: 'fourrage',
          label: t('task_feed'),
          detailTotal: detailTotalFourrage,
          detailParAnimal: detailParAnimalFourrage
        },
        {
          timeObj: addTime(plan.delai_min),
          heureStr: fmt(addTime(plan.delai_min)),
          lot_nom: plan.liveLotNom,
          effectif: n,
          type: 'concentre',
          label: t('task_concentrate'),
          detailTotal: detailTotalConcentre,
          detailParAnimal: detailParAnimalConcentre
        },
        {
          timeObj: addTime(plan.intervalle_h * 60),
          heureStr: fmt(addTime(plan.intervalle_h * 60)),
          lot_nom: plan.liveLotNom,
          effectif: n,
          type: 'fourrage',
          label: t('task_feed'),
          detailTotal: detailTotalFourrage,
          detailParAnimal: detailParAnimalFourrage
        },
        {
          timeObj: addTime((plan.intervalle_h * 60) + plan.delai_min),
          heureStr: fmt(addTime((plan.intervalle_h * 60) + plan.delai_min)),
          lot_nom: plan.liveLotNom,
          effectif: n,
          type: 'concentre',
          label: t('task_concentrate'),
          detailTotal: detailTotalConcentre,
          detailParAnimal: detailParAnimalConcentre
        }
      ];

      toutesLesTaches.push(...tachesLot);
    });

    toutesLesTaches.sort((a, b) => a.timeObj.getTime() - b.timeObj.getTime());
    return toutesLesTaches;
  }, [plans, language, t]);

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-white border-b border-gray-200 p-4 pl-14 sticky top-0 z-10">
        <h1 className="text-xl font-bold text-gray-800">{t('tasks_view_title')}</h1>
        <p className="text-sm text-gray-500">{t('tasks_view_subtitle')}</p>
      </header>

      <div className="p-4 space-y-4">
        {plans.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-20 text-gray-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
            <p className="font-bold">{t('no_tasks')}</p>
            <p className="text-sm text-center px-4">{t('no_tasks_desc')}</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden border border-gray-200">
            <div className="bg-[#2C5E43] text-white p-3 flex justify-between items-center gap-2">
              <h3 className="font-bold text-sm">{t('daily_schedule_title')}</h3>
              <span className="text-xs bg-white/20 px-2 py-1 rounded-full flex-shrink-0">
                {timeline.length} {t('taches_label')} • {plans.length} {t('lots_label')}
              </span>
            </div>

            <div className="divide-y divide-gray-100">
              {timeline.map((task, idx) => (
                <div key={idx} className={`p-4 flex items-center gap-3 ${task.type === 'concentre' ? 'bg-orange-50' : 'bg-white'}`}>
                  <div className="w-16 text-center flex-shrink-0">
                    <span className="text-xl font-black text-slate-800">{task.heureStr}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className={`text-xs font-extrabold px-2 py-0.5 rounded ${task.type === 'concentre' ? 'bg-orange-200 text-orange-800' : 'bg-green-100 text-green-800'}`}>
                        {task.label}
                      </span>
                      <span className="text-xs font-semibold text-gray-500 truncate">
                        • {task.lot_nom} ({task.effectif} {t('tetes')})
                      </span>
                    </div>
                    <p className="text-sm font-extrabold text-slate-900">
                      {language === 'ar' ? 'إجمالي المجموعة: ' : 'Total lot : '}{task.detailTotal}
                    </p>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      ({task.detailParAnimal})
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
