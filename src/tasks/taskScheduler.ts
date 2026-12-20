import { groupById } from '../quarantine';
// src/tasks/taskScheduler.ts
import { db, type FeedingPlan, type Lot, type RepetitionType, type TaskCategory, type TaskLog } from '../db';

export interface FeedingTaskInstance {
  taskKey: string;
  planId: number;
  lotId: number;
  lotNom: string;
  effectif: number;
  recipientIds?: string[];
  session: 1 | 2;
  step: 1 | 2;
  feedType: 'fourrage' | 'concentre';
  scheduledAt: Date;
  baseScheduledAt: Date;
  shiftedByDependency: boolean;
  shiftedByPostpone: boolean;
  blockedByStep1: boolean;
  isFromYesterday: boolean;
  status: 'pending' | 'overdue' | 'done' | 'problem';
  problemNote?: string;
  doneAt?: string;
  detailTotal: string;
  detailParAnimal: string;
  notificationSonore: boolean;
  plan: FeedingPlan;
}

export const toDateKey = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const computeNextOccurrence = (
  currentIso: string,
  repetitionType: RepetitionType,
  repetitionValeur = 1,
  anchorDay?: number
): string | null => {
  if (repetitionType === 'unique') return null;
  const base = new Date(currentIso);
  if (isNaN(base.getTime())) return null;

  const val = Math.max(1, Math.round(repetitionValeur || 1));
  const next = new Date(base.getTime());
  const targetDay = anchorDay && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : base.getDate();

  switch (repetitionType) {
    case 'quotidien':
      next.setDate(next.getDate() + 1);
      break;
    case 'hebdomadaire':
      next.setDate(next.getDate() + 7);
      break;
    case 'mensuel': {
      const targetMonth = next.getMonth() + 1;
      next.setDate(1);
      next.setMonth(targetMonth);
      const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, maxDay));
      break;
    }
    case 'annuel': {
      const origMonth = next.getMonth();
      next.setDate(1);
      next.setFullYear(next.getFullYear() + 1);
      next.setMonth(origMonth);
      const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, maxDay));
      break;
    }
    case 'intervalle_jours':
      next.setDate(next.getDate() + val);
      break;
    case 'intervalle_heures':
      next.setTime(next.getTime() + val * 60 * 60 * 1000);
      break;
    case 'intervalle_mois': {
      const targetMonth = next.getMonth() + val;
      next.setDate(1);
      next.setMonth(targetMonth);
      const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, maxDay));
      break;
    }
  }

  return next.toISOString();
};

export const formatRepetitionLabel = (
  type: RepetitionType,
  valeur?: number,
  isAr = false
): string => {
  const v = Math.max(1, valeur || 1);
  if (isAr) {
    switch (type) {
      case 'unique': return 'مرة واحدة';
      case 'quotidien': return 'يومياً';
      case 'hebdomadaire': return 'أسبوعياً';
      case 'mensuel': return 'شهرياً';
      case 'annuel': return 'سنوياً';
      case 'intervalle_jours': return `كل ${v} يوم`;
      case 'intervalle_heures': return `كل ${v} ساعة`;
      case 'intervalle_mois': return `كل ${v} شهر`;
    }
  }
  switch (type) {
    case 'unique': return 'Une seule fois';
    case 'quotidien': return 'Quotidienne';
    case 'hebdomadaire': return 'Hebdomadaire';
    case 'mensuel': return 'Chaque mois';
    case 'annuel': return 'Chaque année';
    case 'intervalle_jours': return `Tous les ${v} jours`;
    case 'intervalle_heures': return `Toutes les ${v} heures`;
    case 'intervalle_mois': return `Tous les ${v} mois`;
  }
};

export const formatGramsOrKg = (grams: number, isAr: boolean): string => {
  if (grams >= 1000) {
    return isAr ? `${(grams / 1000).toFixed(2)} كغ` : `${(grams / 1000).toFixed(2)} kg`;
  }
  return isAr ? `${grams.toFixed(0)} غ` : `${grams.toFixed(0)} g`;
};

const parseHourMinute = (heureStr?: string): [number, number] => {
  const parts = (heureStr || '07:00').split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return [
    Number.isFinite(h) && h >= 0 && h <= 23 ? h : 7,
    Number.isFinite(m) && m >= 0 && m <= 59 ? m : 0
  ];
};

