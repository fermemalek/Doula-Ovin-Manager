// src/RemindersView.tsx
import { useState, useEffect, useCallback } from 'react';
import { db, type ReminderOverride } from './db';

interface Reminder {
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

const toLocalDatetimeInput = (iso: string): string => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const RemindersView = () => {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [selectedReminder, setSelectedReminder] = useState<Reminder | null>(null);
  const [editDate, setEditDate] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const generateReminders = useCallback(async () => {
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
          const dateP30 = ov?.custom_due_date ? new Date(ov.custom_due_date) : defaultDateP30;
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
          const dateP90 = ov?.custom_due_date ? new Date(ov.custom_due_date) : defaultDateP90;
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
      const due = new Date(`${rec.date_rappel}T00:00:00`);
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
    setReminders(tempReminders);
  }, []);

  useEffect(() => {
    generateReminders();
  }, [generateReminders]);

  const openReminder = (reminder: Reminder) => {
    setSelectedReminder(reminder);
    setModalError(null);
    if (reminder.type === 'T+35h') {
      setEditDate(toLocalDatetimeInput(reminder.dueDate));
    } else if (reminder.type === 'VET') {
      const d = new Date(reminder.dueDate);
      const pad = (n: number) => String(n).padStart(2, '0');
      setEditDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
    } else {
      setEditDate(new Date(reminder.dueDate).toISOString().split('T')[0]);
    }
  };

  const handleModifyReminder = async () => {
    if (!selectedReminder || !editDate) return;
    setModalError(null);

    if (selectedReminder.type === 'VET' && selectedReminder.healthRecordId) {
      if (selectedReminder.minVetDate && editDate <= selectedReminder.minVetDate) {
        setModalError("La date de rappel doit être postérieure à la date d'intervention.");
        return;
      }
      await db.health_records.update(selectedReminder.healthRecordId, {
        date_rappel: editDate
      });
      setSelectedReminder(null);
      await generateReminders();
      return;
    }

    const newDueDate = new Date(editDate);
    if (isNaN(newDueDate.getTime())) return;

    await db.reminder_overrides.put({
      id: selectedReminder.id,
      animal_id: selectedReminder.animal_id,
      custom_due_date: newDueDate.toISOString(),
      deleted: false
    });

    setSelectedReminder(null);
    await generateReminders();
  };

  const handleDeleteOrCloseReminder = async () => {
    if (!selectedReminder) return;

    if (selectedReminder.type === 'VET' && selectedReminder.healthRecordId) {
      await db.health_records.update(selectedReminder.healthRecordId, {
        rappel_clos: true,
        rappel_clos_date: new Date().toISOString().split('T')[0]
      });
      setSelectedReminder(null);
      await generateReminders();
      return;
    }

    await db.reminder_overrides.put({
      id: selectedReminder.id,
      animal_id: selectedReminder.animal_id,
      deleted: true
    });

    setSelectedReminder(null);
    await generateReminders();
  };

  const getStatusStyle = (status: Reminder['status']) => {
    switch (status) {
      case 'overdue':
        return 'bg-red-100 border-red-400 text-red-800';
      case 'urgent':
        return 'bg-orange-100 border-orange-400 text-orange-800';
      default:
        return 'bg-white border-gray-200 text-gray-700';
    }
  };

  const getStatusText = (r: Reminder) => {
    if (r.type === 'T+35h' && r.heuresRestantes !== undefined) {
      if (r.heuresRestantes < 0) return `EN RETARD (${Math.abs(r.heuresRestantes)} h)`;
      if (r.heuresRestantes === 0) return 'Maintenant !';
      return `Urgent (Dans ${r.heuresRestantes} h)`;
    }
    if (r.status === 'overdue') return `EN RETARD (${Math.abs(r.joursRestants)}j)`;
    if (r.joursRestants === 0) return "Aujourd'hui";
    if (r.status === 'urgent') return `Urgent (Dans ${r.joursRestants}j)`;
    return `À faire (Dans ${r.joursRestants}j)`;
  };

  const formatDueDate = (r: Reminder) => {
    const d = new Date(r.dueDate);
    if (r.type === 'T+35h') {
      const datePart = d.toLocaleDateString('fr-FR');
      const timePart = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      return `${datePart} à ${timePart}`;
    }
    return d.toLocaleDateString('fr-FR');
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-white border-b border-gray-200 p-4 pl-14 sticky top-0 z-10">
        <h1 className="text-xl font-bold text-gray-800">Mes Rappels</h1>
        <p className="text-sm text-gray-500">
          {reminders.length} tâche{reminders.length > 1 ? 's' : ''} programmée{reminders.length > 1 ? 's' : ''}
        </p>
      </header>

      <div className="p-4 space-y-3">
        {reminders.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-20 text-gray-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
            <p className="font-bold">Aucun rappel</p>
            <p className="text-sm">Tout est à jour !</p>
          </div>
        ) : (
          reminders.map(r => (
            <div
              key={r.id}
              onClick={() => openReminder(r)}
              className={`p-4 rounded-xl border-l-4 shadow-sm cursor-pointer active:bg-gray-50 transition-colors ${getStatusStyle(r.status)}`}
            >
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-sm">{r.title}</p>
                  <p className="text-xs mt-1 opacity-80">{getStatusText(r)}</p>
                </div>
                <span
                  className={`text-xs font-bold px-2 py-1 rounded flex-shrink-0 ${
                    r.type === 'VET' ? 'bg-emerald-700 text-white' : 'bg-white/60'
                  }`}
                >
                  {r.type === 'VET' ? 'Vétérinaire' : r.type}
                </span>
              </div>
              <p className="text-xs font-semibold mt-2 opacity-75">
                Échéance : {formatDueDate(r)}
              </p>
            </div>
          ))
        )}
      </div>

      {/* PANNEAU D'ACTION MODIFIER / SOLDER / SUPPRIMER */}
      {selectedReminder && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelectedReminder(null)}></div>
          <div className="relative bg-white rounded-t-3xl p-6 shadow-2xl">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4"></div>

            <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">{selectedReminder.title}</h2>
            <p className="text-center text-sm text-gray-500 mb-4">
              Type : {selectedReminder.type === 'VET' ? 'Rappel Vétérinaire' : selectedReminder.type}
            </p>

            {modalError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl mb-4">
                {modalError}
              </div>
            )}

            <div className="mb-4">
              <label className="block text-sm font-bold text-gray-700 mb-2">
                {selectedReminder.type === 'T+35h'
                  ? "Reporter la date et l'heure à :"
                  : "Reporter l'échéance à :"}
              </label>
              <input
                type={selectedReminder.type === 'T+35h' ? 'datetime-local' : 'date'}
                value={editDate}
                onChange={e => setEditDate(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleModifyReminder}
                className="w-full bg-[#2C5E43] text-white font-bold py-3 rounded-xl hover:bg-[#245035] transition-colors flex items-center justify-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                Valider le report
              </button>

              <button
                type="button"
                onClick={handleDeleteOrCloseReminder}
                className={`w-full font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 ${
                  selectedReminder.type === 'VET'
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-red-50 text-red-600 hover:bg-red-100'
                }`}
              >
                {selectedReminder.type === 'VET' ? (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    Marquer comme fait (solder le rappel)
                  </>
                ) : (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    Supprimer ce rappel
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
