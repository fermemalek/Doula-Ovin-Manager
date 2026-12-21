import { uiText } from './utils/uiText';
import { groupLots } from './quarantine';
// src/DailyTasksView.tsx
import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  SlidersHorizontal,
  Plus,
  History,
  Repeat,
  Bell,
  BellOff,
  ArrowLeftRight
} from 'lucide-react';
import { db, type FeedingPlan, type Lot, type FarmTask, type TaskLog } from './db';
import { useLanguage } from './context/LanguageContext';
import {
  buildFeedingInstancesForDate,
  completeFarmTaskAtomic,
  completeFeedingTaskAtomic,
  formatRepetitionLabel,
  FARM_TASK_TEMPLATES,
  type FeedingTaskInstance,
  type FarmTaskTemplate
} from './tasks/taskScheduler';
import { FarmTaskModal } from './tasks/FarmTaskModal';
import { DailyMealProgramSection } from './stock/DailyMealProgramSection';

type TabMode = 'today' | 'periodic' | 'history';

type UnifiedTodayItem =
  | { kind: 'feeding'; sortMs: number; data: FeedingTaskInstance }
  | { kind: 'farm'; sortMs: number; data: FarmTask; isOverdue: boolean };

export const DailyTasksView = ({ onOpenDailyDistribution }: { onOpenDailyDistribution?: () => void } = {}) => {
  const { t, language } = useLanguage();
  const isAr = language === 'ar';

  const [activeTab, setActiveTab] = useState<TabMode>('today');
  const [isolated, setIsolated] = useState<string[]>([]);
  const [plans, setPlans] = useState<{ plan: FeedingPlan; lot: Lot }[]>([]);
  const [farmTasks, setFarmTasks] = useState<FarmTask[]>([]);
  const [taskLogs, setTaskLogs] = useState<TaskLog[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [taskModalInitial, setTaskModalInitial] = useState<Partial<FarmTask> | null | undefined>(
    undefined
  );
  const [addAutoMenuTrigger, setAddAutoMenuTrigger] = useState(0);
  const [resetAutoMenuTrigger, setResetAutoMenuTrigger] = useState(0);
  const [postponeTarget, setPostponeTarget] = useState<UnifiedTodayItem | null>(null);
  const [postponeCustomDate, setPostponeCustomDate] = useState('');
  const [problemTarget, setProblemTarget] = useState<UnifiedTodayItem | null>(null);
  const [problemNote, setProblemNote] = useState('');
  const [editPlanTarget, setEditPlanTarget] = useState<FeedingPlan | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [allPlans, allLots, allFarmTasks, allLogs] = await Promise.all([
        db.feeding_plans.toArray(),
        groupLots(),
        db.farm_tasks.toArray(),
        db.task_logs.toArray()
      ]);

      const lotMap = new Map<number, Lot>();
      for (const l of allLots) {
        if (l.id !== undefined) lotMap.set(l.id, l);
      }

      const validPairs: { plan: FeedingPlan; lot: Lot }[] = [];
      for (const p of allPlans) {
        const lot = lotMap.get(p.lot_id);
        if (!lot) {
          if (p.id !== undefined) await db.feeding_plans.delete(p.id);
          continue;
        }
        validPairs.push({ plan: p, lot });
      }

      allFarmTasks.sort((a, b) => a.prochaine_echeance.localeCompare(b.prochaine_echeance));
      allLogs.sort((a, b) => b.date_action.localeCompare(a.date_action));

      setIsolated((await db.animals.where('etat_sante').equals('quarantaine').toArray())
        .filter(a => !a.est_mort_ne && !['vendu','decede','restitue'].includes(a.statut))
        .map(a => a.numero_boucle || a.id));
      setPlans(validPairs);
      setFarmTasks(allFarmTasks);
      setTaskLogs(allLogs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const logsByKey = useMemo(() => {
    const map = new Map<string, TaskLog[]>();
    // Trier chronologiquement pour que le dernier élément soit l'action la plus récente
    const asc = [...taskLogs].sort((a, b) => a.date_action.localeCompare(b.date_action));
    for (const log of asc) {
      const list = map.get(log.task_key) || [];
      list.push(log);
      map.set(log.task_key, list);
    }
    return map;
  }, [taskLogs]);

  // Liste chronologique unifiée pour Aujourd'hui & En retard (inclut les tâches d'hier non faites !)
  const todayItems = useMemo<UnifiedTodayItem[]>(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

    const items: UnifiedTodayItem[] = [];

    for (const { plan, lot } of plans) {
      const planCreatedMs = plan.date_creation ? new Date(plan.date_creation).getTime() : 0;

      // 1. Tâches d'hier NON faites (ne disparaissent plus à minuit !)
      const yestInstances = buildFeedingInstancesForDate(plan, lot, yesterday, logsByKey, nowMs, isAr, true);
      for (const inst of yestInstances) {
        if (inst.status === 'done') continue;
        if (planCreatedMs > 0 && inst.baseScheduledAt.getTime() < planCreatedMs) continue;
        items.push({ kind: 'feeding', sortMs: inst.scheduledAt.getTime(), data: inst });
      }

      // 2. Tâches d'aujourd'hui
      const todayInstances = buildFeedingInstancesForDate(plan, lot, now, logsByKey, nowMs, isAr, false);
      for (const inst of todayInstances) {
        items.push({ kind: 'feeding', sortMs: inst.scheduledAt.getTime(), data: inst });
      }
    }

    for (const task of farmTasks) {
      if (!task.actif) continue;
      const dueMs = new Date(task.prochaine_echeance).getTime();
      if (isNaN(dueMs)) continue;
      if (dueMs <= endOfToday) {
        items.push({ kind: 'farm', sortMs: dueMs, data: task, isOverdue: dueMs < nowMs });
      }
    }

    items.sort((a, b) => a.sortMs - b.sortMs);
    return items;
  }, [plans, farmTasks, logsByKey, isAr]);

  const overdueCount = useMemo(
    () =>
      todayItems.filter(it =>
        it.kind === 'feeding' ? it.data.status === 'overdue' : it.isOverdue
      ).length,
    [todayItems]
  );

  const pendingCount = useMemo(
    () =>
      todayItems.filter(it =>
        it.kind === 'feeding' ? it.data.status !== 'done' : true
      ).length,
    [todayItems]
  );

  // 🟢 ACTION : FAIT (transaction atomique Dexie + contrôle d'ordre + anti-doublon multi-onglets)
  const handleMarkDone = async (item: UnifiedTodayItem) => {
    if (item.kind === 'feeding') {
      const inst = item.data;
      if (inst.blockedByStep1) {
        alert(isAr ? 'أكّد توزيع العلف الأول قبل الثاني.' : "Confirmez d'abord le 1ᵉʳ aliment avant de valider le 2ᵉ.");
        return;
      }
      const saved = await completeFeedingTaskAtomic(
        inst.taskKey,
        inst.planId,
        `${inst.feedType === 'fourrage' ? 'Fourrage' : 'Concentré'} (${inst.lotNom}) : ${inst.detailTotal}`,
        inst.scheduledAt.toISOString(),
        inst.blockedByStep1,
        inst.detailTotal,
        inst.detailParAnimal,
        isAr,
        inst.recipientIds
      );
      if (!saved) alert(isAr ? 'لم يتم تسجيل الوجبة. راجع الحيوانات والتوقيت بعد التحديث.' :
        'Repas non enregistré. Vérifiez les animaux et l’horaire après actualisation du planning.');
    } else {
      const task = item.data;
      if (!task.id) return;
      await completeFarmTaskAtomic(task.id, task.prochaine_echeance);
    }
    await loadAll();
  };

  // 🟠 ACTION : REPORTER
  const applyPostpone = async (newDate: Date) => {
    if (!postponeTarget || isNaN(newDate.getTime())) return;
    const nowIso = new Date().toISOString();
    const newIso = newDate.toISOString();

    if (postponeTarget.kind === 'feeding') {
      const inst = postponeTarget.data;
      await db.task_logs.add({
        task_key: inst.taskKey,
        source: 'feeding',
        source_id: inst.planId,
        titre: `${inst.feedType === 'fourrage' ? 'Fourrage' : 'Concentré'} (${inst.lotNom})`,
        date_prevue: inst.scheduledAt.toISOString(),
        date_action: nowIso,
        statut: 'reporte',
        nouvelle_date: newIso
      });
    } else if (postponeTarget.data.id) {
      const task = postponeTarget.data;
      await db.farm_tasks.update(task.id!, { prochaine_echeance: newIso });
      await db.task_logs.add({
        task_key: `farm-${task.id}-${task.prochaine_echeance}`,
        source: 'farm_task',
        source_id: task.id!,
        titre: task.titre,
        date_prevue: task.prochaine_echeance,
        date_action: nowIso,
        statut: 'reporte',
        nouvelle_date: newIso,
        responsable: task.responsable
      });
    }
    setPostponeTarget(null);
    await loadAll();
  };

  // 🔴 ACTION : SIGNALER UN PROBLÈME
  const submitProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!problemTarget || !problemNote.trim()) return;
    const nowIso = new Date().toISOString();

    if (problemTarget.kind === 'feeding') {
      const inst = problemTarget.data;
      await db.task_logs.add({
        task_key: inst.taskKey,
        source: 'feeding',
        source_id: inst.planId,
        titre: `${inst.feedType === 'fourrage' ? 'Fourrage' : 'Concentré'} (${inst.lotNom})`,
        date_prevue: inst.scheduledAt.toISOString(),
        date_action: nowIso,
        statut: 'probleme',
        note_probleme: problemNote.trim()
      });
    } else if (problemTarget.data.id) {
      const task = problemTarget.data;
      await db.task_logs.add({
        task_key: `farm-${task.id}-${task.prochaine_echeance}`,
        source: 'farm_task',
        source_id: task.id!,
        titre: task.titre,
        date_prevue: task.prochaine_echeance,
        date_action: nowIso,
        statut: 'probleme',
        note_probleme: problemNote.trim(),
        responsable: task.responsable
      });
    }
    setProblemNote('');
    setProblemTarget(null);
    await loadAll();
  };

  // ⚪ ACTION : CRÉER / MODIFIER TÂCHE FERME
  const handleSaveFarmTask = async (
    payload: Omit<FarmTask, 'id' | 'date_creation'>,
    existingId?: number
  ) => {
    if (existingId) {
      await db.farm_tasks.update(existingId, payload);
    } else {
      await db.farm_tasks.add({
        ...payload,
        date_creation: new Date().toISOString()
      });
    }
    setTaskModalInitial(undefined);
    await loadAll();
  };

  const handleDeleteFarmTask = async (id: number) => {
    if (!window.confirm(uiText('Supprimer définitivement cette tâche périodique ?'))) return;
    await db.farm_tasks.delete(id);
    setTaskModalInitial(undefined);
    await loadAll();
  };

  const openTemplateModal = (tpl: FarmTaskTemplate) => {
    const now = new Date();
    const [h, m] = tpl.heureDefaut.split(':').map(Number);
    const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 9, m || 0, 0, 0);
    if (due.getTime() < now.getTime()) {
      due.setDate(due.getDate() + 1);
    }
    setTaskModalInitial({
      titre: tpl.titre,
      categorie: tpl.categorie,
      prochaine_echeance: due.toISOString(),
      repetition_type: tpl.repetition_type,
      repetition_valeur: tpl.repetition_valeur,
      rappel_anticipe_heures: tpl.rappel_anticipe_heures,
      notification_sonore: true,
      responsable: tpl.responsable
    });
  };

  // ⚪ ACTION : MODIFIER UN PLANNING ALIMENTAIRE EN DIRECT
  const handleSaveFeedingPlanEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPlanTarget || !editPlanTarget.id) return;
    await db.feeding_plans.update(editPlanTarget.id, {
      heure_debut: editPlanTarget.heure_debut,
      delai_min: editPlanTarget.delai_min,
      intervalle_h: editPlanTarget.intervalle_h,
      qte_foin_session_kg: editPlanTarget.qte_foin_session_kg,
      qte_concentre_session_g: editPlanTarget.qte_concentre_session_g,
      ordre_aliments: editPlanTarget.ordre_aliments,
      dependance_active: editPlanTarget.dependance_active,
      notification_sonore: editPlanTarget.notification_sonore
    });
    setEditPlanTarget(null);
    await loadAll();
  };

  const fmtTime = (d: Date) =>
    d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="bg-gray-50 min-h-screen pb-24">
      <header className="bg-[#2C5E43] text-white p-4 pl-14 sticky top-0 z-20 shadow-md">
        <div>
          <h1 className="text-lg font-extrabold">{t('tasks_view_title')}</h1>
          <p className="text-xs text-green-100">
            {isAr ? "التغذية والأعمال الدورية والمتابعة الميدانية" : "Alimentation, travaux périodiques & suivi terrain"}
          </p>
        </div>

        {/* Barre des 4 actions rapides */}
        <div className="grid grid-cols-4 gap-1.5 mt-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab('today');
              setResetAutoMenuTrigger(n => n + 1);
            }}
            className="bg-white/15 hover:bg-white/25 text-white font-bold text-[11px] py-2 px-1.5 rounded-xl active:scale-95 transition-all text-center truncate"
          >
            {isAr ? "إعادة ضبط" : "Réinitialiser"}
          </button>
          <button
            type="button"
            onClick={() => onOpenDailyDistribution?.()}
            className="bg-white/15 hover:bg-white/25 text-white font-bold text-[11px] py-2 px-1.5 rounded-xl active:scale-95 transition-all text-center truncate"
          >
            {isAr ? "وجبة يدوية" : "Menu manuel"}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('today');
              setAddAutoMenuTrigger(n => n + 1);
            }}
            className="bg-amber-300 hover:bg-amber-200 text-slate-900 font-extrabold text-[11px] py-2 px-1.5 rounded-xl shadow-sm active:scale-95 transition-all flex items-center justify-center gap-0.5 truncate"
          >
            <Plus className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">{isAr ? "تلقائي" : "Menu auto"}</span>
          </button>
          <button
            type="button"
            onClick={() => setTaskModalInitial({})}
            className="bg-white text-[#2C5E43] font-extrabold text-[11px] py-2 px-1.5 rounded-xl shadow-sm active:scale-95 transition-all flex items-center justify-center gap-0.5 truncate"
          >
            <Plus className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">{isAr ? "مهمة" : "Tâche"}</span>
          </button>
        </div>

        {/* Onglets */}
        <div className="grid grid-cols-3 gap-1.5 mt-3 bg-black/15 p-1 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={`py-2 rounded-lg transition-colors flex items-center justify-center gap-1 ${
              activeTab === 'today' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-green-100'
            }`}
          >
            <span>{isAr ? "اليوم" : "Aujourd'hui"}</span>
            {pendingCount > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  overdueCount > 0
                    ? 'bg-red-500 text-white'
                    : activeTab === 'today'
                    ? 'bg-emerald-100 text-[#2C5E43]'
                    : 'bg-white/20 text-white'
                }`}
              >
                {pendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('periodic')}
            className={`py-2 rounded-lg transition-colors flex items-center justify-center gap-1 ${
              activeTab === 'periodic' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-green-100'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            <span>{isAr ? "دورية" : "Périodiques"}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`py-2 rounded-lg transition-colors flex items-center justify-center gap-1 ${
              activeTab === 'history' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-green-100'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{isAr ? "السجل" : "Historique"}</span>
          </button>
        </div>
      </header>
      {isolated.length > 0 && <aside className="m-3 rounded-xl bg-amber-100 p-4 text-amber-950">
        <strong>{isAr ? 'الحجر الصحي · إطعام منفصل' : 'Quarantaine · Nourrir séparément'} ({isolated.length})</strong>
        <p>{isolated.join(' · ')}</p>
        <p>{isAr ? 'سجّل كل حيوان على حدة في المخزون دون اختيار مجموعة.' : 'Hors ration collective. Enregistrer chaque distribution dans Stocks, sans lot, un animal à la fois.'}</p>
      </aside>}

      <div className="p-4 space-y-4 max-w-2xl mx-auto">
        {loading ? (
          <p className="text-center text-sm text-slate-400 py-16">{isAr ? "جارٍ التحميل…" : "Chargement..."}</p>
        ) : activeTab === 'today' ? (
          <>
            <DailyMealProgramSection
              openAddTrigger={addAutoMenuTrigger}
              resetTrigger={resetAutoMenuTrigger}
            />
            {overdueCount > 0 && (
              <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl p-3.5 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
                <span>
                  {isAr ? 'مهام متأخرة تتطلب المتابعة · ' + overdueCount : overdueCount + (overdueCount > 1 ? ' tâches' : ' tâche') + ' en retard à traiter !'}
                </span>
              </div>
            )}

            {todayItems.length === 0 ? (
              <div className="bg-white border border-slate-100 rounded-2xl p-8 text-center text-slate-400 space-y-2">
                <CheckCircle2 className="w-12 h-12 mx-auto opacity-30" />
                <p className="font-bold text-slate-600">{t('no_tasks')}</p>
                <p className="text-xs">
                  {isAr ? "احسب الحصة في المجموعات أو أنشئ مهمة أعلاه." : "Calculez une ration dans vos Lots ou créez une tâche personnalisée ci-dessus."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {todayItems.map(item => {
                  if (item.kind === 'feeding') {
                    const inst = item.data;
                    const isDone = inst.status === 'done';
                    const isOverdue = inst.status === 'overdue';
                    const isProblem = inst.status === 'problem';

                    return (
                      <div
                        key={inst.taskKey}
                        className={`rounded-2xl border p-4 shadow-sm space-y-3 transition-all ${
                          isDone
                            ? 'bg-emerald-50/70 border-emerald-200 opacity-80'
                            : isProblem
                            ? 'bg-red-50 border-red-300'
                            : isOverdue
                            ? 'bg-red-50/60 border-red-300'
                            : inst.feedType === 'concentre'
                            ? 'bg-orange-50/70 border-orange-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="text-center flex-shrink-0 w-16">
                            <p
                              className={`text-xl font-black ${
                                isDone
                                  ? 'text-emerald-700 line-through'
                                  : isOverdue
                                  ? 'text-red-700'
                                  : 'text-slate-800'
                              }`}
                            >
                              {fmtTime(inst.scheduledAt)}
                            </p>
                            {isOverdue && (
                              <span className="text-[9px] font-black uppercase bg-red-600 text-white px-1.5 py-0.5 rounded block mt-0.5">
                                {isAr ? (inst.isFromYesterday ? 'أمس' : 'متأخر') : inst.isFromYesterday ? 'Hier' : 'Retard'}
                              </span>
                            )}
                            {isDone && (
                              <span className="text-[9px] font-black uppercase bg-emerald-600 text-white px-1.5 py-0.5 rounded">
                                {isAr ? "تمّ" : "Fait"}
                              </span>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap mb-1">
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded ${
                                  inst.feedType === 'concentre'
                                    ? 'bg-orange-200 text-orange-900'
                                    : 'bg-green-100 text-green-800'
                                }`}
                              >
                                {inst.feedType === 'concentre'
                                  ? t('task_concentrate')
                                  : t('task_feed')}
                              </span>
                              <span className="text-xs font-bold text-slate-600 truncate">
                                {inst.lotNom} ({inst.effectif} {t('tetes')})
                              </span>
                              {inst.notificationSonore ? (
                                <Bell className="w-3.5 h-3.5 text-slate-400" />
                              ) : (
                                <BellOff className="w-3.5 h-3.5 text-slate-300" />
                              )}
                            </div>

                            <p className="text-sm font-extrabold text-slate-900">
                              {isAr ? 'إجمالي المجموعة' : 'Total lot :'} {inst.detailTotal}
                            </p>
                            <p className="text-xs text-slate-500">({inst.detailParAnimal})</p>
                            {inst.recipientIds && <p className="text-xs break-words">{isAr ? 'الحيوانات' : 'Animaux'} · {inst.recipientIds.join(' · ')}</p>}

                            {inst.blockedByStep1 && (
                              <p className="text-[11px] font-semibold text-slate-600 bg-slate-100 rounded-lg px-2 py-1 mt-1">
                                {isAr ? "🔒 أكّد توزيع العلف الأول قبل الثاني." : "🔒 Confirmez d'abord le 1ᵉʳ aliment avant de valider celui-ci."}
                              </p>
                            )}
                            {inst.shiftedByDependency && (
                              <p className="text-[11px] font-semibold text-indigo-700 mt-1">
                                {isAr ? 'بعد تأكيد العلف الأول بـ ' + inst.plan.delai_min + ' دقيقة' : '↳ Décalé automatiquement (+' + inst.plan.delai_min + ' min après confirmation du 1ᵉʳ aliment)'}
                              </p>
                            )}
                            {inst.shiftedByPostpone && (
                              <p className="text-[11px] font-semibold text-amber-700 mt-1">
                                {isAr ? "↳ تم التأجيل يدويًا" : "↳ Reporté manuellement"}
                              </p>
                            )}
                            {isProblem && inst.problemNote && (
                              <p className="text-xs font-semibold text-red-700 bg-white/80 border border-red-200 rounded-lg px-2.5 py-1.5 mt-1.5">
                                {isAr ? 'المشكلة' : 'Problème :'} {inst.problemNote}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* 4 Boutons d'action */}
                        {!isDone && (
                          <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-black/5 text-[11px] font-bold">
                            <button
                              type="button"
                              disabled={inst.blockedByStep1}
                              onClick={() => handleMarkDone(item)}
                              className="py-2 rounded-xl bg-emerald-600 disabled:bg-slate-300 disabled:text-slate-500 text-white hover:bg-emerald-700 active:scale-95 transition-all"
                            >
                              {isAr ? "🟢 تأكيد توزيع العلف" : "🟢 Fait"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPostponeTarget(item);
                                setPostponeCustomDate('');
                              }}
                              className="py-2 rounded-xl bg-amber-100 text-amber-900 hover:bg-amber-200 active:scale-95 transition-all"
                            >
                              {isAr ? "🟠 تأجيل" : "🟠 Reporter"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProblemTarget(item);
                                setProblemNote('');
                              }}
                              className="py-2 rounded-xl bg-red-100 text-red-800 hover:bg-red-200 active:scale-95 transition-all"
                            >
                              {isAr ? "🔴 مشكلة" : "🔴 Problème"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPlanTarget({ ...inst.plan })}
                              className="py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-95 transition-all"
                            >
                              {isAr ? '⚪ تعديل' : '⚪ Modifier'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }

                  // Tâche de la ferme
                  const task = item.data;
                  const due = new Date(task.prochaine_echeance);
                  return (
                    <div
                      key={`farm-${task.id}`}
                      className={`rounded-2xl border p-4 shadow-sm space-y-3 ${
                        item.isOverdue
                          ? 'bg-red-50/70 border-red-300'
                          : 'bg-white border-indigo-100'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="text-center flex-shrink-0 w-16">
                          <p
                            className={`text-xl font-black ${
                              item.isOverdue ? 'text-red-700' : 'text-indigo-900'
                            }`}
                          >
                            {fmtTime(due)}
                          </p>
                          {item.isOverdue && (
                            <span className="text-[9px] font-black uppercase bg-red-600 text-white px-1.5 py-0.5 rounded">
                              {isAr ? "متأخر" : "Retard"}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 uppercase">
                              {task.categorie}
                            </span>
                            <span className="text-[11px] text-slate-500 font-semibold">
                              {formatRepetitionLabel(task.repetition_type, task.repetition_valeur, isAr)}
                            </span>
                            {task.responsable && (
                              <span className="text-[11px] text-slate-400">
                                • {task.responsable}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-extrabold text-slate-900">{task.titre}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {uiText("Échéance :")} {due.toLocaleDateString('fr-FR')} à {fmtTime(due)}
                          </p>
                          {task.notes && (
                            <p className="text-xs text-slate-500 italic mt-1">{task.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-black/5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => handleMarkDone(item)}
                          className="py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all"
                        >
                          {isAr ? "🟢 تمّ" : "🟢 Fait"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPostponeTarget(item);
                            setPostponeCustomDate('');
                          }}
                          className="py-2 rounded-xl bg-amber-100 text-amber-900 hover:bg-amber-200 active:scale-95 transition-all"
                        >
                          {isAr ? "🟠 تأجيل" : "🟠 Reporter"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProblemTarget(item);
                            setProblemNote('');
                          }}
                          className="py-2 rounded-xl bg-red-100 text-red-800 hover:bg-red-200 active:scale-95 transition-all"
                        >
                          {isAr ? "🔴 مشكلة" : "🔴 Problème"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaskModalInitial(task)}
                          className="py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-95 transition-all"
                        >
                          {isAr ? '⚪ تعديل' : '⚪ Modifier'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : activeTab === 'periodic' ? (
          <div className="space-y-5">
            {/* Tâches programmées */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  {uiText("Vos tâches programmées (")}{farmTasks.filter(ft => ft.actif).length})
                </h2>
                <button
                  type="button"
                  onClick={() => setTaskModalInitial({})}
                  className="text-xs font-bold text-[#2C5E43] flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> {uiText("Créer")}
                </button>
              </div>

              {farmTasks.filter(ft => ft.actif).length === 0 ? (
                <div className="bg-white border border-slate-100 rounded-2xl p-6 text-center text-xs text-slate-400">
                  {uiText("Aucune tâche périodique créée. Choisissez un modèle ci-dessous ou cliquez sur « Créer ».")}
                </div>
              ) : (
                farmTasks
                  .filter(ft => ft.actif)
                  .map(task => {
                    const due = new Date(task.prochaine_echeance);
                    return (
                      <div
                        key={task.id}
                        onClick={() => setTaskModalInitial(task)}
                        className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm cursor-pointer active:bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-extrabold text-sm text-slate-800">{task.titre}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {formatRepetitionLabel(task.repetition_type, task.repetition_valeur, isAr)} •{' '}
                            {task.responsable || 'Exécutant'}
                            {task.rappel_anticipe_heures
                              ? ` • Rappel ${task.rappel_anticipe_heures}h avant`
                              : ''}
                          </p>
                          <p className="text-xs font-semibold text-[#2C5E43] mt-1">
                            {uiText("Prochaine :")} {due.toLocaleDateString('fr-FR')} à {fmtTime(due)}
                          </p>
                        </div>
                        <SlidersHorizontal className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      </div>
                    );
                  })
              )}
            </section>

            {/* Modèles rapides modifiables */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                {uiText("Modèles recommandés (1 clic, 100 % modifiables)")}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FARM_TASK_TEMPLATES.map((tpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => openTemplateModal(tpl)}
                    className="bg-white border border-slate-200 hover:border-[#2C5E43] rounded-2xl p-3.5 text-left transition-all active:scale-[0.98]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-sm text-slate-800">{tpl.titre}</p>
                      <Plus className="w-4 h-4 text-[#2C5E43] flex-shrink-0" />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {formatRepetitionLabel(tpl.repetition_type, tpl.repetition_valeur, isAr)} •{' '}
                      {tpl.heureDefaut}
                      {tpl.rappel_anticipe_heures > 0
                        ? ` • Rappel -${tpl.rappel_anticipe_heures}h`
                        : ''}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          </div>
        ) : (
          /* Onglet Historique */
          <div className="space-y-2.5">
            {taskLogs.length === 0 ? (
              <div className="bg-white border border-slate-100 rounded-2xl p-8 text-center text-xs text-slate-400">
                {isAr ? "لا توجد عمليات في السجل حتى الآن." : "Aucune action enregistrée dans l'historique pour le moment."}
              </div>
            ) : (
              taskLogs.map(log => {
                const actionDate = new Date(log.date_action);
                return (
                  <div
                    key={log.id}
                    className="bg-white border border-slate-100 rounded-2xl p-3.5 shadow-sm space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          log.statut === 'fait'
                            ? 'bg-emerald-100 text-emerald-800'
                            : log.statut === 'reporte'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {log.statut === 'fait'
                          ? isAr ? "🟢 تمّ" : "🟢 Fait"
                          : log.statut === 'reporte'
                          ? isAr ? "🟠 مؤجل" : "🟠 Reporté"
                          : isAr ? "🔴 مشكلة" : "🔴 Problème"}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {actionDate.toLocaleDateString('fr-FR')} {fmtTime(actionDate)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-800">{log.titre}</p>
                    {log.source === 'feeding' && log.statut === 'fait' && <p className="text-xs break-words">
                      {log.animal_ids_snapshot?.join(' · ') || (isAr ? 'قائمة غير مسجلة' : 'Liste des animaux non enregistrée')}
                    </p>}
                    {log.note_probleme && (
                      <p className="text-xs text-red-700 bg-red-50 rounded-lg px-2.5 py-1.5">
                        {log.note_probleme}
                      </p>
                    )}
                    {log.nouvelle_date && (
                      <p className="text-xs text-amber-700">
                        {isAr ? 'أُجّل إلى' : 'Reporté au :'} {new Date(log.nouvelle_date).toLocaleString('fr-FR')}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Modal Création / Modification de tâche ferme */}
      {taskModalInitial !== undefined && (
        <FarmTaskModal
          initial={taskModalInitial}
          onSave={handleSaveFarmTask}
          onDelete={handleDeleteFarmTask}
          onClose={() => setTaskModalInitial(undefined)}
        />
      )}

      {/* Modal 🟠 Reporter */}
      {postponeTarget && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setPostponeTarget(null)}
          />
          <div className="relative bg-white rounded-t-3xl p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-slate-800 text-center flex items-center justify-center gap-2">
              <Clock className="w-5 h-5 text-amber-600" />
              {isAr ? "تأجيل المهمة" : "Reporter la tâche"}
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => applyPostpone(new Date(Date.now() + 15 * 60000))}
                className="py-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200"
              >
                {isAr ? "بعد ١٥ دقيقة" : "+ 15 minutes"}
              </button>
              <button
                type="button"
                onClick={() => applyPostpone(new Date(Date.now() + 30 * 60000))}
                className="py-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200"
              >
                {isAr ? "بعد ٣٠ دقيقة" : "+ 30 minutes"}
              </button>
              <button
                type="button"
                onClick={() => applyPostpone(new Date(Date.now() + 60 * 60000))}
                className="py-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200"
              >
                {isAr ? "بعد ساعة" : "+ 1 heure"}
              </button>
              <button
                type="button"
                onClick={() => applyPostpone(new Date(Date.now() + 24 * 60 * 60000))}
                className="py-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200"
              >
                {isAr ? "غدًا في نفس الوقت" : "Demain même heure"}
              </button>
            </div>
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-600">
                {isAr ? "أو اختر التاريخ والوقت" : "Ou choisir date et heure :"}
              </label>
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  value={postponeCustomDate}
                  onChange={e => setPostponeCustomDate(e.target.value)}
                  className="flex-1 border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
                <button
                  type="button"
                  disabled={!postponeCustomDate}
                  onClick={() => applyPostpone(new Date(postponeCustomDate))}
                  className="px-4 py-2.5 rounded-xl bg-[#2C5E43] disabled:bg-slate-300 text-white font-bold text-sm"
                >
                  {isAr ? "تأكيد" : "OK"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 🔴 Signaler un problème */}
      {problemTarget && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setProblemTarget(null)}
          />
          <form
            onSubmit={submitProblem}
            className="relative bg-white rounded-t-3xl p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-extrabold text-red-700 text-center flex items-center justify-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              {isAr ? "الإبلاغ عن مشكلة" : "Signaler un problème"}
            </h3>
            <textarea
              required
              rows={3}
              value={problemNote}
              onChange={e => setProblemNote(e.target.value)}
              placeholder={isAr ? "صف المشكلة، مثل نقص العلف أو تعطل المشرب أو عزل حيوان…" : "Décrivez le problème observé (ex: manque de fourrage, abreuvoir en panne, animal isolé)..."}
              className="w-full border border-red-200 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-red-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setProblemTarget(null)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </button>
              <button
                type="submit"
                className="py-3 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700"
              >
                {isAr ? "حفظ البلاغ" : "Enregistrer le signalement"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal {isAr ? '⚪ تعديل' : '⚪ Modifier'} le planning alimentaire en direct */}
      {editPlanTarget && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setEditPlanTarget(null)}
          />
          <form
            onSubmit={handleSaveFeedingPlanEdit}
            className="relative bg-white rounded-t-3xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-extrabold text-slate-800 text-center">
              {uiText("Modifier la distribution —")} {editPlanTarget.lot_nom}
            </h3>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {uiText("1ʳᵉ distribution")}
                </label>
                <input
                  type="time"
                  value={editPlanTarget.heure_debut}
                  onChange={e =>
                    setEditPlanTarget({ ...editPlanTarget, heure_debut: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold text-center"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {uiText("Délai (min)")}
                </label>
                <input
                  type="number"
                  min="0"
                  value={editPlanTarget.delai_min}
                  onChange={e =>
                    setEditPlanTarget({
                      ...editPlanTarget,
                      delai_min: Math.max(0, parseInt(e.target.value, 10) || 0)
                    })
                  }
                  className="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold text-center"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  {uiText("Intervalle (h)")}
                </label>
                <input
                  type="number"
                  min="1"
                  value={editPlanTarget.intervalle_h}
                  onChange={e =>
                    setEditPlanTarget({
                      ...editPlanTarget,
                      intervalle_h: Math.max(1, parseInt(e.target.value, 10) || 6)
                    })
                  }
                  className="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold text-center"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Fourrage / animal / session (kg)")}
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={editPlanTarget.qte_foin_session_kg}
                  onChange={e =>
                    setEditPlanTarget({
                      ...editPlanTarget,
                      qte_foin_session_kg: Math.max(0, parseFloat(e.target.value) || 0)
                    })
                  }
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-bold text-center"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Concentré / animal / session (g)")}
                </label>
                <input
                  type="number"
                  step="10"
                  min="0"
                  value={editPlanTarget.qte_concentre_session_g}
                  onChange={e =>
                    setEditPlanTarget({
                      ...editPlanTarget,
                      qte_concentre_session_g: Math.max(0, parseFloat(e.target.value) || 0)
                    })
                  }
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-bold text-center"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setEditPlanTarget({
                  ...editPlanTarget,
                  ordre_aliments:
                    editPlanTarget.ordre_aliments === 'concentre_puis_fourrage'
                      ? 'fourrage_puis_concentre'
                      : 'concentre_puis_fourrage'
                })
              }
              className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-2"
            >
              <ArrowLeftRight className="w-4 h-4" />
              {uiText("Ordre :")}{' '}
              {editPlanTarget.ordre_aliments === 'concentre_puis_fourrage'
                ? 'Concentré → Fourrage'
                : 'Fourrage → Concentré'}
            </button>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editPlanTarget.dependance_active === true}
                onChange={e =>
                  setEditPlanTarget({ ...editPlanTarget, dependance_active: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 text-[#2C5E43] rounded"
              />
              <span>
                {uiText("Déclencher le 2ᵉ aliment")} {editPlanTarget.delai_min} {uiText("min après confirmation effective du 1ᵉʳ")}
              </span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editPlanTarget.notification_sonore !== false}
                onChange={e =>
                  setEditPlanTarget({ ...editPlanTarget, notification_sonore: e.target.checked })
                }
                className="w-4 h-4 text-[#2C5E43] rounded"
              />
              <span>{uiText("Notification sonore activée")}</span>
            </label>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditPlanTarget(null)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </button>
              <button
                type="submit"
                className="py-3 rounded-xl bg-[#2C5E43] text-white font-bold text-sm hover:bg-[#245035]"
              >
                {uiText("Enregistrer")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
