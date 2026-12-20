import { uiText } from '../utils/uiText';
// src/components/GestationOutcomeModal.tsx
import React, { useState } from 'react';
import type { Animal, IssueGestationType } from '../db';
import { getAnimalDisplayTag } from '../utils/earTag';
import { getTodayLocalYmd } from '../utils/gestation';
import { declareGestationOutcomeAtomic } from '../utils/gestationOutcomes';

interface GestationOutcomeModalProps {
  ewe: Animal;
  onClose: () => void;
  onSaved: () => void;
  onRedirectToBirth?: (motherId: string) => void;
}

export const GestationOutcomeModal: React.FC<GestationOutcomeModalProps> = ({
  ewe,
  onClose,
  onSaved,
  onRedirectToBirth
}) => {
  const today = getTodayLocalYmd();
  const [typeIssue, setTypeIssue] = useState<IssueGestationType>('avortement');
  const [dateEvenement, setDateEvenement] = useState(today);
  const [nombreFoetus, setNombreFoetus] = useState('');
  const [symptomes, setSymptomes] = useState('');
  const [causeStatut, setCauseStatut] = useState<'inconnue' | 'suspectee' | 'confirmee'>('inconnue');
  const [causeDetail, setCauseDetail] = useState('');
  const [veterinaire, setVeterinaire] = useState('');
  const [traitements, setTraitements] = useState('');
  const [medicaments, setMedicaments] = useState('');
  const [coutDzd, setCoutDzd] = useState('');
  const [prochainControle, setProchainControle] = useState('');
  const [observations, setObservations] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (typeIssue === 'mise_bas_normale' || typeIssue === 'naissance_mixte') {
      onClose();
      onRedirectToBirth?.(ewe.id);
      return;
    }

    setSaving(true);
    try {
      const res = await declareGestationOutcomeAtomic({
        animalId: ewe.id,
        typeIssue,
        statutConfirmation: typeIssue === 'suspicion_perte' ? 'suspecte' : 'confirme',
        dateEvenement,
        nombreFoetusPerdus: nombreFoetus ? parseInt(nombreFoetus, 10) : undefined,
        symptomes: symptomes || undefined,
        causeStatut,
        causeDetail: causeDetail || undefined,
        veterinaire: veterinaire || undefined,
        traitements: traitements || undefined,
        medicaments: medicaments || undefined,
        coutDzd: coutDzd ? parseFloat(coutDzd) : undefined,
        prochainControle: prochainControle || undefined,
        observations: observations || undefined
      });
      alert(
        res.gestationClosed
          ? 'Issue de gestation enregistrée. La gestation a été clôturée et les rappels futurs annulés.'
          : 'Suspicion enregistrée. La gestation reste ouverte en attente de confirmation.'
      );
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err?.message || "Erreur lors de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose}></div>
      <form
        onSubmit={handleSubmit}
        className="relative bg-white rounded-t-3xl p-5 shadow-2xl max-h-[90vh] flex flex-col"
      >
        <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-3 flex-shrink-0"></div>
        <div className="flex justify-between items-center mb-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-800">
              {uiText("Déclarer une issue de gestation")}
            </h2>
            <p className="text-xs text-slate-500">{uiText("Brebis")} {getAnimalDisplayTag(ewe)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg"
          >
            {uiText("Fermer")}
          </button>
        </div>

        <div className="overflow-y-auto flex-1 space-y-3 pr-1 pb-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">{uiText("Situation *")}</label>
            <select
              value={typeIssue}
              onChange={e => setTypeIssue(e.target.value as IssueGestationType)}
              className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-bold bg-white"
            >
              <option value="mise_bas_normale">{uiText("1. Mise bas normale (ouvrir Nouvelle Naissance)")}</option>
              <option value="avortement">{uiText("2. Avortement (perte confirmée)")}</option>
              <option value="perte_embryonnaire">{uiText("3. Perte embryonnaire constatée")}</option>
              <option value="mort_ne">{uiText("4. Mort-né (sans entrée en stock)")}</option>
              <option value="naissance_mixte">{uiText("5. Naissance mixte (vivants + mort-nés)")}</option>
              <option value="diagnostic_errone">{uiText("6. Diagnostic de gestation erroné")}</option>
              <option value="deces_mere">{uiText("7. Décès de la mère gestante")}</option>
              <option value="vente_mere">{uiText("8. Vente de la brebis gestante")}</option>
              <option value="issue_inconnue">{uiText("9. Issue inconnue (dossier à clarifier)")}</option>
              <option value="suspicion_perte">{uiText("10. Suspicion de perte (garde gestation ouverte)")}</option>
            </select>
          </div>

          {typeIssue !== 'mise_bas_normale' && typeIssue !== 'naissance_mixte' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">{uiText("Date événement *")}</label>
                  <input
                    type="date"
                    required
                    max={today}
                    value={dateEvenement}
                    onChange={e => setDateEvenement(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">{uiText("Nb fœtus perdus")}</label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={nombreFoetus}
                    onChange={e => setNombreFoetus(e.target.value)}
                    placeholder={uiText("Si connu")}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">{uiText("Statut de la cause")}</label>
                  <select
                    value={causeStatut}
                    onChange={e => setCauseStatut(e.target.value as any)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs font-bold bg-white"
                  >
                    <option value="inconnue">{uiText("Cause inconnue")}</option>
                    <option value="suspectee">{uiText("Cause suspectée")}</option>
                    <option value="confirmee">{uiText("Cause confirmée")}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">{uiText("Vétérinaire")}</label>
                  <input
                    type="text"
                    value={veterinaire}
                    onChange={e => setVeterinaire(e.target.value)}
                    placeholder={uiText("Nom du vétérinaire")}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs"
                  />
                </div>
              </div>

              <input
                type="text"
                value={causeDetail}
                onChange={e => setCauseDetail(e.target.value)}
                placeholder={uiText("Détail de la cause (si connue ou suspectée)")}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs"
              />
              <input
                type="text"
                value={symptomes}
                onChange={e => setSymptomes(e.target.value)}
                placeholder={uiText("Symptômes observés (optionnel)")}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={medicaments}
                  onChange={e => setMedicaments(e.target.value)}
                  placeholder={uiText("Médicaments administrés")}
                  className="w-full border border-gray-300 rounded-lg p-2 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  value={coutDzd}
                  onChange={e => setCoutDzd(e.target.value)}
                  placeholder={uiText("Coût engagé (DZD)")}
                  className="w-full border border-gray-300 rounded-lg p-2 text-xs"
                />
              </div>
              <input
                type="text"
                value={traitements}
                onChange={e => setTraitements(e.target.value)}
                placeholder={uiText("Traitements / analyses demandées")}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs"
              />
              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  {uiText("Prochain contrôle vétérinaire (rappel auto)")}
                </label>
                <input
                  type="date"
                  value={prochainControle}
                  onChange={e => setProchainControle(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2 text-xs font-bold"
                />
              </div>
              <textarea
                rows={2}
                value={observations}
                onChange={e => setObservations(e.target.value)}
                placeholder={uiText("Observations et évolution...")}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs"
              />
            </>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full bg-rose-700 hover:bg-rose-800 disabled:bg-gray-300 text-white font-bold py-3 rounded-xl flex-shrink-0"
        >
          {typeIssue === 'mise_bas_normale' || typeIssue === 'naissance_mixte'
            ? 'Ouvrir Nouvelle Naissance'
            : saving
            ? 'Enregistrement...'
            : "Enregistrer l'issue de gestation"}
        </button>
      </form>
    </div>
  );
};
