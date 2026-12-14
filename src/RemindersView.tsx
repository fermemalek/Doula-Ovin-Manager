// src/RemindersView.tsx
import { useState, useEffect } from 'react';
import { db } from './db';

interface Reminder {
  id: string;
  animal_id: string;
  type: 'P30' | 'P90' | 'P0' | 'T+35h';
  title: string;
  dueDate: string;
  status: 'waiting' | 'urgent' | 'overdue' | 'done';
  joursRestants: number;
}

export const RemindersView = () => {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [selectedReminder, setSelectedReminder] = useState<Reminder | null>(null);
  const [editDate, setEditDate] = useState('');

  useEffect(() => {
    const generateReminders = async () => {
      const today = new Date();
      today.setHours(0,0,0,0);
      
      const allAnimals = await db.animals.where('origine').equals('naissance').toArray();
      const allPesees = await db.pesees.toArray();
      const tempReminders: Reminder[] = [];

      for (const animal of allAnimals) {
        const birthDate = new Date(animal.date_naissance || animal.date_arrivee);
        const pesees = allPesees.filter(p => p.animal_id === animal.id);
        const hasP0 = pesees.some(p => p.type_pesee === 'P0');
        const hasP30 = pesees.some(p => p.type_pesee === 'P30');
        const hasP90 = pesees.some(p => p.type_pesee === 'P90');

        // Règle des 35 heures (Alerte Néonatale)
        if (hasP0) {
          const p0Date = new Date(pesees.find(p => p.type_pesee === 'P0')!.date_pesee);
          const deadline35h = new Date(p0Date.getTime() + 35 * 60 * 60 * 1000);
          if (deadline35h > today) {
            tempReminders.push({
              id: `${animal.id}-35h`, animal_id: animal.id, type: 'T+35h',
              title: `Vigoureux ${animal.id} (T+35h)`,
              dueDate: deadline35h.toISOString(),
              status: 'urgent',
              joursRestants: Math.ceil((deadline35h.getTime() - today.getTime()) / (1000*60*60*24))
            });
          }
        }

        // Règle P30
        if (hasP0 && !hasP30) {
          const dateP30 = new Date(birthDate.getTime() + 30 * 24 * 60 * 60 * 1000);
          const diffDays = Math.floor((dateP30.getTime() - today.getTime()) / (1000*60*60*24));
          
          let status: Reminder['status'] = 'waiting';
          if (diffDays < 0) status = 'overdue';
          else if (diffDays <= 2) status = 'urgent';

          tempReminders.push({
            id: `${animal.id}-P30`, animal_id: animal.id, type: 'P30',
            title: `Pesée P30 - ${animal.id}`,
            dueDate: dateP30.toISOString(),
            status,
            joursRestants: diffDays
          });
        }

        // Règle P90
        if (!hasP90) {
          const dateP90 = new Date(birthDate.getTime() + 90 * 24 * 60 * 60 * 1000);
          const diffDays = Math.floor((dateP90.getTime() - today.getTime()) / (1000*60*60*24));
          
          let status: Reminder['status'] = 'waiting';
          if (diffDays < 0) status = 'overdue';
          else if (diffDays <= 2) status = 'urgent';

          tempReminders.push({
            id: `${animal.id}-P90`, animal_id: animal.id, type: 'P90',
            title: `Pesée P90 - ${animal.id}`,
            dueDate: dateP90.toISOString(),
            status,
            joursRestants: diffDays
          });
        }
      }

      // Trier par urgence (les retards en premier)
      tempReminders.sort((a, b) => a.joursRestants - b.joursRestants);
      setReminders(tempReminders);
    };

    generateReminders();
  }, []);

  const openReminder = (reminder: Reminder) => {
    setSelectedReminder(reminder);
    // Formater la date pour l'input type="date"
    setEditDate(new Date(reminder.dueDate).toISOString().split('T')[0]);
  };

  const handleModifyReminder = () => {
    if (!selectedReminder || !editDate) return;
    const newDueDate = new Date(editDate);
    const today = new Date(); today.setHours(0,0,0,0);
    const diffDays = Math.floor((newDueDate.getTime() - today.getTime()) / (1000*60*60*24));
    
    let newStatus: Reminder['status'] = 'waiting';
    if (diffDays < 0) newStatus = 'overdue';
    else if (diffDays <= 2) newStatus = 'urgent';

    // Mettre à jour le rappel dans la liste affichée
    setReminders(reminders.map(r => 
      r.id === selectedReminder.id 
        ? { ...r, dueDate: newDueDate.toISOString(), joursRestants: diffDays, status: newStatus }
        : r
    ));
    setSelectedReminder(null);
  };

  const handleDeleteReminder = () => {
    if (!selectedReminder) return;
    // Retirer le rappel de la liste affichée
    setReminders(reminders.filter(r => r.id !== selectedReminder.id));
    setSelectedReminder(null);
  };

  const getStatusStyle = (status: Reminder['status']) => {
    switch(status) {
      case 'overdue': return 'bg-red-100 border-red-400 text-red-800';
      case 'urgent': return 'bg-orange-100 border-orange-400 text-orange-800';
      default: return 'bg-white border-gray-200 text-gray-700';
    }
  };

  const getStatusText = (r: Reminder) => {
    if (r.status === 'overdue') return `EN RETARD (${Math.abs(r.joursRestants)}j)`;
    if (r.status === 'urgent') return `Urgent (Dans ${r.joursRestants}j)`;
    return `À faire (Dans ${r.joursRestants}j)`;
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-white border-b border-gray-200 p-4 sticky top-0 z-10">
        <h1 className="text-xl font-bold text-gray-800">Mes Rappels</h1>
        <p className="text-sm text-gray-500">{reminders.length} tâche{reminders.length > 1 ? 's' : ''} programmée{reminders.length > 1 ? 's' : ''}</p>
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
            <div key={r.id} onClick={() => openReminder(r)} className={`p-4 rounded-xl border-l-4 shadow-sm cursor-pointer active:bg-gray-50 transition-colors ${getStatusStyle(r.status)}`}>
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-bold text-sm">{r.title}</p>
                  <p className="text-xs mt-1 opacity-80">{getStatusText(r)}</p>
                </div>
                <span className="text-xs font-bold bg-white/50 px-2 py-1 rounded">{r.type}</span>
              </div>
              <p className="text-[10px] mt-2 opacity-60">
                Échéance : {new Date(r.dueDate).toLocaleDateString('fr-FR')}
              </p>
            </div>
          ))
        )}
      </div>

      {/* PANNEAU D'ACTION MODIFIER / SUPPRIMER */}
      {selectedReminder && (
        <div className="absolute inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelectedReminder(null)}></div>
          <div className="relative bg-white rounded-t-3xl p-6 shadow-2xl">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4"></div>
            
            <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">{selectedReminder.title}</h2>
            <p className="text-center text-sm text-gray-500 mb-6">Type : {selectedReminder.type}</p>

            {/* Option Modifier (Reporter) */}
            <div className="mb-4">
              <label className="block text-sm font-bold text-gray-700 mb-2">Reporter l'échéance à :</label>
              <input 
                type="date" 
                value={editDate} 
                onChange={e => setEditDate(e.target.value)} 
                className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>

            <div className="space-y-2">
              <button 
                onClick={handleModifyReminder}
                className="w-full bg-[#2C5E43] text-white font-bold py-3 rounded-xl hover:bg-[#245035] transition-colors flex items-center justify-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                Valider le report
              </button>
              
              <button 
                onClick={handleDeleteReminder}
                className="w-full bg-red-50 text-red-600 font-bold py-3 rounded-xl hover:bg-red-100 transition-colors flex items-center justify-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                Supprimer ce rappel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
