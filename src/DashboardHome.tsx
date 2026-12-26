import { uiText } from './utils/uiText';
import { groupLots } from './quarantine';
// src/DashboardHome.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { Cloud, CloudOff } from 'lucide-react';
import { db } from './db';
import { useLanguage } from './context/LanguageContext';
import { getCloudSyncState, type CloudSyncSnapshot } from './cloud/cloudSync';
import { CloudSyncModal } from './cloud/CloudSyncModal';
import { computeHerdSummary, type HerdSummary } from './utils/herdCounts';
import { formatHeadCount, formatLotCount } from './utils/pluralize';
import { APP_VERSION } from './utils/appVersion';

interface DashboardHomeProps {
  onOpenForm: (type: 'achat' | 'naissance' | 'stock' | 'lot' | 'lots' | 'growth' | 'reminders' | 'nutrition-lib' | 'formula-factory' | 'daily-tasks' | 'vet' | 'stats' | 'observations' | 'feed-stock') => void;
}

const ActionCard = ({ icon, label, count, countColor, onClick }: { 
  icon: React.ReactNode; label: string; count: string; countColor: string; onClick: () => void;
}) => (
  <button onClick={onClick} className="bg-white border border-slate-100 rounded-2xl p-3 flex flex-col items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform duration-150">
    <div className="w-10 h-10 flex items-center justify-center text-slate-700">{icon}</div>
    <span className="text-[11px] font-bold text-slate-700 leading-tight text-center">{label}</span>
    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${countColor}`}>{count}</span>
  </button>
);

export const DashboardHome: React.FC<DashboardHomeProps> = ({ onOpenForm }) => {
  const [reminderCount, setReminderCount] = useState<number>(0);
  const [herdSummary, setHerdSummary] = useState<HerdSummary>({
    totalVivantsPresents: 0,
    enReserve: 0,
    enReproduction: 0,
    enEngraissement: 0,
    enRevente: 0,
    enSelection: 0,
    agneaux: 0,
    vendus: 0,
    decedes: 0,
    mortNes: 0,
    lotsActifs: 0,
    tetesDansLots: 0
  });
  const [alertCount, setAlertCount] = useState<number>(0);
  const [livingLambsCount, setLivingLambsCount] = useState<number>(0);
  const [formulaCount, setFormulaCount] = useState<number>(5);
  const [feedingPlanCount, setFeedingPlanCount] = useState<number>(0);
  const [vetAlertCount, setVetAlertCount] = useState<number>(0);
  const [avgDailyCost, setAvgDailyCost] = useState<number | null>(null);
  const [pendingObsCount, setPendingObsCount] = useState<number>(0);
  const [cloudState, setCloudState] = useState<CloudSyncSnapshot>(getCloudSyncState());
  const [showCloudModal, setShowCloudModal] = useState(false);

  const fetchCounts = useCallback(async () => {
      try {
        // 1. Calculer les effectifs cohérents (sans double comptage) et le résumé des lots
        const [allAnimalsRaw, allLotsRaw] = await Promise.all([
          db.animals.toArray(),
          db.lots.toArray()
        ]);
        const summary = computeHerdSummary(allAnimalsRaw, allLotsRaw);
        setHerdSummary(summary);

        // 2. Calculer le nombre de rappels et d'alertes actifs
        const today = new Date();
        today.setHours(0,0,0,0);
        
        const allAnimals = allAnimalsRaw.filter(
          a => a.origine === 'naissance' && a.statut !== 'decede' && a.statut !== 'restitue' && a.statut !== 'vendu' && !a.est_mort_ne
        );
        const allPesees = await db.pesees.toArray();
        const allOverrides = await db.reminder_overrides.toArray();
        const overrideMap = new Map(allOverrides.map(ov => [ov.id, ov]));
        let activeReminders = 0;
        let activeAlerts = 0;

        for (const animal of allAnimals) {
          const pesees = allPesees.filter(p => p.animal_id === animal.id);
          const hasP0 = pesees.some(p => p.type_pesee === 'P0');
          const hasP30 = pesees.some(p => p.type_pesee === 'P30');
          const hasP90 = pesees.some(p => p.type_pesee === 'P90');

          const birthDate = new Date(animal.date_naissance || animal.date_arrivee);
          const daysSinceBirth = Math.floor((today.getTime() - birthDate.getTime()) / (1000 * 60 * 60 * 24));

          // Règle des 35 heures (Alerte Néonatale)
          if (hasP0 && !overrideMap.get(`${animal.id}-35h`)?.deleted) {
            const p0Date = new Date(pesees.find(p => p.type_pesee === 'P0')!.date_pesee);
            const ov35 = overrideMap.get(`${animal.id}-35h`);
            const deadline35h = ov35?.custom_due_date
              ? new Date(ov35.custom_due_date)
              : new Date(p0Date.getTime() + 35 * 60 * 60 * 1000);
            if (deadline35h > today) {
              activeReminders++;
            }
          }

          // Règle P30
          if (hasP0 && !hasP30 && !overrideMap.get(`${animal.id}-P30`)?.deleted) {
            activeReminders++;
            if (daysSinceBirth >= 30) {
              activeAlerts++;
            }
          }

          // Règle P90
          if (!hasP90 && !overrideMap.get(`${animal.id}-P90`)?.deleted) {
            activeReminders++;
            if (daysSinceBirth >= 90) {
              activeAlerts++;
            }
          }
        }

        // Ajouter les rappels vétérinaires ouverts et les brebis gestantes (animaux vivants uniquement)
        const [allHealthRecords, everyAnimalForCount] = await Promise.all([
          db.health_records.toArray(),
          db.animals.toArray()
        ]);
        const livingAnimals = everyAnimalForCount.filter(a => a.statut !== 'decede' && a.statut !== 'restitue' && a.statut !== 'vendu');
        const livingIds = new Set(livingAnimals.map(a => a.id));
        const openVetReminders = allHealthRecords.filter(
          r => r.date_rappel && !r.rappel_clos && livingIds.has(r.animal_id)
        );
        const pregnantEwes = livingAnimals.filter(
          a => a.sexe === 'femelle' && a.est_gestante && a.date_agnelage_prevue
        );
        activeReminders += openVetReminders.length + pregnantEwes.length;

        setReminderCount(activeReminders);
        setAlertCount(activeAlerts);
        setLivingLambsCount(allAnimals.length);

        // 3. Charger le nombre de formules nutritionnelles
        const allFormulas = await db.formulas.toArray();
        setFormulaCount(allFormulas.length || 5);

        // 4. Charger les plannings actifs valides + tâches périodiques de la ferme + coût réel
        const [allPlans, allLots, allFarmTasks] = await Promise.all([
          db.feeding_plans.toArray(),
          groupLots(),
          db.farm_tasks.toArray()
        ]);
        const lotMap = new Map(allLots.map(l => [l.id, l]));
        const validPlans = allPlans.filter(p => lotMap.has(p.lot_id));
        const activeFarmTasks = allFarmTasks.filter(ft => ft.actif);
        setFeedingPlanCount(validPlans.length + activeFarmTasks.length);

        let totalDailyCost = 0;
        let totalFedAnimals = 0;
        for (const p of validPlans) {
          if (p.cout_journalier_lot !== undefined && p.cout_journalier_lot > 0) {
            const n = lotMap.get(p.lot_id)?.effectif_N ?? 0;
            totalDailyCost += p.cout_journalier_lot * n / (p.effectif_N || n || 1);
            totalFedAnimals += n;
          }
        }
        setAvgDailyCost(totalFedAnimals > 0 ? totalDailyCost / totalFedAnimals : null);

        // 5. Charger le nombre de moutons vivants malades / en traitement / en quarantaine
        const needingCare = livingAnimals.filter(
          a => a.etat_sante === 'malade' || a.etat_sante === 'en_traitement' || a.etat_sante === 'quarantaine'
        ).length;
        setVetAlertCount(needingCare);

        // 6. Charger le nombre d'observations en attente pour le vétérinaire
        const allObs = await db.vet_observations.toArray();
        setPendingObsCount(allObs.filter(o => !o.transmis_vet).length);
      } catch (error) {
        console.error("Erreur lors de la récupération des statistiques :", error);
      }
  }, []);

  useEffect(() => {
    fetchCounts();
    const onCloudState = () => setCloudState(getCloudSyncState());
    const onCloudData = () => {
      void fetchCounts();
    };
    window.addEventListener('doula-cloud-state', onCloudState);
    window.addEventListener('doula-cloud-sync', onCloudData);
    return () => {
      window.removeEventListener('doula-cloud-state', onCloudState);
      window.removeEventListener('doula-cloud-sync', onCloudData);
    };
  }, [fetchCounts]);

  const { t, language, setLanguage } = useLanguage();

  return (
    <div className="bg-gray-50 min-h-screen pb-24">
      
      {/* Header Fixe */}
      <div className="bg-[#2C5E43] text-white p-4 pt-6 sticky top-0 z-20 shadow-md">
        <div className="flex justify-between items-center mb-4 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-lg font-extrabold tracking-wide truncate">{t('app_title')}</h1>
            <span className="text-[11px] font-extrabold bg-white/20 text-green-50 px-2 py-0.5 rounded-full flex-shrink-0">
              v{APP_VERSION}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {/* Bouton Synchronisation Cloud Téléphone <-> PC */}
            <button
              type="button"
              onClick={() => setShowCloudModal(true)}
              className={`text-xs font-extrabold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1 ${
                cloudState.status === 'synced'
                  ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                  : cloudState.status === 'offline'
                  ? 'bg-amber-400/30 text-amber-100 border border-amber-300/40'
                  : cloudState.status === 'error'
                  ? 'bg-red-500/80 text-white'
                  : 'bg-white/20 hover:bg-white/30 text-white'
              }`}
              title="Synchronisation Cloud Téléphone ↔ PC"
            >
              {cloudState.status === 'offline' ? (
                <CloudOff className="w-4 h-4" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
              <span>
                {cloudState.status === 'synced'
                  ? (language === 'ar' ? 'تمت المزامنة' : 'Sync')
                  : cloudState.status === 'syncing'
                  ? '...'
                  : cloudState.status === 'offline'
                  ? (language === 'ar' ? 'دون اتصال' : 'Hors ligne')
                  : language === 'ar' ? 'السحابة' : 'Cloud'}
              </span>
            </button>
            {/* Bouton bascule de langue */}
            <button
              onClick={() => setLanguage(language === 'ar' ? 'fr' : 'ar')}
              className="bg-white/20 hover:bg-white/30 text-xs font-black px-2.5 py-1.5 rounded-lg transition-colors uppercase tracking-wider"
            >
              {language === 'ar' ? 'FR' : 'عربي'}
            </button>
            <button id="fm-c13-purchase" onClick={() => onOpenForm('achat')} className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition-colors">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            </button>
          </div>
        </div>
        <p className="text-green-100 text-sm font-medium">{t('welcome_user')}</p>
      </div>

      <div className="p-4 space-y-6 mt-2">
        {/* Grille d'Actions */}
        <div className="space-y-3">
          <h3 className="font-bold text-sm text-slate-500 uppercase tracking-wider px-1">{t('actions_title')}</h3>
          <div className="grid grid-cols-3 gap-3">
            <ActionCard
              icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" /></svg>}
              label={t('card_info')}
              count={formatHeadCount(herdSummary.totalVivantsPresents, language)}
              countColor="bg-blue-100 text-blue-700"
              onClick={() => onOpenForm('stock')}
            />
            
            <ActionCard
              icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941" /></svg>}
              label={language === 'ar' ? 'متابعة النمو' : 'Suivi Croissance'}
              count={
                alertCount > 0
                  ? language === 'ar'
                    ? `${alertCount} للوزن`
                    : `${alertCount} à peser`
                  : language === 'ar'
                  ? `${livingLambsCount} متابعة`
                  : `${livingLambsCount} suivi${livingLambsCount > 1 ? 's' : ''}`
              }
              countColor={
                alertCount > 0
                  ? 'bg-red-100 text-red-700 font-extrabold animate-pulse'
                  : livingLambsCount > 0
                  ? 'bg-emerald-100 text-emerald-700 font-extrabold'
                  : 'bg-slate-100 text-slate-500'
              }
              onClick={() => onOpenForm('growth')}
            />
            
            <ActionCard
              icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" /></svg>}
              label={t('card_vet')}
              count={vetAlertCount > 0 ? `${vetAlertCount} ${t('active')}` : `0 ${t('active')}`}
              countColor={vetAlertCount > 0 ? 'bg-red-100 text-red-700 font-extrabold animate-pulse' : 'bg-emerald-100 text-emerald-700'}
              onClick={() => onOpenForm('vet')}
            />
            
            <ActionCard icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z" /></svg>} label={t('card_nutrition')} count={`${formulaCount} ${t('formules')}`} countColor="bg-green-100 text-green-700 font-extrabold" onClick={() => onOpenForm('formula-factory')} />
            
            <ActionCard icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>} label={t('card_reminders')} count={reminderCount > 0 ? `${reminderCount} ${t('en_attente')}` : t('none')} countColor={reminderCount > 0 ? 'bg-red-100 text-red-700 font-extrabold animate-pulse' : 'bg-green-100 text-green-700'} onClick={() => onOpenForm('reminders')} />
            
            <ActionCard icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>} label={t('card_tasks')} count={feedingPlanCount > 0 ? `${feedingPlanCount} ${t('active')}` : t('none')} countColor={feedingPlanCount > 0 ? 'bg-green-100 text-green-700 font-extrabold' : 'bg-slate-100 text-slate-500'} onClick={() => onOpenForm('daily-tasks')} />

            <ActionCard icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" /></svg>} label={t('card_stats')} count={t('hebdo')} countColor="bg-slate-100 text-slate-600" onClick={() => onOpenForm('stats')} />

            <ActionCard
              icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /></svg>}
              label={t('card_observations')}
              count={pendingObsCount > 0 ? `${pendingObsCount} ${t('en_attente')}` : t('none')}
              countColor={pendingObsCount > 0 ? 'bg-amber-100 text-amber-800 font-extrabold' : 'bg-slate-100 text-slate-500'}
              onClick={() => onOpenForm('observations')}
            />

            <ActionCard
              icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" /></svg>}
              label={t('card_lots')}
              count={`${formatLotCount(herdSummary.lotsActifs, language)} • ${formatHeadCount(herdSummary.tetesDansLots, language)}`}
              countColor={herdSummary.lotsActifs > 0 ? 'bg-emerald-100 text-emerald-800 font-extrabold' : 'bg-slate-100 text-slate-500'}
              onClick={() => onOpenForm('lots')}
            />
          </div>

          {/* Synthèse claire des effectifs (sans double comptage) */}
          <div className="bg-white border border-slate-100 rounded-2xl p-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="font-extrabold text-slate-700">
                {language === 'ar' ? 'القطيع الحي' : 'Cheptel présent'} : {herdSummary.totalVivantsPresents}
              </span>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                  {language === 'ar' ? 'الاحتياطي' : 'Réserve'} : {herdSummary.enReserve}
                </span>
                <span className="bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">
                  {language === 'ar' ? 'التكاثر' : 'Repro'} : {herdSummary.enReproduction}
                </span>
                <span className="bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full">
                  {language === 'ar' ? 'التسمين' : 'Engraiss.'} : {herdSummary.enEngraissement}
                </span>
                {herdSummary.agneaux > 0 && (
                  <span className="bg-sky-100 text-sky-800 px-2 py-0.5 rounded-full">
                    {language === 'ar' ? 'حملان' : 'dont agneaux'} : {herdSummary.agneaux}
                  </span>
                )}
                {herdSummary.vendus > 0 && (
                  <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                    {language === 'ar' ? 'مباع' : 'Vendus'} : {herdSummary.vendus}
                  </span>
                )}
                {herdSummary.decedes > 0 && (
                  <span className="bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full">
                    {language === 'ar' ? 'نافق' : 'Décédés'} : {herdSummary.decedes}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Boutons Principaux */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => onOpenForm('achat')} className="bg-white border-2 border-[#2C5E43] text-[#2C5E43] rounded-2xl py-3.5 px-4 font-bold text-sm shadow-sm active:scale-[0.98] transition-all flex items-center justify-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              {t('btn_purchase')}
            </button>
            <button onClick={() => onOpenForm('naissance')} className="bg-white border-2 border-[#2C5E43] text-[#2C5E43] rounded-2xl py-3.5 px-4 font-bold text-sm shadow-sm active:scale-[0.98] transition-all flex items-center justify-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              {t('btn_birth')}
            </button>
          </div>
          <button onClick={() => onOpenForm('growth')} className="w-full bg-[#2C5E43] hover:bg-[#245035] active:bg-[#1a3b28] text-white rounded-2xl py-3.5 px-6 font-bold text-base shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
            {t('btn_growth')}
          </button>
          <button onClick={() => onOpenForm('lots')} className="w-full bg-gray-100 hover:bg-gray-200 active:bg-gray-300 text-gray-700 rounded-2xl py-3 px-6 font-semibold text-sm transition-all flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>
            {t('btn_lots_list')}
          </button>
          <button onClick={() => onOpenForm('lot')} className="w-full bg-[#2C5E43] hover:bg-[#245035] active:bg-[#1a3b28] text-white rounded-2xl py-3.5 px-6 font-bold text-base shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 01-2-2M5 11V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
            {t('btn_create_lot')}
          </button>
          <button onClick={() => onOpenForm('formula-factory')} className="w-full bg-[#2C5E43] hover:bg-[#245035] active:bg-[#1a3b28] text-white rounded-2xl py-3.5 px-6 font-bold text-base shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m3.75 9v6m3-3H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" /></svg>
            {t('btn_formula_factory')}
          </button>
          <button onClick={() => onOpenForm('feed-stock')} className="w-full bg-amber-700 hover:bg-amber-800 active:bg-amber-900 text-white rounded-2xl py-3.5 px-6 font-bold text-base shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
            {language === 'ar' ? 'مخزون الأعلاف وإيواء الحيوانات' : 'Stocks Aliments & Pensions'}
          </button>
          <button onClick={() => onOpenForm('daily-tasks')} className="w-full bg-slate-800 hover:bg-slate-900 active:bg-black text-white rounded-2xl py-3.5 px-6 font-bold text-base shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
            {t('btn_daily_tasks')}
          </button>
        </div>

        {/* Carte Optimisation (affichée uniquement lorsqu'un coût réel est calculé) */}
        {avgDailyCost !== null && (
          <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 mb-1">{t('cost_optimization')}</p>
                <p className="text-2xl font-black text-slate-800 tracking-tight">
                  {avgDailyCost.toFixed(2).replace('.', ',')} <span className="text-sm font-bold text-slate-500">{uiText("DZD")}</span>
                </p>
                <p className="text-[10px] text-slate-400 font-medium mt-1">{t('average_cost_day')}</p>
              </div>
              <div className="h-16 w-24 bg-slate-50 rounded-xl p-2 relative">
                <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <path d="M 0 80 Q 30 20, 50 50 T 100 20" fill="none" stroke="#2C5E43" strokeWidth="4" strokeLinecap="round"/>
                  <path d="M 0 90 Q 40 50, 60 70 T 100 40" fill="none" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 2"/>
                </svg>
              </div>
            </div>
          </div>
        )}
      </div>
      {showCloudModal && <CloudSyncModal onClose={() => setShowCloudModal(false)} />}
    </div>
  );
};
