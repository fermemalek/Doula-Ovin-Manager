import { uiText } from '../utils/uiText';
// src/tasks/FarmTaskModal.tsx
import React, { useState, useMemo } from 'react';
import { X, Bell, Trash2 } from 'lucide-react';
import type { FarmTask, RepetitionType, TaskCategory } from '../db';
import { computeNextOccurrence } from './taskScheduler';

interface FarmTaskModalProps {
  initial?: Partial<FarmTask> | null;
  onSave: (task: Omit<FarmTask, 'id' | 'date_creation'>, existingId?: number) => Promise<void>;
  onDelete?: (id: number) => Promise<void>;
  onClose: () => void;
}

const toLocalDatetime = (iso?: string): string => {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const FarmTaskModal: React.FC<FarmTaskModalProps> = ({
  initial,
  onSave,
  onDelete,
  onClose
}) => {
  const [titre, setTitre] = useState(initial?.titre || '');
  const [categorie, setCategorie] = useState<TaskCategory>(initial?.categorie || 'nettoyage');
  const [echeanceLocal, setEcheanceLocal] = useState(
    toLocalDatetime(initial?.prochaine_echeance)
  );
  const [repetitionType, setRepetitionType] = useState<RepetitionType>(
    initial?.repetition_type || 'mensuel'
  );
  const [repetitionValeur, setRepetitionValeur] = useState<string>(
    String(initial?.repetition_valeur || 15)
  );
  const [rappelAnticipe, setRappelAnticipe] = useState<string>(
    String(initial?.rappel_anticipe_heures ?? 24)
  );
  const [notificationSonore, setNotificationSonore] = useState<boolean>(
    initial?.notification_sonore !== false
  );
  const [responsable, setResponsable] = useState(initial?.responsable || 'Exécutant');
  const [notes, setNotes] = useState(initial?.notes || '');

  const needsCustomValue =
    repetitionType === 'intervalle_jours' ||
    repetitionType === 'intervalle_heures' ||
    repetitionType === 'intervalle_mois';

  const nextPreview = useMemo(() => {
    if (!echeanceLocal) return null;
    const base = new Date(echeanceLocal);
    if (isNaN(base.getTime())) return null;
    const nextIso = computeNextOccurrence(
      base.toISOString(),
      repetitionType,
      parseInt(repetitionValeur, 10) || 1,
      base.getDate()
    );
    if (!nextIso) return null;
    const nd = new Date(nextIso);
    return `${nd.toLocaleDateString('fr-FR')} à ${nd.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit'
    })}`;
  }, [echeanceLocal, repetitionType, repetitionValeur]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titre.trim() || !echeanceLocal) return;
    const due = new Date(echeanceLocal);
    if (isNaN(due.getTime())) return;

    await onSave(
      {
        titre: titre.trim(),
        categorie,
        prochaine_echeance: due.toISOString(),
        jour_ancrage: due.getDate(),
        repetition_type: repetitionType,
        repetition_valeur: needsCustomValue
          ? Math.max(1, parseInt(repetitionValeur, 10) || 1)
          : undefined,
        rappel_anticipe_heures: Math.max(0, parseInt(rappelAnticipe, 10) || 0),
        notification_sonore: notificationSonore,
        responsable: responsable.trim() || 'Exécutant',
        notes: notes.trim() || undefined,
        actif: true
      },
      initial?.id
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="relative bg-white rounded-t-3xl p-5 shadow-2xl max-h-[92vh] flex flex-col space-y-4"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="text-base font-extrabold text-slate-800">
            {initial?.id ? uiText('Modifier la tâche') : uiText('Nouvelle tâche de la ferme')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto space-y-3 pr-1 flex-1">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              {uiText("Nom de la tâche *")}
            </label>
            <input
              type="text"
              required
              value={titre}
              onChange={e => setTitre(e.target.value)}
              placeholder={uiText("Ex: Nettoyage de la bergerie")}
              className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{uiText("Catégorie")}</label>
              <select
                value={categorie}
                onChange={e => setCategorie(e.target.value as TaskCategory)}
                className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              >
                <option value="alimentation">{uiText("Alimentation")}</option>
                <option value="eau">{uiText("Abreuvoirs / Eau")}</option>
                <option value="observation">{uiText("Observation troupeau")}</option>
                <option value="nettoyage">{uiText("Nettoyage")}</option>
                <option value="sanitaire">{uiText("Désinfection / Sanitaire")}</option>
                <option value="pesee">{uiText("Pesée de contrôle")}</option>
                <option value="materiel">{uiText("Entretien matériel")}</option>
                <option value="autre">{uiText("Autre")}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {uiText("Date et heure d'échéance *")}
              </label>
              <input
                type="datetime-local"
                required
                value={echeanceLocal}
                onChange={e => setEcheanceLocal(e.target.value)}
                className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{uiText("Répétition")}</label>
              <select
                value={repetitionType}
                onChange={e => setRepetitionType(e.target.value as RepetitionType)}
                className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              >
                <option value="unique">{uiText("Une seule fois")}</option>
                <option value="quotidien">{uiText("Quotidienne (chaque jour)")}</option>
                <option value="hebdomadaire">{uiText("Hebdomadaire (chaque semaine)")}</option>
                <option value="mensuel">{uiText("Mensuelle (chaque mois)")}</option>
                <option value="annuel">{uiText("Annuelle (chaque année)")}</option>
                <option value="intervalle_jours">{uiText("Tous les X jours")}</option>
                <option value="intervalle_heures">{uiText("Toutes les X heures")}</option>
                <option value="intervalle_mois">{uiText("Tous les X mois")}</option>
              </select>
            </div>

            {needsCustomValue ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Intervalle (X)")}
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={repetitionValeur}
                  onChange={e => setRepetitionValeur(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Rappel anticipé (heures avant)")}
                </label>
                <input
                  type="number"
                  min="0"
                  value={rappelAnticipe}
                  onChange={e => setRappelAnticipe(e.target.value)}
                  placeholder={uiText("Ex: 24")}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>
            )}
          </div>

          {needsCustomValue && (
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {uiText("Rappel anticipé (heures avant)")}
              </label>
              <input
                type="number"
                min="0"
                value={rappelAnticipe}
                onChange={e => setRappelAnticipe(e.target.value)}
                placeholder={uiText("Ex: 24")}
                className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          )}

          {nextPreview && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-xs text-emerald-800">
              {uiText("Prochaine échéance après réalisation :")} <strong>{nextPreview}</strong>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{uiText("Responsable")}</label>
              <input
                type="text"
                value={responsable}
                onChange={e => setResponsable(e.target.value)}
                placeholder={uiText("Ex: Exécutant")}
                className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 w-full">
                <input
                  type="checkbox"
                  checked={notificationSonore}
                  onChange={e => setNotificationSonore(e.target.checked)}
                  className="w-4 h-4 text-[#2C5E43] rounded"
                />
                <Bell className="w-4 h-4 text-[#2C5E43]" />
                <span>{uiText("Notification sonore")}</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">{uiText("Notes")}</label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder={uiText("Consignes particulières...")}
              className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
            />
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          {initial?.id && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(initial.id!)}
              className="px-3.5 py-3 rounded-xl bg-red-50 text-red-600 font-bold text-sm hover:bg-red-100"
              aria-label={uiText("Supprimer")}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm"
          >
            {uiText("Annuler")}
          </button>
          <button
            type="submit"
            className="flex-1 py-3 rounded-xl bg-[#2C5E43] text-white font-bold text-sm hover:bg-[#245035]"
          >
            {uiText("Enregistrer")}
          </button>
        </div>
      </form>
    </div>
  );
};