const getLogsForFeedStep = (
  logsByKey: Map<string, TaskLog[]>,
  planId: number,
  dateKey: string,
  session: 1 | 2,
  step: 1 | 2,
  feedType: 'fourrage' | 'concentre'
): TaskLog[] => {
  const newKey = `feed-${planId}-${dateKey}-s${session}-${feedType}`;
  const combined: TaskLog[] = [...(logsByKey.get(newKey) || [])];

  // Reprise transparente des journaux enregistrés avec l'ancien format (-1 / -2), sans les supprimer
  const matchesFeedTitle = (titre: string) => {
    const low = (titre || '').toLowerCase();
    if (feedType === 'fourrage') return low.startsWith('fourrage');
    return low.startsWith('concentr');
  };

  for (const legacyPos of [1, 2] as const) {
    const legacyKey = `feed-${planId}-${dateKey}-s${session}-${legacyPos}`;
    const legacyLogs = logsByKey.get(legacyKey);
    if (!legacyLogs || legacyLogs.length === 0) continue;
    for (const log of legacyLogs) {
      const low = (log.titre || '').toLowerCase();
      const hasKnownPrefix = low.startsWith('fourrage') || low.startsWith('concentr');
      if (hasKnownPrefix ? matchesFeedTitle(log.titre) : legacyPos === step) {
        combined.push(log);
      }
    }
  }

  combined.sort((a, b) => a.date_action.localeCompare(b.date_action));
  return combined;
};

export const completeFeedingTaskAtomic = async (
  taskKey: string,
  planId: number,
  titre: string,
  scheduledAtIso: string,
  blockedByStep1: boolean,
  expectedDetailTotal?: string,
  expectedDetailParAnimal?: string,
  isAr = false,
  expectedIds?: readonly string[]
): Promise<boolean> => {
  if (blockedByStep1) return false;
  return db.transaction('rw', db.feeding_plans, db.lots, db.animals, db.task_logs, async () => {
    // 1. Relire le planning et le lot EN VIGUEUR en base
    const freshPlan = await db.feeding_plans.get(planId);
    if (!freshPlan) return false;
    const freshLot = await groupById(freshPlan.lot_id);
    if (!freshLot?.effectif_N || !expectedIds || !taskKey.startsWith('feed-' + planId + '-')) return false;
    // Compare identities inside the same transaction as the journal write.
    const served = [...freshLot.animal_ids].sort();
    const expected = [...expectedIds].sort();
    if (served.length !== expected.length || served.some((id,i) => id !== expected[i])) return false;

    const match = /^feed-\d+-(\d{4})-(\d{2})-(\d{2})-s([12])-(fourrage|concentre)$/.exec(taskKey);
    let frozenTotal = expectedDetailTotal;
    let frozenPerAnimal = expectedDetailParAnimal;
    let frozenScheduledIso = scheduledAtIso;

    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]) - 1;
      const day = Number(match[3]);
      const session = Number(match[4]) as 1 | 2;
      const feedType = match[5] as 'fourrage' | 'concentre';
      const targetDate = new Date(year, month, day);

      const planLogs = await db.task_logs.where('source_id').equals(planId).toArray();
      const logsByKey = new Map<string, TaskLog[]>();
      const ascLogs = [...planLogs].sort((a, b) => a.date_action.localeCompare(b.date_action));
      for (const l of ascLogs) {
        const arr = logsByKey.get(l.task_key) || [];
        arr.push(l);
        logsByKey.set(l.task_key, arr);
      }

      // Recalculer l'instance EN VIGUEUR (ordre, heure, quantité)
      const liveInstances = buildFeedingInstancesForDate(
        freshPlan,
        freshLot,
        targetDate,
        logsByKey,
        Date.now(),
        isAr,
        false
      );
      const liveInst = liveInstances.find(
        i => i.session === session && i.feedType === feedType
      );
      if (!liveInst) return false;

      // Refuser si déjà fait ou bloqué par l'ordre en vigueur
      if (liveInst.status === 'done' || liveInst.blockedByStep1) {
        return false;
      }

      // Refuser si l'heure prévue a changé depuis l'affichage
      const expectedMs = new Date(scheduledAtIso).getTime();
      if (isNaN(expectedMs) || Math.abs(liveInst.scheduledAt.getTime() - expectedMs) >= 60 * 1000) {
        return false;
      }

      // Refuser si la quantité affichée a changé depuis l'affichage
      if ((expectedDetailParAnimal && liveInst.detailParAnimal !== expectedDetailParAnimal) || (expectedDetailTotal && liveInst.detailTotal !== expectedDetailTotal)) {
        return false;
      }

      frozenTotal = liveInst.detailTotal;
      frozenPerAnimal = liveInst.detailParAnimal;
      frozenScheduledIso = liveInst.scheduledAt.toISOString();
    } else {
      const alreadyDone = await db.task_logs
        .where('task_key')
        .equals(taskKey)
        .filter(l => l.statut === 'fait')
        .first();
      if (alreadyDone) return false;
    }

    await db.task_logs.add({
      task_key: taskKey,
      source: 'feeding',
      source_id: planId,
      titre,
      date_prevue: frozenScheduledIso,
      date_action: new Date().toISOString(),
      statut: 'fait',
      animal_ids_snapshot: served,
      detail_total_snapshot: frozenTotal,
      detail_par_animal_snapshot: frozenPerAnimal
    });
    return true;
  });
};

