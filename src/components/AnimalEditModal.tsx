import { uiText } from '../utils/uiText';
// src/components/AnimalEditModal.tsx
import React, { useState, useEffect } from 'react';
import { db, type Animal, type Lot, type Pesee, type HealthRecord, type IdentificationHistoryRecord, type HealthActionType } from '../db';
import { getAnimalDisplayTag } from '../utils/earTag';
import { recomputeLotMetrics, updateAnimalAndAssignLotAtomic, returnAnimalToStockAtomic } from '../utils/lotAssignment';
import { declareAnimalDeceased } from '../utils/animalLifecycle';
import { AnimalObservationsSection } from '../vet/AnimalObservationsSection';
import { GestationOutcomeModal } from './GestationOutcomeModal';
import { recordAdoptionOrNursingAtomic } from '../utils/adoption';
import { checkWithdrawalBeforeSale } from '../vet/vetProductsEngine';
import { validAnimalDate, evaluateGestationEligibility } from '../utils/gestation';
import {
  computeEweCareer,
  computeRamCareer,
  type EweCareerSummary,
  type RamCareerSummary
} from '../utils/reproductiveStats';
import {
  GestationSection,
  createInitialGestationFormValue,
  buildAnimalGestationPatch,
  type GestationFormValue
} from './GestationSection';

interface AnimalEditModalProps {
  animal: Animal;
  onClose: () => void;
  onSaved: () => void;
}

