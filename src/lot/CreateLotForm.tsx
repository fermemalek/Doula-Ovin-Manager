// src/lot/CreateLotForm.tsx
import { useState, useEffect, useMemo } from 'react';
import { db, type Animal } from '../db';
import { calculateAnimalNeeds } from '../purchase/inraEngine';

const calculateAgeInMonths = (dateString: string | undefined): number => {
  if (!dateString) return 0;
  return Math.floor((new Date().getTime() - new Date(dateString).getTime()) / (1000 * 60 * 60 * 24 * 30.44));
};

export const CreateLotForm = () => {
  const [stockAnimals, setStockAnimals] = useState<Animal[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [nomLot, setNomLot] = useState('');
  const [typeLot, setTypeLot] = useState<'engraissement' | 'reproduction'>('engraissement');
  const [alerteEngraissement, setAlerteEngraissement] = useState(false);

  useEffect(() => {
    const load = async () => {
      const stock = await db.animals.where('statut').equals('stock').toArray();
      setStockAnimals(stock);
      const malesEligibles = stock.filter(a => a.sexe === 'male' && a.poids_initial >= 35);
      if (malesEligibles.length >= 5) setAlerteEngraissement(true);
    };
    load();
  }, []);

  const filteredAnimals = useMemo(() => {
    if (typeLot === 'reproduction') {
      return stockAnimals.filter(a => 
        a.sexe === 'femelle' && 
        a.poids_initial >= 45 && 
        calculateAgeInMonths(a.date_naissance) >= 8
      );
    }
    return stockAnimals;
  }, [stockAnimals, typeLot]);

  // Calculs dynamiques magiques
  const statsLot = useMemo(() => {
    const selectionnes = stockAnimals.filter(a => selectedIds.has(a.id));
    const effectif = selectionnes.length;
    const poidsTotal = selectionnes.reduce((sum, a) => sum + a.poids_initial, 0);
    const poidsMoyen = effectif > 0 ? poidsTotal / effectif : 0;
    const besoins = calculateAnimalNeeds(poidsMoyen); // Réutilisation du moteur INRA !
    return { effectif, poidsMoyen, besoins };
  }, [stockAnimals, selectedIds]);

  const toggleSelection = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const handleSelectAll = () => {
    if (selectedIds.size === filteredAnimals.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAnimals.map(a => a.id)));
    }
  };

  const handleCreateLot = async () => {
    if (!nomLot || statsLot.effectif === 0) {
      return alert("Remplissez le nom et sélectionnez au moins 1 animal.");
    }
    
    try {
      // 1. Créer le lot dans la base
      await db.lots.add({
        nom: nomLot,
        type: typeLot,
        poids_moyen_W: statsLot.poidsMoyen,
        effectif_N: statsLot.effectif,
        animal_ids: Array.from(selectedIds),
        date_creation: new Date().toISOString()
      });

      // 2. Mettre à jour le statut de tous les animaux sélectionnés
      const nouveauStatut = typeLot === 'engraissement' ? 'engraissement' : 'reproduction';
      for (const id of selectedIds) {
        await db.animals.update(id, { statut: nouveauStatut });
      }

      alert(`Lot "${nomLot}" créé avec ${statsLot.effectif} animaux !`);
      
      // Retirer les animaux sélectionnés de la liste affichée
      setStockAnimals(prev => prev.filter(a => !selectedIds.has(a.id)));
      setSelectedIds(new Set());
      setNomLot('');
    } catch (error) {
      alert("Erreur lors de la création du lot.");
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-[#2C5E43] text-white p-4 sticky top-0 z-10 shadow-md">
        <h1 className="text-lg font-bold">Créer un Nouveau Lot</h1>
        <p className="text-xs text-green-200">Sélectionnez les animaux en réserve</p>
      </header>

      <div className="p-4 space-y-4">
        {/* Infos du Lot */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Paramètres du Lot</h2>
          
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Nom du Lot *</label>
            <input 
              type="text" 
              value={nomLot} 
              onChange={e => setNomLot(e.target.value)} 
              placeholder="Ex: Lot Engraissement A, Béliers repro..." 
              className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" 
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Type de Lot</label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <button 
                type="button"
                onClick={() => setTypeLot('engraissement')} 
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${typeLot === 'engraissement' ? 'bg-[#2C5E43] text-white border-[#2C5E43]' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
              >
                🌾 Engraissement
              </button>
              <button 
                type="button"
                onClick={() => setTypeLot('reproduction')} 
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${typeLot === 'reproduction' ? 'bg-[#2C5E43] text-white border-[#2C5E43]' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
              >
                🐏 Reproduction
              </button>
            </div>
            {typeLot === 'reproduction' && alerteEngraissement && (
              <div className="bg-orange-100 border-l-4 border-orange-500 text-orange-800 p-3 rounded-r-lg text-xs mt-3">
                <p className="font-bold">Opportunité d'Engraissement</p>
                <p className="mt-1">Des mâles éligibles sont disponibles en réserve.</p>
              </div>
            )}
            {typeLot === 'reproduction' && (
              <div className="bg-blue-50 border border-blue-200 text-blue-800 p-2 rounded-xl text-xs text-center mt-3">
                Filtre actif : Femelles ≥ 45 kg et &gt; 8 mois uniquement.
              </div>
            )}
          </div>
        </div>

        {/* Synthèse / Calculs INRA en direct */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3 border-l-4 border-[#2C5E43]">
          <h2 className="text-sm font-bold text-gray-800">Synthèse du Lot</h2>
          
          <div className="grid grid-cols-2 gap-4 text-center bg-gray-50 p-3 rounded-lg">
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase">Effectif (N)</p>
              <p className="text-xl font-extrabold text-[#2C5E43]">{statsLot.effectif} tête{statsLot.effectif > 1 ? 's' : ''}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase">Poids Moyen (W)</p>
              <p className="text-xl font-extrabold text-[#2C5E43]">{statsLot.poidsMoyen.toFixed(1)} kg</p>
            </div>
          </div>

          {statsLot.besoins && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Besoins Journaliers Estimés (Par Tête)</p>
              <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50/50 p-2.5 rounded-lg border border-gray-100">
                <div className="flex justify-between">
                  <span className="text-gray-500">Énergie (UFL) :</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.uflJour}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Azote (PDI) :</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.pdiJour} g</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Calcium (Ca) :</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.calciumJour} g</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Phosphore (P) :</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.phosphoreJour} g</span>
                </div>
                <div className="col-span-2 border-t pt-1 mt-1 flex justify-between">
                  <span className="text-gray-500">Ingestion (Kg MS) :</span>
                  <span className="font-bold text-[#2C5E43]">{statsLot.besoins.capaciteIngestionKgMS} kg MS/jour</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sélection des Animaux */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Animaux Disponibles ({filteredAnimals.length})</h2>
            {filteredAnimals.length > 0 && (
              <button 
                type="button" 
                onClick={handleSelectAll} 
                className="text-xs text-[#2C5E43] font-bold hover:underline"
              >
                {selectedIds.size === filteredAnimals.length ? "Tout désélectionner" : "Tout sélectionner"}
              </button>
            )}
          </div>

          {filteredAnimals.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">Aucun animal disponible en réserve (stock).</p>
          ) : (
            <div className="divide-y divide-gray-100 max-h-[350px] overflow-y-auto pr-1">
              {filteredAnimals.map(a => {
                const isSelected = selectedIds.has(a.id);
                return (
                  <div 
                    key={a.id} 
                    onClick={() => toggleSelection(a.id)}
                    className={`flex items-center justify-between py-3 cursor-pointer transition-colors ${isSelected ? 'bg-green-50/30' : ''}`}
                  >
                    <div className="flex items-center gap-3">
                      <input 
                        type="checkbox" 
                        checked={isSelected} 
                        onChange={() => {}} // Géré par le clic sur le parent
                        className="h-4.5 w-4.5 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300 rounded" 
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800 text-sm">{a.id}</span>
                          {a.sexe === 'male' && <span className="text-[10px] bg-blue-100 text-blue-700 px-1 py-0.2 rounded font-bold">Mâle</span>}
                          {a.sexe === 'femelle' && <span className="text-[10px] bg-pink-100 text-pink-700 px-1 py-0.2 rounded font-bold">Femelle</span>}
                          {!a.sexe && <span className="text-[10px] bg-gray-100 text-gray-700 px-1 py-0.2 rounded font-bold">Non défini</span>}
                        </div>
                        <p className="text-[11px] text-gray-500">{a.race} • {a.poids_initial} kg</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bouton de validation */}
        <button 
          onClick={handleCreateLot} 
          disabled={statsLot.effectif === 0 || !nomLot}
          className="w-full bg-[#2C5E43] text-white font-bold py-3.5 rounded-xl hover:bg-[#245035] disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 shadow-sm"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          Créer le Lot {statsLot.effectif > 0 ? `(${statsLot.effectif} animaux)` : ''}
        </button>
      </div>
    </div>
  );
};