export const completeFarmTaskAtomic = async (
  taskId: number,
  expectedDueDateIso: string
): Promise<boolean> => {
  return db.transaction('rw', db.farm_tasks, db.task_logs, async () => {
    const freshTask = await db.farm_tasks.get(taskId);
    if (!freshTask || !freshTask.actif) return false;
    // Vérification stricte : si l'échéance a déjà changé (autre onglet / double-clic), ne rien valider !
    const freshMs = new Date(freshTask.prochaine_echeance).getTime();
    const expectedMs = new Date(expectedDueDateIso).getTime();
    if (isNaN(freshMs) || isNaN(expectedMs) || freshMs !== expectedMs) return false;

    const canonicalDue = freshTask.prochaine_echeance;
    const taskKey = `farm-${freshTask.id}-${canonicalDue}`;
    const alreadyDone = await db.task_logs
      .where('task_key')
      .equals(taskKey)
      .filter(l => l.statut === 'fait')
      .first();
    if (alreadyDone) return false;

    const nowIso = new Date().toISOString();
    const anchor = freshTask.jour_ancrage || new Date(expectedDueDateIso).getDate();
    const nextIso = computeNextOccurrence(
      expectedDueDateIso,
      freshTask.repetition_type,
      freshTask.repetition_valeur,
      anchor
    );

    await db.task_logs.add({
      task_key: taskKey,
      source: 'farm_task',
      source_id: freshTask.id!,
      titre: freshTask.titre,
      date_prevue: expectedDueDateIso,
      date_action: nowIso,
      statut: 'fait',
      responsable: freshTask.responsable
    });

    if (nextIso) {
      await db.farm_tasks.update(freshTask.id!, {
        prochaine_echeance: nextIso,
        jour_ancrage: anchor
      });
    } else {
      await db.farm_tasks.update(freshTask.id!, { actif: false });
    }
    return true;
  });
};

