// src/DailyTasksView.tsx
import { useState, useEffect, useMemo } from 'react';
import { db, type FeedingPlan } from './db';
import { useLanguage } from './context/LanguageContext';

interface TacheChronologique {
  timeObj: Date;
  heureStr: string;
  lot_nom: string;
  type: 'fourrage' | 'concentre';
  label: string;
  detail: string;
}

export const DailyTasksView = () => {
  const [plans, setPlans] = useState<FeedingPlan[]>([]);
  const { t, language } = useLanguage();

  useEffect(() => {
    const load = async () => {
      const allPlans = await db.feeding_plans.toArray();
      setPlans(allPlans);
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

      // Traduction des détails de session
      const detailFourrage = language === 'ar' 
        ? `${plan.qte_foin_session_kg.toFixed(1)} كغ ${plan.nom_fourrage}` 
        : `${plan.qte_foin_session_kg.toFixed(1)} kg ${plan.nom_fourrage}`;
      
      const detailConcentre = language === 'ar' 
        ? `${plan.qte_concentre_session_g.toFixed(0)}غ ${plan.nom_formule}` 
        : `${plan.qte_concentre_session_g.toFixed(0)}g ${plan.nom_formule}`;

      // Générer les 4 tâches de ce lot et les pousser dans le tableau global
      const tachesLot: TacheChronologique[] = [
        { timeObj: base, heureStr: fmt(base), lot_nom: plan.lot_nom, type: 'fourrage', label: t('task_feed'), detail: detailFourrage },
        { timeObj: addTime(plan.delai_min), heureStr: fmt(addTime(plan.delai_min)), lot_nom: plan.lot_nom, type: 'concentre', label: t('task_concentrate'), detail: detailConcentre },
        { timeObj: addTime(plan.intervalle_h * 60), heureStr: fmt(addTime(plan.intervalle_h * 60)), lot_nom: plan.lot_nom, type: 'fourrage', label: t('task_feed'), detail: detailFourrage },
        { timeObj: addTime((plan.intervalle_h * 60) + plan.delai_min), heureStr: fmt(addTime((plan.intervalle_h * 60) + plan.delai_min)), lot_nom: plan.lot_nom, type: 'concentre', label: t('task_concentrate'), detail: detailConcentre }
      ];

      toutesLesTaches.push(...tachesLot);
    });

    // LE TRI CHRONOLOGIQUE STRICT (Tri par date réelle)
    toutesLesTaches.sort((a, b) => a.timeObj.getTime() - b.timeObj.getTime());
    return toutesLesTaches;
  }, [plans, language, t]);

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-white border-b border-gray-200 p-4 sticky top-0 z-10">
        <h1 className="text-xl font-bold text-gray-800">{t('tasks_view_title')}</h1>
        <p className="text-sm text-gray-500">{t('tasks_view_subtitle')}</p>
      </header>

      <div className="p-4 space-y-4">
        {plans.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-20 text-gray-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
            <p className="font-bold">{t('no_tasks')}</p>
            <p className="text-sm">{t('no_tasks_desc')}</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden border border-gray-200">
            <div className="bg-[#2C5E43] text-white p-3 flex justify-between items-center">
              <h3 className="font-bold">{t('daily_schedule_title')}</h3>
              <span className="text-xs bg-white/20 px-2 py-1 rounded-full">
                {timeline.length} {t('taches_label')} • {plans.length} {t('lots_label')}
              </span>
            </div>
            
            <div className="divide-y divide-gray-100">
              {timeline.map((task, idx) => (
                <div key={idx} className={`p-4 flex items-center gap-4 ${task.type === 'concentre' ? 'bg-orange-50' : 'bg-white'}`}>
                  <div className="w-16 text-center flex-shrink-0">
                    <span className="text-xl font-black text-slate-800">{task.heureStr}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs font-extrabold px-2 py-0.5 rounded ${task.type === 'concentre' ? 'bg-orange-200 text-orange-800' : 'bg-green-100 text-green-800'}`}>{task.label}</span>
                      <span className="text-xs text-gray-400 truncate">• {task.lot_nom}</span>
                    </div>
                    <p className="text-sm font-bold text-slate-800 truncate">{task.detail}</p>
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
