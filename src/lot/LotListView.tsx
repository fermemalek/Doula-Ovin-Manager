import { uiText } from '../utils/uiText';
import { groupLots } from '../quarantine';
// src/lot/LotListView.tsx
import { useState, useEffect, useCallback } from 'react';
import { db, type Lot, type Animal } from '../db';
import { LotRationSolver } from './LotRationSolver';
import { getAnimalDisplayTag } from '../utils/earTag';
import { findOrphanLotAnimals, groupOrphanAnimalsIntoLotAtomic } from '../utils/lotAssignment';
import { formatAnimalCount, formatGroupedAnimalsMessage, formatHeadCount } from '../utils/pluralize';
import { AnimalEditModal } from '../components/AnimalEditModal';
import { getAnimalVisualTheme } from '../utils/animalColors';
import { AnimalColorLegend } from '../components/AnimalColorLegend';

export const LotListView = () => {
  const [lots, setLots] = useState<Lot[]>([]);
  const [orphans, setOrphans] = useState<{ reproduction: Animal[]; engraissement: Animal[] }>({
    reproduction: [],
    engraissement: []
  });
  const [selectedLot, setSelectedLot] = useState<Lot | null>(null);
  const [animauxDuLot, setAnimauxDuLot] = useState<Animal[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [editNom, setEditNom] = useState('');
  const [editType, setEditType] = useState<'engraissement' | 'reproduction'>('engraissement');
  const [counts, setCounts] = useState(new Map<number,number>());
  const [activeLotForSolver, setActiveLotForSolver] = useState<number | null>(null);
  const [editingAnimal, setEditingAnimal] = useState<Animal | null>(null);

  const loadLotsAndOrphans = useCallback(async () => {
    const [allLots, orphanGroups] = await Promise.all([
      db.lots.toArray(),
      findOrphanLotAnimals()
    ]);
    setCounts(new Map((await groupLots()).map(l => [l.id!,l.effectif_N])));
    setLots(allLots);
    setOrphans(orphanGroups);
  }, []);

  useEffect(() => {
    loadLotsAndOrphans();
  }, [loadLotsAndOrphans]);

  const handleGroupOrphans = async (type: 'reproduction' | 'engraissement') => {
    try {
      const res = await groupOrphanAnimalsIntoLotAtomic(type);
      await loadLotsAndOrphans();
      alert(formatGroupedAnimalsMessage(res.addedCount, res.lotNom));
    } catch (err: any) {
      alert(err?.message || 'Erreur lors du regroupement.');
    }
  };

  const openLotDetails = async (lot: Lot) => {
    setSelectedLot(lot);
    setEditNom(lot.nom);
    setEditType(lot.type);
    setIsEditing(false);
    const animaux = await db.animals.where('id').anyOf(lot.animal_ids).toArray();
    setAnimauxDuLot(animaux);
  };

  const handleDeleteLot = async () => {
    if (!selectedLot || !selectedLot.id) return;
    const confirmCode = window.prompt(`Supprimer le lot "${selectedLot.nom}" ?\nLes ${selectedLot.effectif_N} moutons retourneront en Réserve.\nTapez 'o' ou '0' pour confirmer :`);
    const cleanCode = confirmCode?.trim().toLowerCase();
    if (cleanCode !== 'o' && cleanCode !== '0') {
      alert(uiText("Suppression annulée (code incorrect)."));
      return;
    }
    try {
      await db.transaction('rw', db.animals, db.lots, db.feeding_plans, async () => {
        // 1. Remettre tous les animaux vivants du lot en statut "stock" (Réserve)
        for (const animalId of selectedLot.animal_ids) {
          const anim = await db.animals.get(animalId);
          if (anim && anim.statut !== 'decede') {
            await db.animals.update(animalId, { statut: 'stock' });
          }
        }
        // 2. Supprimer les plannings de nourrissage liés à ce lot
        await db.feeding_plans.where('lot_id').equals(selectedLot.id!).delete();
        // 3. Supprimer le lot de la base de données
        await db.lots.delete(selectedLot.id!);
      });
      
      // 3. Mettre à jour l'affichage
      setLots(lots.filter(l => l.id !== selectedLot.id));
      setSelectedLot(null);
      alert(uiText("Lot supprimé. Les moutons sont de retour en Réserve."));
    } catch (error) {
      alert(uiText("Erreur lors de la suppression."));
    }
  };

  const handleUpdateLot = async () => {
    if (!selectedLot || !selectedLot.id) return;
    if (!editNom) return alert(uiText("Le nom ne peut pas être vide."));
    
    try {
      await db.transaction('rw', db.lots, db.animals, db.feeding_plans, async () => {
        await db.lots.update(selectedLot.id!, { nom: editNom, type: editType });
        await db.feeding_plans.where('lot_id').equals(selectedLot.id!).modify({ lot_nom: editNom });

        const nouveauStatut = editType === 'engraissement' ? 'engraissement' : 'reproduction';
        for (const animalId of selectedLot.animal_ids) {
          const anim = await db.animals.get(animalId);
          if (anim?.etat_sante === 'quarantaine' && editType !== selectedLot.type)
            throw Error('Changement de type impossible pendant la quarantaine.');
          if (anim && anim.statut !== 'decede') {
            await db.animals.update(animalId, { statut: nouveauStatut });
          }
        }
      });

      // Rafraîchir l'affichage
      setLots(lots.map(l => l.id === selectedLot.id ? { ...l, nom: editNom, type: editType } : l));
      setSelectedLot(null);
      alert(uiText("Lot modifié avec succès !"));
    } catch (error) {
      alert(uiText("Erreur lors de la modification."));
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-white border-b border-gray-200 p-4 pl-14 sticky top-0 z-10">
        <h1 className="text-xl font-bold text-gray-800">{uiText("Mes Lots")}</h1>
        <p className="text-sm text-gray-500">{lots.length} {uiText("lot")}{lots.length > 1 ? uiText('s') : ''} {uiText("en cours")}</p>
      </header>

      {(orphans.reproduction.length > 0 || orphans.engraissement.length > 0) && (
        <div className="p-4 pb-0 space-y-2">
          {orphans.reproduction.length > 0 && (
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-purple-900">
                  🐏 {formatAnimalCount(orphans.reproduction.length)} {uiText("affecté")}{orphans.reproduction.length > 1 ? uiText('s') : ''} {uiText("en Reproduction hors lot")}
                </p>
                <p className="text-[11px] text-purple-700 mt-0.5">
                  {uiText("Regroupez-les en 1 clic dans un lot Reproduction.")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleGroupOrphans('reproduction')}
                className="bg-purple-700 text-white text-xs font-bold px-3 py-2 rounded-lg shadow-sm hover:bg-purple-800 flex-shrink-0"
              >
                {uiText("Regrouper")}
              </button>
            </div>
          )}
          {orphans.engraissement.length > 0 && (
            <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-orange-900">
                  🌾 {formatAnimalCount(orphans.engraissement.length)} {uiText("affecté")}{orphans.engraissement.length > 1 ? uiText('s') : ''} {uiText("en Engraissement hors lot")}
                </p>
                <p className="text-[11px] text-orange-700 mt-0.5">
                  {uiText("Regroupez-les en 1 clic dans un lot Engraissement.")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleGroupOrphans('engraissement')}
                className="bg-orange-600 text-white text-xs font-bold px-3 py-2 rounded-lg shadow-sm hover:bg-orange-700 flex-shrink-0"
              >
                {uiText("Regrouper")}
              </button>
            </div>
          )}
        </div>
      )}

      {lots.length === 0 ? (
        <div className="flex flex-col items-center justify-center pt-20 text-gray-400">
          <p className="font-bold">{uiText("Aucun lot créé")}</p>
          <p className="text-sm">{uiText("Utilisez le bouton \"Créer un Lot\" depuis l'accueil")}</p>
        </div>
      ) : (
        <div className="p-4 space-y-3">
          {lots.map((lot) => (
            <div key={lot.id} onClick={() => openLotDetails(lot)} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 cursor-pointer active:bg-gray-50 transition-colors">
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-extrabold text-slate-800">{lot.nom}</h3>
                <span className={`text-xs font-bold px-2 py-1 rounded-full ${lot.type === 'engraissement' ? 'bg-orange-100 text-orange-700' : 'bg-purple-100 text-purple-700'}`}>
                  {lot.type === 'engraissement' ? 'Engraissement' : 'Reproduction'}
                </span>
              </div>
              <div className="flex gap-4 text-sm text-gray-600">
                <span>👥 {formatHeadCount(lot.effectif_N)} {uiText("· Ration collective")} {counts.get(lot.id!) ?? 0}</span>
                <span>⚖️ {lot.poids_moyen_W.toFixed(1)} {uiText("kg (Moy.)")}</span>
              </div>
              <p className="text-[10px] text-gray-400 mt-2">{uiText("Créé le")} {new Date(lot.date_creation).toLocaleDateString('fr-FR')}</p>
            </div>
          ))}
        </div>
      )}

      {/* PANNEAU D'INFORMATION DU LOT (QUI S'OUVRE EN BAS) */}
      {selectedLot && (
        <div className="absolute inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelectedLot(null)}></div>
          <div className="relative bg-white rounded-t-3xl p-6 shadow-2xl max-h-[70vh] flex flex-col">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4"></div>
            
            {isEditing ? (
              /* MODE MODIFICATION */
              <div className="space-y-4 mb-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Nom du Lot")}</label>
                  <input type="text" value={editNom} onChange={e => setEditNom(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Type de Lot")}</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="editType" value="engraissement" checked={editType === 'engraissement'} onChange={() => setEditType('engraissement')} className="w-4 h-4 text-[#2C5E43]" />
                      <span className="text-sm font-medium">{uiText("Engraissement")}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="editType" value="reproduction" checked={editType === 'reproduction'} onChange={() => setEditType('reproduction')} className="w-4 h-4 text-[#2C5E43]" />
                      <span className="text-sm font-medium">{uiText("Reproduction")}</span>
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              /* MODE LECTURE */
              <h2 className="text-lg font-extrabold text-gray-800 text-center mb-4">{selectedLot.nom}</h2>
            )}

            {/* Boutons d'action */}
            <div className="flex gap-2 mb-4">
              {!isEditing ? (
                <button onClick={() => setIsEditing(true)} className="flex-1 bg-blue-50 text-blue-700 font-bold py-2.5 rounded-xl text-sm hover:bg-blue-100 transition-colors">
                  {uiText("Modifier")}
                </button>
              ) : (
                <button onClick={handleUpdateLot} className="flex-1 bg-[#2C5E43] text-white font-bold py-2.5 rounded-xl text-sm hover:bg-[#245035] transition-colors">
                  {uiText("Valider")}
                </button>
              )}
              
              <button
                onClick={(e) => { e.stopPropagation(); setActiveLotForSolver(selectedLot.id!); }}
                className="flex-1 bg-green-50 text-green-700 font-bold py-2.5 rounded-xl text-sm hover:bg-green-100 transition-colors flex items-center justify-center gap-1"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
                {uiText("Ration")}
              </button>

              <button onClick={handleDeleteLot} className="flex-1 bg-red-50 text-red-600 font-bold py-2.5 rounded-xl text-sm hover:bg-red-100 transition-colors flex items-center justify-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                {uiText("Supprimer")}
              </button>
            </div>

            <div className="bg-gray-50 p-3 rounded-xl mb-4 flex justify-around text-center">
              <div>
                <p className="text-xs text-gray-500">{uiText("Type")}</p>
                <p className="font-bold text-sm capitalize">{isEditing ? editType : selectedLot.type}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">{uiText("Poids Moyen")}</p>
                <p className="font-bold text-sm">{selectedLot.poids_moyen_W.toFixed(1)} {uiText("kg")}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">{uiText("Effectif")}</p>
                <p className="font-bold text-sm">{selectedLot.effectif_N} {uiText("· Ration collective")} {counts.get(selectedLot.id!) ?? 0}</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
              <p className="text-xs font-bold text-gray-500 uppercase">
                {uiText("Animaux dans ce lot (touchez une ligne pour modifier) :")}
              </p>
              <AnimalColorLegend />
            </div>
            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
              {animauxDuLot.map(a => {
                const theme = getAnimalVisualTheme(a);
                return (
                <button
                  type="button"
                  key={a.id}
                  onClick={() => setEditingAnimal(a)}
                  className={`w-full text-left flex justify-between items-center border border-gray-200 hover:border-[#2C5E43] p-2.5 rounded-xl transition-colors ${theme.cardClass}`}
                >
                  <div>
                    <p className="font-bold text-sm text-slate-800">{getAnimalDisplayTag(a)}{a.etat_sante === 'quarantaine' && ' · Quarantaine — ration séparée'}</p>
                    <p className="text-[10px] text-gray-600">
                      {a.race} • {a.poids_initial} {uiText("kg")}
                      {a.est_gestante ? ' • 🤰 Gestante' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${theme.badgeClass}`}>
                      {theme.labelFr}
                    </span>
                    {theme.ageBadge && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${theme.ageBadge.badgeClass}`}>
                        {theme.ageBadge.labelFr}
                      </span>
                    )}
                    <span className="text-[10px] font-bold text-[#2C5E43] bg-white/80 border border-green-200 px-2 py-0.5 rounded">
                      {uiText("Modifier ›")}
                    </span>
                  </div>
                </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {editingAnimal && (
        <AnimalEditModal
          animal={editingAnimal}
          onClose={() => setEditingAnimal(null)}
          onSaved={async () => {
            await loadLotsAndOrphans();
            if (selectedLot?.id !== undefined) {
              const refreshedLot = await db.lots.get(selectedLot.id);
              if (refreshedLot) {
                setSelectedLot(refreshedLot);
                const refreshedMembers = await db.animals.where('id').anyOf(refreshedLot.animal_ids).toArray();
                setAnimauxDuLot(refreshedMembers);
              } else {
                setSelectedLot(null);
              }
            }
          }}
        />
      )}
      {activeLotForSolver !== null && (
        <div className="fixed inset-0 z-[60] overflow-y-auto">
          <LotRationSolver lotId={activeLotForSolver} onBack={() => setActiveLotForSolver(null)} />
        </div>
      )}
    </div>
  );
};