export const buildFeedingInstancesForDate = (
  plan: FeedingPlan,
  lot: Lot,
  targetDate: Date,
  logsByKey: Map<string, TaskLog[]>,
  nowMs: number,
  isAr = false,
  isFromYesterday = false
): FeedingTaskInstance[] => {
  if (plan.id === undefined) return [];
  const dateKey = toDateKey(targetDate);
  const [h, m] = parseHourMinute(plan.heure_debut);
  const base = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    h,
    m,
    0,
    0
  );

  const n = lot.effectif_N;
  if (!n) return [];
  const totalFoinKg = plan.qte_foin_session_kg * n;
  const totalConcentreG = plan.qte_concentre_session_g * n;

  const detailFourrage = {
    total: isAr ? `${totalFoinKg.toFixed(1)} كغ ${plan.nom_fourrage}` : `${totalFoinKg.toFixed(1)} kg ${plan.nom_fourrage}`,
    perAnimal: isAr ? `${plan.qte_foin_session_kg.toFixed(2)} كغ / رأس × ${n}` : `${plan.qte_foin_session_kg.toFixed(2)} kg / animal × ${n}`
  };
  const detailConcentre = {
    total: isAr ? `${formatGramsOrKg(totalConcentreG, true)} ${plan.nom_formule}` : `${formatGramsOrKg(totalConcentreG, false)} ${plan.nom_formule}`,
    perAnimal: isAr ? `${plan.qte_concentre_session_g.toFixed(0)} غ / رأس × ${n}` : `${plan.qte_concentre_session_g.toFixed(0)} g / animal × ${n}`
  };

  const inverted = plan.ordre_aliments === 'concentre_puis_fourrage';
  const step1Type: 'fourrage' | 'concentre' = inverted ? 'concentre' : 'fourrage';
  const step2Type: 'fourrage' | 'concentre' = inverted ? 'fourrage' : 'concentre';
  const delayMs = Math.max(0, plan.delai_min ?? 0) * 60 * 1000;
  const intervalMs = Math.max(1, plan.intervalle_h ?? 6) * 60 * 60 * 1000;
  const depActive = plan.dependance_active === true;

  const instances: FeedingTaskInstance[] = [];

  for (const session of [1, 2] as const) {
    const sessionStart = new Date(base.getTime() + (session === 2 ? intervalMs : 0));

    // Clé indexée sur le TYPE D'ALIMENT + reprise transparente des anciens journaux (-1 / -2)
    const key1 = `feed-${plan.id}-${dateKey}-s${session}-${step1Type}`;
    const logs1 = getLogsForFeedStep(logsByKey, plan.id, dateKey, session, 1, step1Type);
    const latest1 = logs1[logs1.length - 1];
    const doneLog1 = logs1.find(l => l.statut === 'fait');

    let sched1 = new Date(sessionStart.getTime());
    let shiftedPostpone1 = false;
    let status1: FeedingTaskInstance['status'] = 'pending';
    let problemNote1: string | undefined;
    let doneAt1: string | undefined;

    if (doneLog1) {
      status1 = 'done';
      doneAt1 = doneLog1.date_action;
      // Figer l'heure prévue telle qu'elle était lors de la confirmation
      const frozenTime = new Date(doneLog1.date_prevue);
      if (!isNaN(frozenTime.getTime())) sched1 = frozenTime;
    } else if (latest1?.statut === 'reporte' && latest1.nouvelle_date) {
      sched1 = new Date(latest1.nouvelle_date);
      shiftedPostpone1 = true;
      status1 = sched1.getTime() < nowMs ? 'overdue' : 'pending';
    } else if (latest1?.statut === 'probleme') {
      status1 = 'problem';
      problemNote1 = latest1.note_probleme;
    } else {
      status1 = sched1.getTime() < nowMs ? 'overdue' : 'pending';
    }

    const d1 = step1Type === 'fourrage' ? detailFourrage : detailConcentre;
    const frozenTotal1 =
      doneLog1?.detail_total_snapshot ||
      (doneLog1?.titre?.includes(' : ') ? doneLog1.titre.split(' : ').slice(1).join(' : ') : undefined);
    instances.push({
      taskKey: key1,
      planId: plan.id,
      lotId: plan.lot_id,
      lotNom: lot.nom || plan.lot_nom,
      effectif: doneLog1?.animal_ids_snapshot?.length ?? n,
      recipientIds: doneLog1 ? doneLog1.animal_ids_snapshot : [...lot.animal_ids],
      session,
      step: 1,
      feedType: step1Type,
      scheduledAt: sched1,
      baseScheduledAt: sessionStart,
      shiftedByDependency: false,
      shiftedByPostpone: shiftedPostpone1,
      blockedByStep1: false,
      isFromYesterday,
      status: status1,
      problemNote: problemNote1,
      doneAt: doneAt1,
      detailTotal: doneLog1 ? frozenTotal1 || d1.total : d1.total,
      detailParAnimal: doneLog1
        ? doneLog1.detail_par_animal_snapshot ||
          (isAr ? 'الكمية للرأس غير مسجلة' : 'Quantité par animal non enregistrée')
        : d1.perAnimal,
      notificationSonore: plan.notification_sonore !== false,
      plan
    });

    // Étape 2 : indexée par son type d'aliment + reprise transparente + verrouillage si étape 1 non faite
    const key2 = `feed-${plan.id}-${dateKey}-s${session}-${step2Type}`;
    const logs2 = getLogsForFeedStep(logsByKey, plan.id, dateKey, session, 2, step2Type);
    const latest2 = logs2[logs2.length - 1];
    const doneLog2 = logs2.find(l => l.statut === 'fait');

    const baseSched2 = new Date(sessionStart.getTime() + delayMs);
    let sched2 = new Date(baseSched2.getTime());
    let shiftedDep2 = false;
    let shiftedPostpone2 = false;

    if (depActive && doneAt1) {
      const doneMs = new Date(doneAt1).getTime();
      if (!isNaN(doneMs)) {
        sched2 = new Date(doneMs + delayMs);
        shiftedDep2 = Math.abs(sched2.getTime() - baseSched2.getTime()) >= 60 * 1000;
      }
    }

    let status2: FeedingTaskInstance['status'] = 'pending';
    let problemNote2: string | undefined;
    let doneAt2: string | undefined;

    if (doneLog2) {
      status2 = 'done';
      doneAt2 = doneLog2.date_action;
      // Figer l'heure prévue telle qu'elle était lors de la confirmation
      const frozenTime = new Date(doneLog2.date_prevue);
      if (!isNaN(frozenTime.getTime())) sched2 = frozenTime;
    } else if (latest2?.statut === 'reporte' && latest2.nouvelle_date) {
      sched2 = new Date(latest2.nouvelle_date);
      shiftedPostpone2 = true;
      status2 = sched2.getTime() < nowMs ? 'overdue' : 'pending';
    } else if (latest2?.statut === 'probleme') {
      status2 = 'problem';
      problemNote2 = latest2.note_probleme;
    } else {
      status2 = sched2.getTime() < nowMs ? 'overdue' : 'pending';
    }

    const blockedByStep1 = depActive && status1 !== 'done' && status2 !== 'done';

    const d2 = step2Type === 'fourrage' ? detailFourrage : detailConcentre;
    const frozenTotal2 =
      doneLog2?.detail_total_snapshot ||
      (doneLog2?.titre?.includes(' : ') ? doneLog2.titre.split(' : ').slice(1).join(' : ') : undefined);
    instances.push({
      taskKey: key2,
      planId: plan.id,
      lotId: plan.lot_id,
      lotNom: lot.nom || plan.lot_nom,
      effectif: doneLog2?.animal_ids_snapshot?.length ?? n,
      recipientIds: doneLog2 ? doneLog2.animal_ids_snapshot : [...lot.animal_ids],
      session,
      step: 2,
      feedType: step2Type,
      scheduledAt: sched2,
      baseScheduledAt: baseSched2,
      shiftedByDependency: shiftedDep2,
      shiftedByPostpone: shiftedPostpone2,
      blockedByStep1,
      isFromYesterday,
      status: status2,
      problemNote: problemNote2,
      doneAt: doneAt2,
      detailTotal: doneLog2 ? frozenTotal2 || d2.total : d2.total,
      detailParAnimal: doneLog2
        ? doneLog2.detail_par_animal_snapshot ||
          (isAr ? 'الكمية للرأس غير مسجلة' : 'Quantité par animal non enregistrée')
        : d2.perAnimal,
      notificationSonore: plan.notification_sonore !== false,
      plan
    });
  }

  return instances;
};

