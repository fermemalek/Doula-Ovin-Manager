import { uiText } from './utils/uiText';
import { useLanguage } from './context/LanguageContext';
// src/RemindersView.tsx
import { useState, useEffect, useCallback } from 'react';
import { readReminders, type Reminder } from './reminderEngine';
import { AlarmControls } from './AlarmControls';
import { db } from './db';
import { completeFarmTaskAtomic, completeFeedingTaskAtomic } from './tasks/taskScheduler';

const toLocalDatetimeInput = (iso: string): string => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

interface RemindersViewProps {
  onOpenGrowthForAnimal?: (animalId: string, targetPesee: 'P30' | 'P90') => void;
  onOpenBirthForMother?: (motherId: string) => void;
  onOpenFeedStock?: () => void;
}

export const RemindersView = ({ onOpenGrowthForAnimal, onOpenBirthForMother, onOpenFeedStock }: RemindersViewProps) => {
  const isAr = useLanguage().language === 'ar';
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [selectedReminder, setSelectedReminder] = useState<Reminder | null>(null);
  const [editDate, setEditDate] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const generateReminders = useCallback(async () => {
    setReminders(await readReminders());
  }, []);

  useEffect(() => {
    generateReminders();
  }, [generateReminders]);

  const openReminder = (reminder: Reminder) => {
    setSelectedReminder(reminder);
    setModalError(null);
    if (reminder.type === 'T+35h' || reminder.type === 'FEED' || reminder.type === 'FARM') {
      setEditDate(toLocalDatetimeInput(reminder.dueDate));
    } else if (reminder.type === 'VET' || reminder.type === 'GESTATION') {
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

    if (selectedReminder.type === 'FARM' && selectedReminder.farmTaskId) {
      const newDue = new Date(editDate);
      if (isNaN(newDue.getTime())) return;
      await db.farm_tasks.update(selectedReminder.farmTaskId, {
        prochaine_echeance: newDue.toISOString()
      });
      await db.task_logs.add({
        task_key: selectedReminder.id,
        source: 'farm_task',
        source_id: selectedReminder.farmTaskId,
        titre: selectedReminder.title,
        date_prevue: selectedReminder.dueDate,
        date_action: new Date().toISOString(),
        statut: 'reporte',
        nouvelle_date: newDue.toISOString()
      });
      setSelectedReminder(null);
      await generateReminders();
      return;
    }

    if (selectedReminder.type === 'FEED' && selectedReminder.feedTaskKey && selectedReminder.feedPlanId) {
      const newDue = new Date(editDate);
      if (isNaN(newDue.getTime())) return;
      await db.task_logs.add({
        task_key: selectedReminder.feedTaskKey,
        source: 'feeding',
        source_id: selectedReminder.feedPlanId,
        titre: selectedReminder.title,
        date_prevue: selectedReminder.dueDate,
        date_action: new Date().toISOString(),
        statut: 'reporte',
        nouvelle_date: newDue.toISOString()
      });
      setSelectedReminder(null);
      await generateReminders();
      return;
    }

    if (selectedReminder.type === 'GESTATION' && !selectedReminder.isAdvanceReminder) {
      await db.animals.update(selectedReminder.animal_id, {
        date_agnelage_prevue: editDate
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

    if (selectedReminder.type === 'FEED' && selectedReminder.feedTaskKey && selectedReminder.feedPlanId) {
      if (selectedReminder.blockedByStep1) {
        setModalError(isAr ? "أكّد توزيع العلف الأول قبل الثاني." : "Confirmez d'abord le 1ᵉʳ aliment avant de valider le 2ᵉ.");
        return;
      }
      const saved = await completeFeedingTaskAtomic(
        selectedReminder.feedTaskKey,
        selectedReminder.feedPlanId,
        selectedReminder.title,
        selectedReminder.dueDate,
        false,
        selectedReminder.feedDetailTotal,
        selectedReminder.feedDetailParAnimal,
        false,
        selectedReminder.feedRecipientIds
      );
      if (!saved) alert(isAr ? 'لم تُسجّل الوجبة. راجع الحيوانات والوقت بعد تحديث التذكيرات.' : 'Repas non enregistré. Vérifiez les animaux et l’horaire après actualisation des rappels.');
      setSelectedReminder(null);
      await generateReminders();
      return;
    }

    // Pré-rappel anticipé (Tâche ferme ou Gestation J-7) : acquitter UNIQUEMENT le pré-rappel !
    if ((selectedReminder.type === 'FARM' || selectedReminder.type === 'GESTATION') && selectedReminder.isAdvanceReminder) {
      await db.reminder_overrides.put({
        id: selectedReminder.id,
        animal_id: selectedReminder.animal_id,
        deleted: true
      });
      setSelectedReminder(null);
      await generateReminders();
      return;
    }

    if (selectedReminder.type === 'GESTATION') {
      await db.animals.update(selectedReminder.animal_id, {
        est_gestante: false,
        mois_gestation: undefined,
        date_constat_gestation: undefined,
        date_agnelage_prevue: undefined
      });
      setSelectedReminder(null);
      await generateReminders();
      return;
    }

    if (selectedReminder.type === 'FARM' && selectedReminder.farmTaskId) {
      await completeFarmTaskAtomic(selectedReminder.farmTaskId, selectedReminder.dueDate);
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

  const reminderTitle = (r: Reminder) => {
    if (!isAr) return r.title;
    if (r.type === 'P30' || r.type === 'P90') return r.title.replace(/^Pesée /, 'وزن ');
    if (r.type === 'T+35h') return r.title.replace(/^Contrôle /, 'مراقبة ');
    if (r.type === 'VET') return r.title.replace(/^Rappel /, 'تذكير ');
    return r.title;
  };
  const getStatusText = (r: Reminder) => {
    if (isAr) {
      const hours = r.heuresRestantes;
      if (['T+35h','FEED','FARM'].includes(r.type) && hours !== undefined && Math.abs(hours) < 48)
        return hours < 0 ? `متأخر بمقدار ${-hours} ساعة` : hours === 0 ? 'الآن' : `بعد ${hours} ساعة`;
      if (r.status === 'overdue') return `متأخر بمقدار ${Math.abs(r.joursRestants)} يوم`;
      if (!r.joursRestants) return 'اليوم';
      return `${r.status === 'urgent' ? 'عاجل' : 'مطلوب'} خلال ${r.joursRestants} يوم`;
    }
    if ((r.type === 'T+35h' || r.type === 'FEED' || r.type === 'FARM') && r.heuresRestantes !== undefined && Math.abs(r.heuresRestantes) < 48) {
      if (r.heuresRestantes < 0) return `EN RETARD (${Math.abs(r.heuresRestantes)} h)`;
      if (r.heuresRestantes === 0) return 'Maintenant !';
      return `Dans ${r.heuresRestantes} h`;
    }
    if (r.status === 'overdue') return `EN RETARD (${Math.abs(r.joursRestants)}j)`;
    if (r.joursRestants === 0) return "Aujourd'hui";
    if (r.status === 'urgent') return `Urgent (Dans ${r.joursRestants}j)`;
    return `À faire (Dans ${r.joursRestants}j)`;
  };

  const formatDueDate = (r: Reminder) => {
    const d = new Date(r.dueDate);
    if (r.type === 'T+35h' || r.type === 'FEED' || r.type === 'FARM') {
      const datePart = d.toLocaleDateString('fr-FR');
      const timePart = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      return isAr ? `${datePart}، ${timePart}` : `${datePart} à ${timePart}`;
    }
    return d.toLocaleDateString('fr-FR');
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-white border-b border-gray-200 p-4 ps-14 sticky top-0 z-10">
        <h1 className="text-xl font-bold text-gray-800">{uiText("Mes Rappels")}</h1>
        <p className="text-sm text-gray-500">
          {reminders.length} {uiText("tâche")}{!isAr && reminders.length > 1 ? 's' : ''} {uiText("programmée")}{!isAr && reminders.length > 1 ? 's' : ''}
        </p>
      </header>
      <AlarmControls />

      <div className="p-4 space-y-3">
        {reminders.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-20 text-gray-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
            <p className="font-bold">{uiText("Aucun rappel")}</p>
            <p className="text-sm">{uiText("Tout est à jour !")}</p>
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
                  <p className="font-bold text-sm">{reminderTitle(r)}</p>
                  <p className="text-xs mt-1 opacity-80">{getStatusText(r)}</p>
                </div>
                <span
                  className={`text-xs font-bold px-2 py-1 rounded flex-shrink-0 ${
                    r.type === 'VET'
                      ? 'bg-emerald-700 text-white'
                      : r.type === 'FEED'
                      ? 'bg-amber-600 text-white'
                      : r.type === 'GESTATION'
                      ? 'bg-pink-600 text-white'
                      : r.type === 'FARM'
                      ? 'bg-indigo-700 text-white'
                      : r.type === 'STOCK'
                      ? 'bg-rose-700 text-white'
                      : 'bg-white/60'
                  }`}
                >
                  {r.type === 'VET'
                    ? uiText('Vétérinaire')
                    : r.type === 'FEED'
                    ? 'Nourrissage'
                    : r.type === 'GESTATION'
                    ? r.isAdvanceReminder
                      ? uiText('Pré-rappel')
                      : 'Gestation'
                    : r.type === 'FARM'
                    ? r.isAdvanceReminder
                      ? uiText('Pré-rappel')
                      : 'Tâche ferme'
                    : r.type === 'STOCK'
                    ? 'Stock aliment'
                    : r.type}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-2">
                <p className="text-xs font-semibold opacity-75">
                  {uiText("Échéance :")} {formatDueDate(r)}
                </p>
                {(r.type === 'P30' || r.type === 'P90') && onOpenGrowthForAnimal && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onOpenGrowthForAnimal(r.animal_id, r.type as 'P30' | 'P90');
                    }}
                    className="bg-[#2C5E43] text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-[#245035] active:scale-95 transition-all flex-shrink-0"
                  >
                    {uiText("Saisir la pesée")}
                  </button>
                )}
                {r.type === 'STOCK' && onOpenFeedStock && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onOpenFeedStock();
                    }}
                    className="bg-rose-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-rose-800 active:scale-95 transition-all flex-shrink-0"
                  >
                    {uiText("Ouvrir Stocks")}
                  </button>
                )}
                {r.type === 'GESTATION' && onOpenBirthForMother && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onOpenBirthForMother(r.animal_id);
                    }}
                    className="bg-pink-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-pink-700 active:scale-95 transition-all flex-shrink-0"
                  >
                    {uiText("Déclarer la naissance")}
                  </button>
                )}
              </div>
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

            <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">{reminderTitle(selectedReminder)}</h2>
            {selectedReminder.feedRecipientIds && <p className="text-xs text-center break-words">{isAr ? 'الحيوانات' : 'Animaux'} · {selectedReminder.feedRecipientIds.join(' · ')}</p>}
            <p className="text-center text-sm text-gray-500 mb-4">
              {uiText("Type :")} {selectedReminder.type === 'VET' ? uiText('Rappel Vétérinaire') : selectedReminder.type}
            </p>

            {modalError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl mb-4">
                {modalError}
              </div>
            )}

            {!selectedReminder.isAdvanceReminder && (
              <div className="mb-4">
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  {selectedReminder.type === 'T+35h' || selectedReminder.type === 'FEED' || selectedReminder.type === 'FARM'
                    ? isAr ? "تأجيل الموعد إلى" : "Reporter la date et l'heure à :"
                    : isAr ? "تأجيل الاستحقاق إلى" : "Reporter l'échéance à :"}
                </label>
                <input
                  type={selectedReminder.type === 'T+35h' || selectedReminder.type === 'FEED' || selectedReminder.type === 'FARM' ? 'datetime-local' : 'date'}
                  value={editDate}
                  onChange={e => setEditDate(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>
            )}

            <div className="space-y-2">
              {(selectedReminder.type === 'P30' || selectedReminder.type === 'P90') && onOpenGrowthForAnimal && (
                <button
                  type="button"
                  onClick={() => {
                    const targetId = selectedReminder.animal_id;
                    const targetType = selectedReminder.type as 'P30' | 'P90';
                    setSelectedReminder(null);
                    onOpenGrowthForAnimal(targetId, targetType);
                  }}
                  className="w-full bg-emerald-700 text-white font-bold py-3 rounded-xl hover:bg-emerald-800 transition-colors flex items-center justify-center gap-2"
                >
                  {uiText("Saisir la pesée (")}{selectedReminder.type})
                </button>
              )}

              {selectedReminder.type === 'GESTATION' && onOpenBirthForMother && (
                <button
                  type="button"
                  onClick={() => {
                    const motherId = selectedReminder.animal_id;
                    setSelectedReminder(null);
                    onOpenBirthForMother(motherId);
                  }}
                  className="w-full bg-pink-600 text-white font-bold py-3 rounded-xl hover:bg-pink-700 transition-colors flex items-center justify-center gap-2"
                >
                  {isAr ? "تسجيل ولادة جديدة" : "Déclarer la naissance (Nouvelle naissance)"}
                </button>
              )}

              {!selectedReminder.isAdvanceReminder && (
                <button
                  type="button"
                  onClick={handleModifyReminder}
                  className="w-full bg-[#2C5E43] text-white font-bold py-3 rounded-xl hover:bg-[#245035] transition-colors flex items-center justify-center gap-2"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                  {isAr ? "تأكيد التأجيل" : "Valider le report"}
                </button>
              )}

              <button
                type="button"
                disabled={selectedReminder.blockedByStep1 === true}
                onClick={handleDeleteOrCloseReminder}
                className={`w-full font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${
                  selectedReminder.type === 'VET' || selectedReminder.type === 'FEED' || selectedReminder.type === 'FARM' || selectedReminder.type === 'GESTATION'
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-red-50 text-red-600 hover:bg-red-100'
                }`}
              >
                {selectedReminder.isAdvanceReminder ? (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    {uiText("Acquitter le pré-rappel (garder l'échéance ouverte)")}
                  </>
                ) : selectedReminder.type === 'GESTATION' ? (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    {uiText("Marquer agnelage effectué (clôturer gestation)")}
                  </>
                ) : selectedReminder.type === 'VET' || selectedReminder.type === 'FEED' || selectedReminder.type === 'FARM' ? (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    {isAr ? (selectedReminder.type === 'FEED' ? 'تأكيد توزيع العلف' : 'تأكيد الإنجاز') : 'Marquer comme fait'}
                  </>
                ) : (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    {uiText("Supprimer ce rappel")}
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
