import { uiText } from '../utils/uiText';
import { useLanguage } from '../context/LanguageContext';
// src/lot/CreateLotForm.tsx
import { useState, useEffect, useMemo } from 'react';
import { db, type Animal } from '../db';
import { calculateAnimalNeeds } from '../purchase/inraEngine';
import { getAnimalDisplayTag } from '../utils/earTag';
import { getAnimalVisualTheme } from '../utils/animalColors';
import { AnimalColorLegend } from '../components/AnimalColorLegend';

const calculateAgeInMonths = (dateString: string | undefined): number => {
  if (!dateString) return 0;
  return Math.floor((new Date().getTime() - new Date(dateString).getTime()) / (1000 * 60 * 60 * 24 * 30.44));
};

export const CreateLotForm = () => {
  const isAr = useLanguage().language === 'ar';
  const [stockAnimals, setStockAnimals] = useState<Animal[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [nomLot, setNomLot] = useState('');
  const [typeLot, setTypeLot] = useState<'engraissement' | 'reproduction'>('engraissement');
  const [alerteEngraissement, setAlerteEngraissement] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      const [allAnimals, allLots] = await Promise.all([
        db.animals.toArray(),
        db.lots.toArray()
      ]);
      const assignedIds = new Set<string>();
      for (const l of allLots) {
        for (const id of l.animal_ids) assignedIds.add(id);
      }
      // Animaux en réserve (stock) + éventuels animaux affectés reproduction/engraissement hors lot
      const disponibles = allAnimals.filter(
        a =>
          a.etat_sante !== 'quarantaine' && (a.statut === 'stock' ||
          ((a.statut === 'reproduction' || a.statut === 'engraissement') && !assignedIds.has(a.id)))
      );
      setStockAnimals(disponibles);
      const malesEligibles = disponibles.filter(a => a.sexe === 'male' && a.poids_initial >= 35);
      if (malesEligibles.length >= 5) setAlerteEngraissement(true);
    };
    load();
  }, []);

  const filteredAnimals = useMemo(() => {
    if (typeLot === 'reproduction') {
      // Accepter à la fois les brebis ET les béliers reproducteurs (≥ 45 kg et ≥ 8 mois, ou adultes sans date de naissance)
      return stockAnimals.filter(a => {
        if (a.statut === 'engraissement') return false;
        const ageOk = !a.date_naissance || calculateAgeInMonths(a.date_naissance) >= 8;
        return a.poids_initial >= 45 && ageOk;
      });
    }
    return stockAnimals.filter(a => a.statut !== 'reproduction');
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
    if (isSaving) return;
    if (!nomLot.trim() || statsLot.effectif === 0) {
      return alert(isAr ? "أدخل اسم المجموعة واختر حيوانًا واحدًا على الأقل." : "Remplissez le nom et sélectionnez au moins 1 animal.");
    }

    const idsArray = Array.from(selectedIds);
    const nouveauStatut = typeLot === 'engraissement' ? 'engraissement' : 'reproduction';

    setIsSaving(true);
    try {
      // Transaction atomique : crée le lot ET met à jour TOUS les animaux ensemble (aucune affectation partielle)
      await db.transaction('rw', db.lots, db.animals, async () => {
        const members = await db.animals.bulkGet(idsArray);
        if (members.some(a => !a || a.etat_sante === 'quarantaine'))
          throw Error('Animal indisponible ou en quarantaine. Actualisez la liste.');
        await db.lots.add({
          nom: nomLot.trim(),
          type: typeLot,
          poids_moyen_W: statsLot.poidsMoyen,
          effectif_N: idsArray.length,
          animal_ids: idsArray,
          date_creation: new Date().toISOString()
        });

        await Promise.all(
          idsArray.map(id => db.animals.update(id, { statut: nouveauStatut }))
        );
      });

      alert(`Lot "${nomLot.trim()}" créé avec ${idsArray.length} animaux !`);

      // Retirer les animaux sélectionnés de la liste affichée
      setStockAnimals(prev => prev.filter(a => !selectedIds.has(a.id)));
      setSelectedIds(new Set());
      setNomLot('');
    } catch (error) {
      console.error('Erreur création lot:', error);
      alert(uiText("Erreur lors de la création du lot."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-[#2C5E43] text-white p-4 pl-14 sticky top-0 z-10 shadow-md">
        <h1 className="text-lg font-bold">{isAr ? "إنشاء مجموعة جديدة" : "Créer un Nouveau Lot"}</h1>
        <p className="text-xs text-green-200">{uiText("Sélectionnez les animaux en réserve")}</p>
      </header>

      <div className="p-4 space-y-4">
        {/* Infos du Lot */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">{uiText("Paramètres du Lot")}</h2>
          
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">{isAr ? "اسم المجموعة *" : "Nom du Lot *"}</label>
            <input 
              type="text" 
              value={nomLot} 
              onChange={e => setNomLot(e.target.value)} 
              placeholder={isAr ? "مثال مجموعة التسمين أو كباش التناسل" : "Ex: Lot Engraissement A, Béliers repro..."}
              className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" 
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">{uiText("Type de Lot")}</label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <button 
                type="button"
                onClick={() => { setTypeLot('engraissement'); setSelectedIds(new Set()); }} 
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${typeLot === 'engraissement' ? 'bg-[#2C5E43] text-white border-[#2C5E43]' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
              >
                {isAr ? "🌾 التسمين" : "🌾 Engraissement"}
              </button>
              <button 
                type="button"
                onClick={() => { setTypeLot('reproduction'); setSelectedIds(new Set()); }} 
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${typeLot === 'reproduction' ? 'bg-[#2C5E43] text-white border-[#2C5E43]' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
              >
                {isAr ? "🐏 التناسل" : "🐏 Reproduction"}
              </button>
            </div>
            {typeLot === 'reproduction' && alerteEngraissement && (
              <div className="bg-orange-100 border-l-4 border-orange-500 text-orange-800 p-3 rounded-r-lg text-xs mt-3">
                <p className="font-bold">{isAr ? "فرصة للتسمين" : "Opportunité d'Engraissement"}</p>
                <p className="mt-1">{uiText("Des mâles éligibles sont disponibles en réserve.")}</p>
              </div>
            )}
            {typeLot === 'reproduction' && (
              <div className="bg-blue-50 border border-blue-200 text-blue-800 p-2 rounded-xl text-xs text-center mt-3">
                {uiText("Filtre actif : Brebis et Béliers reproducteurs ≥ 45 kg (≥ 8 mois).")}
              </div>
            )}
          </div>
        </div>

        {/* Synthèse / Calculs INRA en direct */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3 border-l-4 border-[#2C5E43]">
          <h2 className="text-sm font-bold text-gray-800">{uiText("Synthèse du Lot")}</h2>
          
          <div className="grid grid-cols-2 gap-4 text-center bg-gray-50 p-3 rounded-lg">
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase">{uiText("Effectif (N)")}</p>
              <p className="text-xl font-extrabold text-[#2C5E43]">{statsLot.effectif} {uiText("tête")}{statsLot.effectif > 1 ? 's' : ''}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase">{uiText("Poids Moyen (W)")}</p>
              <p className="text-xl font-extrabold text-[#2C5E43]">{statsLot.poidsMoyen.toFixed(1)} {uiText("kg")}</p>
            </div>
          </div>

          {statsLot.besoins && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">{uiText("Besoins Journaliers Estimés (Par Tête)")}</p>
              <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50/50 p-2.5 rounded-lg border border-gray-100">
                <div className="flex justify-between">
                  <span className="text-gray-500">{isAr ? "الطاقة (UFL)" : "Énergie (UFL) :"}</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.uflJour}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">{uiText("Azote (PDI) :")}</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.pdiJour} g</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">{uiText("Calcium (Ca) :")}</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.calciumJour} g</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">{uiText("Phosphore (P) :")}</span>
                  <span className="font-bold text-gray-700">{statsLot.besoins.phosphoreJour} g</span>
                </div>
                <div className="col-span-2 border-t pt-1 mt-1 flex justify-between">
                  <span className="text-gray-500">{uiText("Ingestion (Kg MS) :")}</span>
                  <span className="font-bold text-[#2C5E43]">{statsLot.besoins.capaciteIngestionKgMS} {uiText("kg MS/jour")}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sélection des Animaux */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">{uiText("Animaux Disponibles (")}{filteredAnimals.length})</h2>
            {filteredAnimals.length > 0 && (
              <button 
                type="button" 
                onClick={handleSelectAll} 
                className="text-xs text-[#2C5E43] font-bold hover:underline"
              >
                {isAr ? (selectedIds.size === filteredAnimals.length ? 'إلغاء تحديد الكل' : 'تحديد الكل') : selectedIds.size === filteredAnimals.length ? "Tout désélectionner" : "Tout sélectionner"}
              </button>
            )}
          </div>

          {filteredAnimals.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">{isAr ? "لا توجد حيوانات متاحة في الاحتياط." : "Aucun animal disponible en réserve (stock)."}</p>
          ) : (
            <div className="space-y-1.5 max-h-[350px] overflow-y-auto pr-1">
              <AnimalColorLegend />
              {filteredAnimals.map(a => {
                const isSelected = selectedIds.has(a.id);
                const theme = getAnimalVisualTheme(a);
                return (
                  <div 
                    key={a.id} 
                    onClick={() => toggleSelection(a.id)}
                    className={`flex items-center justify-between py-2.5 px-2.5 rounded-xl border border-gray-200 cursor-pointer transition-colors ${theme.cardClass} ${isSelected ? 'ring-2 ring-[#2C5E43]' : ''}`}
                  >
                    <div className="flex items-center gap-3">
                      <input 
                        type="checkbox" 
                        checked={isSelected} 
                        onChange={() => {}} // Géré par le clic sur le parent
                        className="h-4.5 w-4.5 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300 rounded" 
                      />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-800 text-sm">{getAnimalDisplayTag(a)}{a.etat_sante === 'malade' && (isAr ? ' · مريض' : ' · Malade')}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${theme.badgeClass}`}>
                            {isAr ? theme.labelAr : theme.labelFr}
                          </span>
                          {theme.ageBadge && (
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${theme.ageBadge.badgeClass}`}>
                              {isAr ? theme.ageBadge.labelAr : theme.ageBadge.labelFr}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-600">{a.race} • {a.poids_initial} {uiText("kg")}</p>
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
          disabled={isSaving || statsLot.effectif === 0 || !nomLot.trim()}
          className="w-full bg-[#2C5E43] text-white font-bold py-3.5 rounded-xl hover:bg-[#245035] disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 shadow-sm"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          {isAr ? (isSaving ? 'جارٍ الحفظ…' : 'إنشاء المجموعة (' + statsLot.effectif + ')') : isSaving ? 'Enregistrement du lot...' : `Créer le Lot ${statsLot.effectif > 0 ? `(${statsLot.effectif} animaux)` : ''}`}
        </button>
      </div>
    </div>
  );
};