export interface FarmTaskTemplate {
  titre: string;
  categorie: TaskCategory;
  heureDefaut: string;
  repetition_type: RepetitionType;
  repetition_valeur?: number;
  rappel_anticipe_heures: number;
  responsable: string;
}

export const FARM_TASK_TEMPLATES: FarmTaskTemplate[] = [
  {
    titre: 'Vérification des abreuvoirs',
    categorie: 'eau',
    heureDefaut: '08:00',
    repetition_type: 'quotidien',
    rappel_anticipe_heures: 0,
    responsable: 'Exécutant'
  },
  {
    titre: 'Observation du troupeau',
    categorie: 'observation',
    heureDefaut: '08:30',
    repetition_type: 'quotidien',
    rappel_anticipe_heures: 0,
    responsable: 'Exécutant'
  },
  {
    titre: 'Nettoyage des mangeoires',
    categorie: 'nettoyage',
    heureDefaut: '10:00',
    repetition_type: 'hebdomadaire',
    rappel_anticipe_heures: 0,
    responsable: 'Exécutant'
  },
  {
    titre: 'Nettoyage de la bergerie',
    categorie: 'nettoyage',
    heureDefaut: '09:00',
    repetition_type: 'mensuel',
    rappel_anticipe_heures: 24,
    responsable: 'Exécutant'
  },
  {
    titre: 'Désinfection',
    categorie: 'sanitaire',
    heureDefaut: '09:00',
    repetition_type: 'intervalle_jours',
    repetition_valeur: 30,
    rappel_anticipe_heures: 24,
    responsable: 'Exécutant'
  },
  {
    titre: 'Pesée de contrôle',
    categorie: 'pesee',
    heureDefaut: '08:00',
    repetition_type: 'intervalle_jours',
    repetition_valeur: 15,
    rappel_anticipe_heures: 24,
    responsable: 'Éleveur'
  },
  {
    titre: 'Entretien du matériel',
    categorie: 'materiel',
    heureDefaut: '14:00',
    repetition_type: 'mensuel',
    rappel_anticipe_heures: 24,
    responsable: 'Exécutant'
  }
];
