import {db, type ReminderOverride} from './db';
export interface Reminder {
  id: string;
  animal_id: string;
  type: 'P30' | 'P90' | 'P0' | 'T+35h' | 'VET';
  title: string;
  dueDate: string;
  status: 'waiting' | 'urgent' | 'overdue' | 'done';
  joursRestants: number;
  heuresRestantes?: number;
  healthRecordId?: number;
  minVetDate?: string;
}

export async function readReminders() {
    const now = new Date();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [allAnimals, allPesees, allOverrides, allHealthRecords] = await Promise.all([
      db.animals.where('origine').equals('naissance').toArray(),
      db.pesees.toArray(),
      db.reminder_overrides.toArray(),
      db.health_records.toArray()
    ]);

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
              title: `Contrôle T+35h — ${animal.id}`,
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
            title: `Pesée P30 - ${animal.id}`,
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
            title: `Pesée P90 - ${animal.id}`,
            dueDate: dateP90.toISOString(),
            status,
            joursRestants: diffDays
          });
        }
      }
    }

    // 4. Rappels Vétérinaires ouverts (vaccins, injections, soins)
    for (const rec of allHealthRecords) {
      if (!rec.date_rappel || rec.rappel_clos || !rec.id) continue;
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
        title: `Rappel ${rec.produit} — ${rec.animal_id}`,
        dueDate: due.toISOString(),
        status,
        joursRestants: diffDays,
        healthRecordId: rec.id,
        minVetDate: rec.date_intervention
      });
    }

    // Trier par échéance réelle (les plus urgents / en retard d'abord)
    tempReminders.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
    return tempReminders;
}
