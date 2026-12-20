import { groupLots } from './quarantine';
import { db, type ReminderOverride, type TaskLog } from './db';
import { buildFeedingInstancesForDate } from './tasks/taskScheduler';
import { getAnimalDisplayTag } from './utils/earTag';
import { computeFeedAutonomy } from './stock/feedStockEngine';

export interface Reminder {
  id: string;
  animal_id: string;
  type: 'P30' | 'P90' | 'P0' | 'T+35h' | 'VET' | 'FEED' | 'FARM' | 'GESTATION' | 'STOCK';
  title: string;
  dueDate: string;
  status: 'waiting' | 'urgent' | 'overdue' | 'done';
  joursRestants: number;
  heuresRestantes?: number;
  healthRecordId?: number;
  minVetDate?: string;
  farmTaskId?: number;
  isAdvanceReminder?: boolean;
  feedTaskKey?: string;
  feedPlanId?: number;
  feedDetailTotal?: string;
  feedRecipientIds?: string[];
  feedDetailParAnimal?: string;
  blockedByStep1?: boolean;
  silent?: boolean;
}

export async function readReminders() {
    const now = new Date();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [
      everyAnimal,
      allPesees,
      allOverrides,
      allHealthRecords,
      allPlans,
      allLots,
      allFarmTasks,
      allTaskLogs,
      allFeedProducts,
      allFeedBatches,
      allFeedMovements
    ] = await Promise.all([
      db.animals.toArray(),
      db.pesees.toArray(),
      db.reminder_overrides.toArray(),
      db.health_records.toArray(),
      db.feeding_plans.toArray(),
      groupLots(),
      db.farm_tasks.toArray(),
      db.task_logs.toArray(),
      db.feed_products.toArray(),
      db.feed_stock_batches.toArray(),
      db.feed_stock_movements.toArray()
    ]);

    const livingAnimals = everyAnimal.filter(
      a => a.statut !== 'decede' && a.statut !== 'vendu' && a.statut !== 'restitue' && !a.est_mort_ne
    );
    const livingIds = new Set(livingAnimals.map(a => a.id));
    const animalTagMap = new Map(everyAnimal.map(a => [a.id, getAnimalDisplayTag(a)]));
    const animalLotNameMap = new Map<string, string>();
    for (const l of allLots) {
      for (const aid of l.animal_ids) {
        animalLotNameMap.set(aid, l.nom);
      }
    }
    const allAnimals = livingAnimals.filter(a => a.origine === 'naissance');

    const overrideMap = new Map<string, ReminderOverride>();
    for (const ov of allOverrides) {
      overrideMap.set(ov.id, ov);
    }

    const tempReminders: Reminder[] = [];

    for (const animal of allAnimals) {
      const birthDate = new Date(animal.date_naissance || animal.date_arrivee);
      const pesees = allPesees.filter(p => p.animal_id === animal.id);
      const hasP0 = pesees.some(p => p.type_pesee === 'P0');
      const hasP30 = pesees.some(p => p.type_pesee === 'P30');
      const hasP90 = pesees.some(p => p.type_pesee === 'P90');

      const animalTag = getAnimalDisplayTag(animal);

      // 1. Règle des 35 heures (Alerte Néonatale avec heure exacte)
      if (hasP0) {
        const id35h = `${animal.id}-35h`;
        const ov = overrideMap.get(id35h);
        if (!ov?.deleted) {
          const p0Date = new Date(pesees.find(p => p.type_pesee === 'P0')!.date_pesee);
          const defaultDeadline35h = new Date(p0Date.getTime() + 35 * 60 * 60 * 1000);
          const deadline35h = ov?.custom_due_date ? new Date(ov.custom_due_date) : defaultDeadline35h;
          const diffHours = Math.round((deadline35h.getTime() - now.getTime()) / (1000 * 60 * 60));

          if (deadline35h.getTime() > now.getTime() - 24 * 60 * 60 * 1000 || ov?.custom_due_date) {
            tempReminders.push({
              id: id35h,
              animal_id: animal.id,
              type: 'T+35h',
              title: `Contrôle T+35h — ${animalTag}`,
              dueDate: deadline35h.toISOString(),
              status: diffHours < 0 ? 'overdue' : 'urgent',
              joursRestants: Math.floor(diffHours / 24),
              heuresRestantes: diffHours
            });
          }
        }
      }

      // 2. Règle P30
      if (hasP0 && !hasP30) {
        const idP30 = `${animal.id}-P30`;
        const ov = overrideMap.get(idP30);
        if (!ov?.deleted) {
          const defaultDateP30 = new Date(birthDate.getTime() + 30 * 24 * 60 * 60 * 1000);
          defaultDateP30.setHours(8,30,0,0);
          const dateP30 = ov?.custom_due_date ? new Date(ov.custom_due_date) : defaultDateP30;
          dateP30.setHours(8,30,0,0);
          const diffDays = Math.floor((dateP30.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

          let status: Reminder['status'] = 'waiting';
          if (diffDays < 0) status = 'overdue';
          else if (diffDays <= 2) status = 'urgent';

          tempReminders.push({
            id: idP30,
            animal_id: animal.id,
            type: 'P30',
            title: `Pesée P30 - ${animalTag}`,
            dueDate: dateP30.toISOString(),
            status,
            joursRestants: diffDays
          });
        }
      }

      // 3. Règle P90
      if (!hasP90) {
        const idP90 = `${animal.id}-P90`;
        const ov = overrideMap.get(idP90);
        if (!ov?.deleted) {
          const defaultDateP90 = new Date(birthDate.getTime() + 90 * 24 * 60 * 60 * 1000);
          defaultDateP90.setHours(8,30,0,0);
          const dateP90 = ov?.custom_due_date ? new Date(ov.custom_due_date) : defaultDateP90;
          dateP90.setHours(8,30,0,0);
          const diffDays = Math.floor((dateP90.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

          let status: Reminder['status'] = 'waiting';
          if (diffDays < 0) status = 'overdue';
          else if (diffDays <= 2) status = 'urgent';

          tempReminders.push({
            id: idP90,
            animal_id: animal.id,
            type: 'P90',
            title: `Pesée P90 - ${animalTag}`,
            dueDate: dateP90.toISOString(),
            status,
            joursRestants: diffDays
          });
        }
      }
    }

    // 4. Rappels Vétérinaires ouverts (uniquement pour les animaux vivants)
    for (const rec of allHealthRecords) {
      if (!rec.date_rappel || rec.rappel_clos || !rec.id) continue;
      if (!livingIds.has(rec.animal_id)) continue;
      const due = new Date(`${rec.date_rappel}T08:30:00`);
      if (isNaN(due.getTime())) continue;
      const diffDays = Math.floor((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

      let status: Reminder['status'] = 'waiting';
      if (diffDays < 0) status = 'overdue';
      else if (diffDays <= 2) status = 'urgent';

      tempReminders.push({
        id: `vet-${rec.id}`,
        animal_id: rec.animal_id,
        type: 'VET',
        title: `Rappel ${rec.produit} — ${animalTagMap.get(rec.animal_id) || rec.animal_id}`,
        dueDate: due.toISOString(),
        status,
        joursRestants: diffDays,
        healthRecordId: rec.id,
        minVetDate: rec.date_intervention
      });
    }

    // 5. Distributions alimentaires d'hier (non faites), d'aujourd'hui et de demain (moteur unifié)
    const lotMap = new Map(allLots.filter(l => l.id !== undefined).map(l => [l.id!, l]));
    const logsByKey = new Map<string, TaskLog[]>();
    const ascLogs = [...allTaskLogs].sort((a, b) => a.date_action.localeCompare(b.date_action));
    for (const log of ascLogs) {
      const list = logsByKey.get(log.task_key) || [];
      list.push(log);
      logsByKey.set(log.task_key, list);
    }
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    for (const plan of allPlans) {
      const lot = lotMap.get(plan.lot_id);
      if (!lot) continue;
      const planCreatedMs = plan.date_creation ? new Date(plan.date_creation).getTime() : 0;

      for (const [dayDate, isYesterday] of [
        [yesterday, true],
        [today, false],
        [tomorrow, false]
      ] as [Date, boolean][]) {
        const instances = buildFeedingInstancesForDate(
          plan,
          lot,
          dayDate,
          logsByKey,
          now.getTime(),
          false,
          isYesterday
        );
        for (const inst of instances) {
          if (inst.status === 'done') continue;
          // Ne pas remonter une tâche d'hier antérieure à la création du planning
          if (isYesterday && planCreatedMs > 0 && inst.baseScheduledAt.getTime() < planCreatedMs) continue;
          // Pour demain, uniquement les futures
          if (dayDate === tomorrow && inst.scheduledAt.getTime() <= now.getTime()) continue;
          const diffHours = Math.round((inst.scheduledAt.getTime() - now.getTime()) / (1000 * 60 * 60));
          const labelType = inst.feedType === 'fourrage' ? 'Fourrage' : 'Concentré';
          tempReminders.push({
            id: inst.taskKey,
            animal_id: inst.lotNom,
            type: 'FEED',
            title: `${labelType} (${inst.lotNom}) : ${inst.detailTotal}`,
            dueDate: inst.scheduledAt.toISOString(),
            status: inst.status === 'overdue' ? 'overdue' : diffHours <= 2 ? 'urgent' : 'waiting',
            joursRestants: Math.floor((inst.scheduledAt.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)),
            heuresRestantes: diffHours,
            feedTaskKey: inst.taskKey,
            feedPlanId: inst.planId,
            feedDetailTotal: inst.detailTotal,
            feedRecipientIds: inst.recipientIds,
            feedDetailParAnimal: inst.detailParAnimal,
            blockedByStep1: inst.blockedByStep1,
            silent: !inst.notificationSonore
          });
        }
      }
    }

    // 6. Tâches périodiques / personnalisées de la ferme (avec pré-rappel séparé)
    for (const task of allFarmTasks) {
      if (!task.actif || !task.id || !task.prochaine_echeance) continue;
      const due = new Date(task.prochaine_echeance);
      if (isNaN(due.getTime())) continue;
      const diffHours = Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60));
      const diffDays = Math.floor((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

      let status: Reminder['status'] = 'waiting';
      if (due.getTime() < now.getTime()) status = 'overdue';
      else if (diffHours <= 24) status = 'urgent';

      tempReminders.push({
        id: `farm-${task.id}`,
        animal_id: task.responsable || 'Ferme',
        type: 'FARM',
        title: task.titre,
        dueDate: due.toISOString(),
        status,
        joursRestants: diffDays,
        heuresRestantes: diffHours,
        farmTaskId: task.id,
        silent: !task.notification_sonore
      });

      // Pré-rappel anticipé (ex: 24h avant) : identifié par l'échéance courante,
      // acquittable séparément sans jamais clôturer la vraie tâche !
      if (task.rappel_anticipe_heures && task.rappel_anticipe_heures > 0) {
        const preId = `farm-${task.id}-pre-${task.prochaine_echeance}`;
        if (!overrideMap.get(preId)?.deleted) {
          const preTime = new Date(due.getTime() - task.rappel_anticipe_heures * 60 * 60 * 1000);
          if (preTime.getTime() > now.getTime() || (preTime.getTime() <= now.getTime() && due.getTime() > now.getTime())) {
            tempReminders.push({
              id: preId,
              animal_id: task.responsable || 'Ferme',
              type: 'FARM',
              title: `Pré-rappel (${task.rappel_anticipe_heures}h avant) : ${task.titre}`,
              dueDate: preTime.toISOString(),
              status: preTime.getTime() <= now.getTime() ? 'urgent' : 'waiting',
              joursRestants: Math.floor((preTime.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)),
              heuresRestantes: Math.round((preTime.getTime() - now.getTime()) / (1000 * 60 * 60)),
              farmTaskId: task.id,
              isAdvanceReminder: true,
              silent: !task.notification_sonore
            });
          }
        }
      }
    }

    // 7. Rappels de gestation des brebis vivantes (référence 147 j : J-15, J-7, J-3, Jour J, J+4, >J+4)
    const milestonesConfig = (() => {
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('doula-gestation-milestones') : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.every(n => typeof n === 'number')) return parsed as number[];
        }
      } catch { /* ignore */ }
      return [-15, -7, -3, 0, 4];
    })();

    const milestoneLabel = (offset: number): string => {
      if (offset === -15) return 'Préparation agnelage (J-15)';
      if (offset === -7) return 'Agnelage prévu dans 1 semaine (J-7)';
      if (offset === -3) return 'Début période prévisionnelle (J-3 · 144 j)';
      if (offset === 0) return 'Agnelage prévu — date moyenne (147 j)';
      if (offset === 4) return 'Fin période indicative (J+4 · 151 j)';
      return `Rappel agnelage (J${offset > 0 ? `+${offset}` : offset})`;
    };

    for (const ewe of livingAnimals) {
      if (ewe.sexe !== 'femelle' || !ewe.est_gestante || !ewe.date_agnelage_prevue) continue;
      const eweTag = getAnimalDisplayTag(ewe);
      const lotLabel = animalLotNameMap.get(ewe.id) || 'Réserve';
      const originLabel =
        ewe.gestation_mode === 'saillie_connue' ? 'Date connue' : 'Date estimée';

      const due = new Date(`${ewe.date_agnelage_prevue}T08:30:00`);
      if (isNaN(due.getTime())) continue;
      const diffDays = Math.floor((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const isPastLateWindow = diffDays < -4;

      // Échéance principale (Jour J ou dépassement > J+4)
      let mainStatus: Reminder['status'] = 'waiting';
      if (diffDays < 0) mainStatus = 'overdue';
      else if (diffDays <= 7) mainStatus = 'urgent';

      const mainTitle = isPastLateWindow
        ? `⚠️ Dépassement agnelage (+${Math.abs(diffDays)} j, contrôle vétérinaire conseillé) — Brebis ${eweTag} · ${lotLabel} (${originLabel})`
        : `Agnelage prévu — Brebis ${eweTag} · ${lotLabel} (${originLabel})`;

      tempReminders.push({
        id: `gestation-${ewe.id}-${ewe.date_agnelage_prevue}`,
        animal_id: ewe.id,
        type: 'GESTATION',
        title: mainTitle,
        dueDate: due.toISOString(),
        status: mainStatus,
        joursRestants: diffDays
      });

      // Jalons configurables (J-15, J-7, J-3, J+4) : ne jamais générer de jalons historiques déjà passés
      for (const offset of milestonesConfig) {
        if (offset === 0) continue;
        const mDue = new Date(due.getTime() + offset * 24 * 60 * 60 * 1000);
        // Ne pas générer un jalon déjà dépassé dans le passé (anti-rafale pour enregistrement tardif)
        if (mDue.getTime() <= now.getTime()) continue;
        const preId = `gestation-${ewe.id}-m${offset}-${ewe.date_agnelage_prevue}`;
        if (overrideMap.get(preId)?.deleted) continue;

        const mDays = Math.floor((mDue.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        tempReminders.push({
          id: preId,
          animal_id: ewe.id,
          type: 'GESTATION',
          title: `${milestoneLabel(offset)} — Brebis ${eweTag} · ${lotLabel} (${originLabel})`,
          dueDate: mDue.toISOString(),
          status: mDays <= 3 ? 'urgent' : 'waiting',
          joursRestants: mDays,
          isAdvanceReminder: offset < 0
        });
      }
    }

    // 8. Alertes rupture de stock alimentaire (seuil configurable, 7 jours par défaut, sans doublon)
    for (const product of allFeedProducts) {
      if (product.archive) continue;
      const autonomy = computeFeedAutonomy({
        product,
        batches: allFeedBatches,
        movements: allFeedMovements
      });
      if (!autonomy.alerteRupture && !autonomy.niveau) continue;
      const stockReminderId = `stock-low-${product.id}-${autonomy.niveau}`;
      if (overrideMap.get(stockReminderId)?.deleted) continue;
      const dueIso = autonomy.dateRupturePrevue
        ? new Date(`${autonomy.dateRupturePrevue}T08:00:00`).toISOString()
        : now.toISOString();
      tempReminders.push({
        id: stockReminderId,
        animal_id: `stock:${product.id}`,
        type: 'STOCK',
        title: autonomy.message,
        dueDate: dueIso,
        status: autonomy.soldeActuel <= 0 ? 'overdue' : autonomy.niveau === 'anticipation' ? 'waiting' : 'urgent',
        joursRestants: autonomy.joursAutonomie ?? 0
      });
    }

    // Trier par échéance réelle (les plus urgents / en retard d'abord)
    tempReminders.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
    return tempReminders;
}