const getTodayLocal = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const AnimalEditModal: React.FC<AnimalEditModalProps> = ({
  animal,
  onClose,
  onSaved
}) => {
  const [activeTab, setActiveTab] = useState<'fiche' | 'actions' | 'carriere' | 'historique'>('fiche');
  const [eweCareer, setEweCareer] = useState<EweCareerSummary | null>(null);
  const [ramCareer, setRamCareer] = useState<RamCareerSummary | null>(null);
  const [availableLots, setAvailableLots] = useState<Lot[]>([]);
  const [pesees, setPesees] = useState<Pesee[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>([]);
  const [idHistory, setIdHistory] = useState<IdentificationHistoryRecord[]>([]);

  // Champs éditables de la fiche
  const [editTag, setEditTag] = useState(getAnimalDisplayTag(animal));
  const [editRace, setEditRace] = useState(animal.race || '');
  const [editSexe, setEditSexe] = useState<'male' | 'femelle'>(animal.sexe);
  const [editDateNaissance, setEditDateNaissance] = useState(
    animal.date_naissance ? animal.date_naissance.slice(0, 10) : ''
  );
  const [editDateSevrage, setEditDateSevrage] = useState(
    animal.date_sevrage ? animal.date_sevrage.slice(0, 10) : ''
  );
  const [editPoids, setEditPoids] = useState(String(animal.poids_initial ?? ''));
  const [editPrixAchat, setEditPrixAchat] = useState(
    animal.prix_achat !== undefined ? String(animal.prix_achat) : ''
  );
  const [editProvenance, setEditProvenance] = useState(animal.provenance || '');
  const [editIdMere, setEditIdMere] = useState(animal.id_mere || '');
  const [editIdPere, setEditIdPere] = useState(animal.id_pere || '');
  const [editSignes, setEditSignes] = useState(animal.signes || '');
  const [editStatut, setEditStatut] = useState<Animal['statut']>(animal.statut);
  const [targetLotId, setTargetLotId] = useState<number | 'auto'>('auto');
  const [gestationForm, setGestationForm] = useState<GestationFormValue>(() =>
    createInitialGestationFormValue(animal)
  );
  const [rams, setRams] = useState<Animal[]>([]);
  const [ewes, setEwes] = useState<Animal[]>([]);
  const [showOutcomeModal, setShowOutcomeModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nursingMode, setNursingMode] = useState<'naturel_mere' | 'naturel_adoptive' | 'artificiel' | 'mixte'>(
    animal.mode_allaitement || 'naturel_mere'
  );
  const [fosterMotherId, setFosterMotherId] = useState(animal.id_mere_adoptive || '');
  const [adoptionMotif, setAdoptionMotif] = useState('');

  // Actions rapides : Pesée & Soin
  const [quickWeight, setQuickWeight] = useState('');
  const [quickWeightDate, setQuickWeightDate] = useState(getTodayLocal());
  const [quickCareType, setQuickCareType] = useState<HealthActionType>('soin');
  const [quickCareProduct, setQuickCareProduct] = useState('');
  const [quickCareDate, setQuickCareDate] = useState(getTodayLocal());
  const [quickCareNotes, setQuickCareNotes] = useState('');

  const loadContext = async () => {
    const [lots, p, h, hist, allAnimals, allGestations, allMisesBas, allIssues, allPesees] = await Promise.all([
      db.lots.toArray(),
      db.pesees.where('animal_id').equals(animal.id).toArray(),
      db.health_records.where('animal_id').equals(animal.id).toArray(),
      db.historique_identification.where('animal_id').equals(animal.id).toArray(),
      db.animals.toArray(),
      db.gestations.toArray(),
      db.mises_bas.toArray(),
      db.issues_gestation.toArray(),
      db.pesees.toArray()
    ]);
    if (animal.sexe === 'femelle') {
      setEweCareer(computeEweCareer(animal.id, allAnimals, allGestations, allMisesBas, allIssues));
      setRamCareer(null);
    } else {
      setRamCareer(computeRamCareer(animal.id, allAnimals, allGestations, allMisesBas, allPesees));
      setEweCareer(null);
    }
    setRams(allAnimals.filter(a => a.sexe === 'male' && a.statut !== 'decede' && !a.est_mort_ne));
    setEwes(allAnimals.filter(a => a.sexe === 'femelle' && a.id !== animal.id && a.statut !== 'decede' && !a.est_mort_ne));
    setAvailableLots(lots);
    const currentLot = lots.find(l => l.animal_ids.includes(animal.id));
    if (currentLot?.id !== undefined && currentLot.type === animal.statut) {
      setTargetLotId(currentLot.id);
    }
    setPesees(p.sort((a, b) => b.date_pesee.localeCompare(a.date_pesee)));
    setHealthRecords(h.sort((a, b) => b.date_intervention.localeCompare(a.date_intervention)));
    setIdHistory(hist.sort((a, b) => b.date_modification.localeCompare(a.date_modification)));
  };

  useEffect(() => {
    void loadContext();
  }, [animal.id]);

  const handleSave = async () => {
    if (saving) return;
    if (!editTag.trim()) {
      alert(uiText('Le numéro de boucle est obligatoire.'));
      return;
    }
    const poidsNum = parseFloat(editPoids);
    if (isNaN(poidsNum) || poidsNum <= 0) {
      alert(uiText('Le poids doit être strictement supérieur à 0 kg.'));
      return;
    }
    if (editDateNaissance && editDateNaissance > getTodayLocal()) {
      alert(uiText('La date de naissance ne peut pas être dans le futur.'));
      return;
    }
    if (editIdMere && editIdMere === animal.id) {
      alert(uiText('Un animal ne peut pas être sa propre mère.'));
      return;
    }
    if (editIdPere && editIdPere === animal.id) {
      alert(uiText('Un animal ne peut pas être son propre père.'));
      return;
    }

    // Alerte délai d'attente viande/lait avant passage en vente / revente
    if (editStatut === 'vendu' || editStatut === 'revente') {
      const allInterventions = await db.vet_interventions.toArray();
      const withdrawal = checkWithdrawalBeforeSale(animal.id, allInterventions);
      if (withdrawal.hasAlert) {
        const proceed = window.confirm(
          `⚠️ ALERTE DÉLAI D'ATTENTE AVANT VENTE :\n${withdrawal.alerts.join('\n')}\n\nVoulez-vous tout de même enregistrer ce changement de statut ?`
        );
        if (!proceed) return;
      }
    }

    const gestationEligibility = evaluateGestationEligibility({
      sexe: editSexe,
      statut: editStatut,
      est_mort_ne: animal.est_mort_ne,
      date_naissance: editDateNaissance || undefined,
      date_arrivee: animal.date_arrivee,
      origine: animal.origine,
      est_gestante: animal.est_gestante
    });
    if (gestationForm.estGestante && !gestationEligibility.eligible) {
      alert(gestationEligibility.reason || 'Gestation non autorisée pour cet animal.');
      return;
    }

    let gestationPatch: Partial<Animal> = {
      est_gestante: false,
      gestation_mode: undefined,
      date_saillie: undefined,
      id_belier_saillie: undefined,
      mois_gestation: undefined,
      jours_gestation_sup: undefined,
      date_constat_gestation: undefined,
      date_agnelage_prevue: undefined,
      origine_estimation_gestation: undefined,
      observations_gestation: undefined
    };
    if (editSexe === 'femelle' && gestationEligibility.eligible) {
      const built = buildAnimalGestationPatch(gestationForm);
      if (built.error) {
        alert(built.error);
        return;
      }
      gestationPatch = built.patch;
    }

    setSaving(true);
    try {
      await updateAnimalAndAssignLotAtomic(
        animal.id,
        editTag,
        {
          race: editRace.trim() || animal.race,
          sexe: editSexe,
          date_naissance: editDateNaissance || undefined,
          date_sevrage: editDateSevrage || undefined,
          poids_initial: poidsNum,
          prix_achat: editPrixAchat ? parseFloat(editPrixAchat) : undefined,
          provenance: editProvenance.trim() || undefined,
          id_mere: editIdMere.trim() || undefined,
          id_pere: editIdPere.trim() || undefined,
          signes: editSignes.trim() || undefined,
          statut: editStatut,
          ...gestationPatch
        },
        targetLotId
      );
      alert(uiText('Fiche animale mise à jour avec succès !'));
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const handleReturnToStock = async () => {
    if (!window.confirm(`Remettre l'animal ${getAnimalDisplayTag(animal)} en Réserve (Stock) ?`)) {
      return;
    }
    setSaving(true);
    try {
      await returnAnimalToStockAtomic(animal.id);
      alert(`Animal ${getAnimalDisplayTag(animal)} remis en Réserve.`);
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors du retour en réserve.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeclareDeath = async () => {
    const cause = window.prompt(
      `Déclarer le décès de l'animal ${getAnimalDisplayTag(animal)} ?\nCause (optionnelle) :`,
      ''
    );
    if (cause === null) return;
    setSaving(true);
    try {
      await declareAnimalDeceased(animal.id, getTodayLocal(), cause);
      alert(`Décès enregistré pour ${getAnimalDisplayTag(animal)}.`);
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la déclaration de décès.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickWeight = async () => {
    const w = parseFloat(quickWeight);
    if (isNaN(w) || w <= 0) {
      alert(uiText('Veuillez saisir un poids strictement positif.'));
      return;
    }
    if (quickWeightDate > getTodayLocal()) {
      alert(uiText('La date de pesée ne peut pas être dans le futur.'));
      return;
    }
    try {
      const latest = await db.transaction('rw', db.animals, db.pesees, db.lots, async () => {
        const current = await db.animals.get(animal.id);
        if (!current || ['decede', 'restitue', 'vendu'].includes(current.statut))
          throw new Error('Animal absent ou décédé.');
        if (!validAnimalDate(quickWeightDate, current.date_naissance))
          throw new Error('Date de pesée invalide ou antérieure à la naissance.');
        const history = await db.pesees.where('animal_id').equals(animal.id).toArray();
        await db.pesees.add({ animal_id: animal.id, date_pesee: quickWeightDate, poids: w, type_pesee: 'controle' });
        if (history.some(p => p.date_pesee.slice(0,10) > quickWeightDate)) return false;
        await db.animals.update(animal.id, { poids_initial: w });
        for (const lot of await db.lots.toArray()) {
          if (lot.id && lot.animal_ids.includes(animal.id))
            await db.lots.update(lot.id, await recomputeLotMetrics(lot.animal_ids));
        }
        return true;
      });
      if (latest) setEditPoids(String(w));
      setQuickWeight('');
      await loadContext();
      onSaved();
      alert(`Pesée de ${w} kg enregistrée !`);
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la pesée.');
    }
  };

  const handleQuickCare = async () => {
    if (!quickCareProduct.trim()) {
      alert(uiText('Veuillez saisir le nom du produit / soin.'));
      return;
    }
    try {
      const current = await db.animals.get(animal.id);
      if (!current || current.statut === 'decede') {
        alert(uiText('Impossible : cet animal est décédé.'));
        return;
      }
      await db.health_records.add({
        animal_id: animal.id,
        date_intervention: quickCareDate,
        type: quickCareType,
        produit: quickCareProduct.trim(),
        notes: quickCareNotes.trim() || undefined
      });
      setQuickCareProduct('');
      setQuickCareNotes('');
      await loadContext();
      alert(uiText('Soin enregistré dans le dossier vétérinaire !'));
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de l’enregistrement du soin.');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose}></div>
      <div className="relative bg-white rounded-t-3xl p-5 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-3 flex-shrink-0"></div>

        <div className="flex items-center justify-between mb-3 flex-shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-slate-800">
              {uiText("Fiche :")} {getAnimalDisplayTag(animal)}
            </h2>
            <p className="text-[11px] text-slate-500">
              {uiText("ID interne :")} {animal.id}
              {animal.numero_court ? ` • N° court : ${animal.numero_court}` : ''}
              {animal.matricule_genealogique ? ` • Généal. : ${animal.matricule_genealogique}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg"
          >
            {uiText("Fermer")}
          </button>
        </div>

        {/* Onglets */}
        <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl mb-3 flex-shrink-0 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('fiche')}
            className={`py-2 rounded-lg transition-colors ${activeTab === 'fiche' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-slate-600'}`}
          >
            {uiText("Fiche")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('actions')}
            className={`py-2 rounded-lg transition-colors ${activeTab === 'actions' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-slate-600'}`}
          >
            {uiText("Actions")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('carriere')}
            className={`py-2 rounded-lg transition-colors ${activeTab === 'carriere' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-slate-600'}`}
          >
            {uiText("Carrière")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('historique')}
            className={`py-2 rounded-lg transition-colors ${activeTab === 'historique' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-slate-600'}`}
          >
            {uiText("Historique")}
          </button>
        </div>

        <div className="overflow-y-auto flex-1 space-y-3 pr-1 pb-4">
          {activeTab === 'fiche' && (
            <>
              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                  {uiText("Numéro de boucle (modifiable sans perdre l'historique) *")}
                </label>
                <input
                  type="text"
                  value={editTag}
                  onChange={e => setEditTag(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Race")}</label>
                  <input
                    type="text"
                    value={editRace}
                    onChange={e => setEditRace(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Sexe")}</label>
                  <select
                    value={editSexe}
                    onChange={e => setEditSexe(e.target.value as 'male' | 'femelle')}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  >
                    <option value="femelle">{uiText("Femelle (Brebis)")}</option>
                    <option value="male">{uiText("Mâle (Bélier / Mouton)")}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Poids (kg) *")}</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={editPoids}
                    onChange={e => setEditPoids(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Date de naissance")}</label>
                  <input
                    type="date"
                    max={getTodayLocal()}
                    value={editDateNaissance}
                    onChange={e => setEditDateNaissance(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                  {uiText("Date de sevrage (uniquement si sevrage réel effectué)")}
                </label>
                <input
                  type="date"
                  max={getTodayLocal()}
                  value={editDateSevrage}
                  onChange={e => setEditDateSevrage(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Prix d'achat (DZD)")}</label>
                  <input
                    type="number"
                    min="0"
                    value={editPrixAchat}
                    onChange={e => setEditPrixAchat(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Provenance")}</label>
                  <input
                    type="text"
                    value={editProvenance}
                    onChange={e => setEditProvenance(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Mère (ID / boucle)")}</label>
                  <input
                    type="text"
                    value={editIdMere}
                    onChange={e => setEditIdMere(e.target.value)}
                    placeholder={uiText("Inconnue")}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Père (ID / boucle)")}</label>
                  <input
                    type="text"
                    value={editIdPere}
                    onChange={e => setEditIdPere(e.target.value)}
                    placeholder={uiText("Inconnu")}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
              </div>

              <div className="bg-green-50 border border-green-200 rounded-xl p-3 space-y-2">
                <label className="block text-xs font-bold text-[#2C5E43]">{uiText("Affectation & Lot")}</label>
                <select
                  disabled={animal.etat_sante === "quarantaine"}
                  value={editStatut}
                  onChange={e => {
                    setEditStatut(e.target.value as Animal['statut']);
                    setTargetLotId('auto');
                  }}
                  className="w-full border border-green-300 bg-white rounded-lg p-2 text-xs font-bold outline-none"
                >
                  <option value="reproduction">{uiText("Reproduction")}</option>
                  <option value="engraissement">{uiText("Engraissement")}</option>
                  <option value="stock">{uiText("Réserve (Stock)")}</option>
                  <option value="revente">{uiText("Revente")}</option>
                  <option value="vendu">{uiText("Vendu")}</option>
                </select>
                {animal.etat_sante !== 'quarantaine' && (editStatut === 'reproduction' || editStatut === 'engraissement') && (
                  <select
                    value={targetLotId}
                    onChange={e =>
                      setTargetLotId(e.target.value === 'auto' ? 'auto' : Number(e.target.value))
                    }
                    className="w-full border border-green-300 bg-white rounded-lg p-2 text-xs font-bold outline-none"
                  >
                    <option value="auto">
                      {availableLots.some(l => l.type === editStatut)
                        ? `Automatique (${availableLots.find(l => l.type === editStatut)!.nom})`
                        : `Créer automatiquement « ${editStatut === 'reproduction' ? 'Lot Reproduction' : 'Lot Engraissement'} »`}
                    </option>
                    {availableLots
                      .filter(l => l.type === editStatut && l.id !== undefined)
                      .map(l => (
                        <option key={l.id} value={l.id}>
                          {l.nom} ({l.effectif_N} {uiText("têtes)")}
                        </option>
                      ))}
                  </select>
                )}
              </div>

              {(() => {
                const elig = evaluateGestationEligibility({
                  sexe: editSexe,
                  statut: editStatut,
                  est_mort_ne: animal.est_mort_ne,
                  date_naissance: editDateNaissance || undefined,
                  date_arrivee: animal.date_arrivee,
                  origine: animal.origine,
                  est_gestante: animal.est_gestante
                });
                if (!elig.eligible) {
                  return elig.legacyInconsistencyWarning ? (
                    <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-2.5 text-xs font-bold">
                      ⚠️ {elig.legacyInconsistencyWarning}
                    </div>
                  ) : null;
                }
                return (
                  <div className="space-y-2">
                    <GestationSection
                      value={gestationForm}
                      onChange={setGestationForm}
                      rams={rams}
                      compact
                    />
                    {animal.est_gestante && (
                      <button
                        type="button"
                        onClick={() => setShowOutcomeModal(true)}
                        className="w-full bg-rose-50 text-rose-700 border border-rose-200 font-bold py-2 rounded-xl text-xs hover:bg-rose-100"
                      >
                        {uiText("Déclarer une issue de gestation (avortement, perte, vente...)")}
                      </button>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">{uiText("Observations / Signes")}</label>
                <textarea
                  rows={2}
                  value={editSignes}
                  onChange={e => setEditSignes(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>

              <AnimalObservationsSection animalId={animal.id} />

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="w-full bg-[#2C5E43] text-white font-bold py-3 rounded-xl hover:bg-[#245035] disabled:opacity-50"
                >
                  {saving ? 'Enregistrement...' : 'Valider les modifications'}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleReturnToStock}
                    className="bg-amber-50 text-amber-800 border border-amber-200 font-bold py-2.5 rounded-xl text-xs hover:bg-amber-100"
                  >
                    {uiText("Retourner en Réserve")}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDeclareDeath}
                    className="bg-slate-200 text-slate-800 font-bold py-2.5 rounded-xl text-xs hover:bg-slate-300"
                  >
                    {uiText("Déclarer le décès")}
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'actions' && (
            <div className="space-y-4">
              {/* Pesée rapide */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <h3 className="text-xs font-extrabold text-slate-700 uppercase">
                  {uiText("⚖️ Enregistrer une pesée de contrôle")}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    placeholder={uiText("Poids (kg)")}
                    value={quickWeight}
                    onChange={e => setQuickWeight(e.target.value)}
                    className="border border-gray-300 bg-white rounded-lg p-2 text-sm font-bold"
                  />
                  <input
                    type="date"
                    max={getTodayLocal()}
                    value={quickWeightDate}
                    onChange={e => setQuickWeightDate(e.target.value)}
                    className="border border-gray-300 bg-white rounded-lg p-2 text-xs font-semibold"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleQuickWeight}
                  className="w-full bg-[#2C5E43] text-white text-xs font-bold py-2.5 rounded-lg"
                >
                  {uiText("Enregistrer la pesée (met à jour le poids du lot)")}
                </button>
              </div>

              {/* Soin rapide */}
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2.5">
                <h3 className="text-xs font-extrabold text-emerald-900 uppercase">
                  {uiText("🩺 Enregistrer un soin vétérinaire")}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={quickCareType}
                    onChange={e => setQuickCareType(e.target.value as HealthActionType)}
                    className="border border-emerald-300 bg-white rounded-lg p-2 text-xs font-bold"
                  >
                    <option value="soin">{uiText("Soin individuel")}</option>
                    <option value="vaccin">{uiText("Vaccin")}</option>
                    <option value="deparasitage">{uiText("Déparasitage")}</option>
                    <option value="consultation">{uiText("Consultation")}</option>
                    <option value="autre">{uiText("Autre")}</option>
                  </select>
                  <input
                    type="date"
                    max={getTodayLocal()}
                    value={quickCareDate}
                    onChange={e => setQuickCareDate(e.target.value)}
                    className="border border-emerald-300 bg-white rounded-lg p-2 text-xs font-semibold"
                  />
                </div>
                <input
                  type="text"
                  placeholder={uiText("Produit / Médicament *")}
                  value={quickCareProduct}
                  onChange={e => setQuickCareProduct(e.target.value)}
                  className="w-full border border-emerald-300 bg-white rounded-lg p-2 text-sm"
                />
                <input
                  type="text"
                  placeholder={uiText("Notes / Observations (optionnel)")}
                  value={quickCareNotes}
                  onChange={e => setQuickCareNotes(e.target.value)}
                  className="w-full border border-emerald-300 bg-white rounded-lg p-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleQuickCare}
                  className="w-full bg-emerald-700 text-white text-xs font-bold py-2.5 rounded-lg"
                >
                  {uiText("Enregistrer le soin")}
                </button>
              </div>

              {/* Adoption & Allaitement (sans modifier la généalogie biologique) */}
              <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3 space-y-2.5">
                <h3 className="text-xs font-extrabold text-sky-900 uppercase">
                  {uiText("🍼 Adoption & Mode d'allaitement")}
                </h3>
                <select
                  value={nursingMode}
                  onChange={e => setNursingMode(e.target.value as any)}
                  className="w-full border border-sky-300 bg-white rounded-lg p-2 text-xs font-bold"
                >
                  <option value="naturel_mere">{uiText("Naturel (mère biologique)")}</option>
                  <option value="naturel_adoptive">{uiText("Naturel par une mère adoptive")}</option>
                  <option value="artificiel">{uiText("Allaitement artificiel (biberon)")}</option>
                  <option value="mixte">{uiText("Allaitement mixte")}</option>
                </select>
                {(nursingMode === 'naturel_adoptive' || nursingMode === 'mixte') && (
                  <select
                    value={fosterMotherId}
                    onChange={e => setFosterMotherId(e.target.value)}
                    className="w-full border border-sky-300 bg-white rounded-lg p-2 text-xs font-bold"
                  >
                    <option value="">{uiText("Sélectionner la mère adoptive...")}</option>
                    {ewes.map(e => (
                      <option key={e.id} value={e.id}>
                        {getAnimalDisplayTag(e)} ({e.race})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={adoptionMotif}
                  onChange={e => setAdoptionMotif(e.target.value)}
                  placeholder={uiText("Motif (ex: refus maternel, décès mère, triplés...)")}
                  className="w-full border border-sky-200 bg-white rounded-lg p-2 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await recordAdoptionOrNursingAtomic({
                        agneauId: animal.id,
                        modeAllaitement: nursingMode,
                        mereAdoptiveId: fosterMotherId || undefined,
                        dateAdoption: getTodayLocal(),
                        motif: adoptionMotif || undefined
                      });
                      setAdoptionMotif('');
                      onSaved();
                      alert(uiText('Mode d’allaitement / adoption enregistré (généalogie biologique conservée).'));
                    } catch (err: any) {
                      alert(err?.message || 'Erreur lors de l’enregistrement.');
                    }
                  }}
                  className="w-full bg-sky-700 text-white text-xs font-bold py-2.5 rounded-lg"
                >
                  {uiText("Enregistrer l'allaitement / adoption")}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'carriere' && (
            <div className="space-y-3 text-xs">
              {eweCareer && (
                <>
                  <div className="bg-pink-50 border border-pink-200 rounded-xl p-3 space-y-2">
                    <h3 className="font-extrabold text-pink-900 uppercase">
                      {uiText("Carrière reproductive (Cumulé)")}
                    </h3>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-white rounded-lg p-2">
                        <p className="text-[10px] text-slate-500">{uiText("Gestations")}</p>
                        <p className="text-base font-black text-slate-800">{eweCareer.totals.gestations}</p>
                      </div>
                      <div className="bg-white rounded-lg p-2">
                        <p className="text-[10px] text-slate-500">{uiText("Mises bas")}</p>
                        <p className="text-base font-black text-slate-800">{eweCareer.totals.misesBas}</p>
                      </div>
                      <div className="bg-white rounded-lg p-2">
                        <p className="text-[10px] text-slate-500">{uiText("Agneaux nés")}</p>
                        <p className="text-base font-black text-emerald-700">{eweCareer.totals.agneauxNes}</p>
                      </div>
                      <div className="bg-white rounded-lg p-2">
                        <p className="text-[10px] text-slate-500">{uiText("Sevrés")}</p>
                        <p className="text-base font-black text-emerald-700">{eweCareer.totals.sevres}</p>
                      </div>
                      <div className="bg-white rounded-lg p-2">
                        <p className="text-[10px] text-slate-500">{uiText("Mort-nés")}</p>
                        <p className="text-base font-black text-rose-700">{eweCareer.totals.mortNes}</p>
                      </div>
                      <div className="bg-white rounded-lg p-2">
                        <p className="text-[10px] text-slate-500">{uiText("Avortements")}</p>
                        <p className="text-base font-black text-rose-700">{eweCareer.totals.avortements}</p>
                      </div>
                    </div>
                    <p className="text-[11px] text-pink-900 font-semibold">
                      {uiText("Prolificité :")} {eweCareer.kpis.prolificite ?? 'N/D'} {uiText("• Multiples :")}{' '}
                      {eweCareer.kpis.tauxMultiplesPct !== null ? `${eweCareer.kpis.tauxMultiplesPct} %` : 'N/D'} {uiText("• Intervalle :")}{' '}
                      {eweCareer.kpis.intervalleMoyenMisesBasJours !== null
                        ? `${eweCareer.kpis.intervalleMoyenMisesBasJours} j`
                        : 'N/D'}
                    </p>
                  </div>

                  {eweCareer.annual.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="font-extrabold text-slate-600 uppercase">{uiText("Détail par année")}</h4>
                      {eweCareer.annual.map(row => (
                        <div key={row.year} className="bg-slate-50 border border-slate-200 rounded-lg p-2 flex justify-between">
                          <span className="font-extrabold text-slate-800">{row.year}</span>
                          <span className="text-slate-600">
                            {row.gestations} {uiText("gest. •")} {row.misesBas} {uiText("MB •")} {row.agneauxNes} {uiText("nés •")} {row.sevres} {uiText("sevrés •")} {row.mortNes} {uiText("MN •")} {row.avortements} {uiText("avort.")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <h4 className="font-extrabold text-slate-600 uppercase mb-1">
                      {uiText("Descendants (")}{eweCareer.descendants.length})
                    </h4>
                    {eweCareer.descendants.length === 0 ? (
                      <p className="text-slate-400">{uiText("Aucun descendant enregistré.")}</p>
                    ) : (
                      <div className="space-y-1">
                        {eweCareer.descendants.map(d => (
                          <div key={d.id} className="flex justify-between bg-white border border-slate-200 rounded-lg p-2">
                            <span className="font-bold text-slate-800">{getAnimalDisplayTag(d)}</span>
                            <span className="text-slate-500">
                              {d.sexe === 'male' ? 'Mâle' : 'Femelle'} • {d.est_mort_ne ? 'Mort-né' : d.statut}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {ramCareer && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-2">
                  <h3 className="font-extrabold text-blue-900 uppercase">
                    {uiText("Carrière reproductive du bélier (paternités connues)")}
                  </h3>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-white rounded-lg p-2">
                      <p className="text-[10px] text-slate-500">{uiText("Brebis associées")}</p>
                      <p className="text-base font-black text-slate-800">{ramCareer.brebisAssocieesCount}</p>
                    </div>
                    <div className="bg-white rounded-lg p-2">
                      <p className="text-[10px] text-slate-500">{uiText("Descendants")}</p>
                      <p className="text-base font-black text-blue-800">{ramCareer.descendantsCount}</p>
                    </div>
                    <div className="bg-white rounded-lg p-2">
                      <p className="text-[10px] text-slate-500">{uiText("Vivants")}</p>
                      <p className="text-base font-black text-emerald-700">{ramCareer.descendantsVivantsCount}</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-blue-900">
                    {uiText("Mâles :")} {ramCareer.malesCount} {uiText("• Femelles :")} {ramCareer.femellesCount} {uiText("• Multiples :")} {ramCareer.naissancesMultiplesCount} {uiText("• Conservés repro :")} {ramCareer.conservesReproCount}
                  </p>
                  <p className="text-[11px] text-blue-900 font-semibold">
                    {uiText("Poids moyens descendants — P0 :")} {ramCareer.avgP0 ?? 'N/D'} {uiText("kg • P30 :")} {ramCareer.avgP30 ?? 'N/D'} {uiText("kg • P90 :")} {ramCareer.avgP90 ?? 'N/D'} {uiText("kg")}
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'historique' && (
            <div className="space-y-4 text-xs">
              <div>
                <h3 className="font-extrabold text-slate-700 uppercase mb-1.5">
                  {uiText("Historique d'identification (")}{idHistory.length})
                </h3>
                {idHistory.length === 0 ? (
                  <p className="text-slate-400">{uiText("Aucune modification de boucle ou filiation enregistrée.")}</p>
                ) : (
                  <div className="space-y-1.5">
                    {idHistory.map(h => (
                      <div key={h.id} className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <p className="font-bold text-slate-700">
                          {h.champ} : <span className="line-through text-slate-400">{h.ancienne_valeur || '—'}</span> → <span className="text-[#2C5E43]">{h.nouvelle_valeur || '—'}</span>
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {new Date(h.date_modification).toLocaleString('fr-FR')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-extrabold text-slate-700 uppercase mb-1.5">
                  {uiText("Pesées (")}{pesees.length})
                </h3>
                {pesees.length === 0 ? (
                  <p className="text-slate-400">{uiText("Aucune pesée enregistrée.")}</p>
                ) : (
                  <div className="space-y-1.5">
                    {pesees.map(p => (
                      <div key={p.id} className="flex justify-between bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <span className="font-bold text-slate-700">{p.type_pesee} — {p.poids} {uiText("kg")}</span>
                        <span className="text-slate-500">{p.date_pesee.slice(0, 10)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-extrabold text-slate-700 uppercase mb-1.5">
                  {uiText("Soins & Interventions (")}{healthRecords.length})
                </h3>
                {healthRecords.length === 0 ? (
                  <p className="text-slate-400">{uiText("Aucun soin enregistré.")}</p>
                ) : (
                  <div className="space-y-1.5">
                    {healthRecords.map(r => (
                      <div key={r.id} className="bg-emerald-50/50 border border-emerald-100 rounded-lg p-2">
                        <div className="flex justify-between">
                          <span className="font-bold text-emerald-900">{r.produit} ({r.type})</span>
                          <span className="text-slate-500">{r.date_intervention}</span>
                        </div>
                        {r.notes && <p className="text-slate-600 mt-0.5">{r.notes}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      {showOutcomeModal && (
        <GestationOutcomeModal
          ewe={animal}
          onClose={() => setShowOutcomeModal(false)}
          onSaved={() => {
            onSaved();
            onClose();
          }}
        />
      )}
    </div>
  );
};
