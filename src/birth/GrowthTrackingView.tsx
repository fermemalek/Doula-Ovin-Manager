// src/birth/GrowthTrackingView.tsx
import { useState, useEffect } from 'react';
import { db, type Animal, type Pesee } from '../db';
import { calculateGrowthAndRoute } from '../utils/growthEngine';

export const GrowthTrackingView = () => {
  const [agneaux, setAgneaux] = useState<(Animal & { pesees: Pesee[] })[]>([]);
  const [selectedAgneau, setSelectedAgneau] = useState<(Animal & { pesees: Pesee[] }) | null>(null);
  const [editP0, setEditP0] = useState('');
  const [editP30, setEditP30] = useState('');
  const [editP90, setEditP90] = useState('');
  const [routingResult, setRoutingResult] = useState<any>(null);

  const handleSelectAgneau = (a: Animal & { pesees: Pesee[] }) => {
    setSelectedAgneau(a);
    setEditP0(a.pesees.find(p => p.type_pesee === 'P0')?.poids?.toString() || '');
    setEditP30(a.pesees.find(p => p.type_pesee === 'P30')?.poids?.toString() || '');
    setEditP90(a.pesees.find(p => p.type_pesee === 'P90')?.poids?.toString() || '');
    setRoutingResult(null);
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    // Charger tous les agneaux nés sur place
    const allAgneaux = await db.animals.where('origine').equals('naissance').toArray();
    // Charger toutes les pesées
    const allPesees = await db.pesees.toArray();
    
    // Associer les pesées à chaque agneau
    const agneauxWithPesees = allAgneaux.map(a => ({
      ...a,
      pesees: allPesees.filter(p => p.animal_id === a.id).sort((a,b) => new Date(a.date_pesee).getTime() - new Date(b.date_pesee).getTime())
    }));

    setAgneaux(agneauxWithPesees);
  };

  const getDaysSinceBirth = (dateString: string) => {
    const birth = new Date(dateString);
    const now = new Date();
    return Math.floor((now.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24));
  };

  const getNextAction = (pesees: Pesee[], daysSinceBirth: number) => {
    const hasP0 = pesees.some(p => p.type_pesee === 'P0');
    const hasP30 = pesees.some(p => p.type_pesee === 'P30');
    const hasP90 = pesees.some(p => p.type_pesee === 'P90');

    if (!hasP0) {
      return { type: 'P0', status: 'missing', label: 'P0 manquant', color: 'bg-red-500' };
    }
    if (!hasP30) {
      if (daysSinceBirth >= 30) return { type: 'P30', status: 'overdue', label: `P30 EN RETARD (J+${daysSinceBirth})`, color: 'bg-red-500 animate-pulse' };
      if (daysSinceBirth >= 28) return { type: 'P30', status: 'urgent', label: `P30 BIENTÔT (J+${daysSinceBirth})`, color: 'bg-orange-500' };
      return { type: 'P30', status: 'waiting', label: `P30 à J+30 (Actuel: J+${daysSinceBirth})`, color: 'bg-gray-400' };
    }
    if (!hasP90) {
      if (daysSinceBirth >= 90) return { type: 'P90', status: 'overdue', label: `P90 EN RETARD (J+${daysSinceBirth})`, color: 'bg-red-500 animate-pulse' };
      if (daysSinceBirth >= 88) return { type: 'P90', status: 'urgent', label: `P90 BIENTÔT (J+${daysSinceBirth})`, color: 'bg-orange-500' };
      return { type: 'P90', status: 'waiting', label: `P90 à J+90 (Actuel: J+${daysSinceBirth})`, color: 'bg-gray-400' };
    }
    return { type: 'done', status: 'done', label: 'Suivi terminé', color: 'bg-green-500' };
  };

  const handleSavePesees = async () => {
    if (!selectedAgneau) return;
    
    // Supprimer toutes les pesées existantes pour cet animal
    await db.pesees.where('animal_id').equals(selectedAgneau.id).delete();
    
    const newPesees: Pesee[] = [];
    
    if (editP0) {
      newPesees.push({
        animal_id: selectedAgneau.id,
        date_pesee: selectedAgneau.pesees.find(p => p.type_pesee === 'P0')?.date_pesee || new Date().toISOString(),
        poids: parseFloat(editP0),
        type_pesee: 'P0'
      });
    }
    if (editP30) {
      newPesees.push({
        animal_id: selectedAgneau.id,
        date_pesee: selectedAgneau.pesees.find(p => p.type_pesee === 'P30')?.date_pesee || new Date().toISOString(),
        poids: parseFloat(editP30),
        type_pesee: 'P30'
      });
    }
    if (editP90) {
      newPesees.push({
        animal_id: selectedAgneau.id,
        date_pesee: selectedAgneau.pesees.find(p => p.type_pesee === 'P90')?.date_pesee || new Date().toISOString(),
        poids: parseFloat(editP90),
        type_pesee: 'P90'
      });
    }
    
    for (const p of newPesees) {
      await db.pesees.add(p);
    }

    if (editP0) {
      await db.animals.update(selectedAgneau.id, { poids_initial: parseFloat(editP0) });
    }
    
    if (editP0 && editP30 && editP90) {
      const p0 = parseFloat(editP0);
      const p30 = parseFloat(editP30);
      const p90 = parseFloat(editP90);
      const result = calculateGrowthAndRoute(p0, p30, p90, selectedAgneau.sexe as 'male' | 'femelle' | '');
      
      await db.animals.update(selectedAgneau.id, { statut: result.route });
      setRoutingResult(result);
    } else {
      // Si on enlève ou modifie les pesées sans que P90 soit complet, on repasse au statut par défaut "stock" s'il avait été routé
      await db.animals.update(selectedAgneau.id, { statut: 'stock' });
      alert("Pesées enregistrées avec succès !");
      closeAndRefresh();
    }
  };

  const closeAndRefresh = () => {
    setSelectedAgneau(null);
    setRoutingResult(null);
    loadData();
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-[#2C5E43] text-white p-4 sticky top-0 z-10 shadow-md">
        <h1 className="text-lg font-bold">Suivi Croissance (P30/P90)</h1>
        <p className="text-xs text-green-200">Calendrier de pesées et routage génétique</p>
      </header>

      <div className="p-4 space-y-3">
        {agneaux.length === 0 ? (
          <p className="text-center text-gray-500 pt-10">Aucun agneau né sur l'exploitation.</p>
        ) : (
          agneaux.map(a => {
            const days = getDaysSinceBirth(a.date_naissance || a.date_arrivee);
            const action = getNextAction(a.pesees, days);
            return (
              <div key={a.id} onClick={() => handleSelectAgneau(a)} className="bg-white p-4 rounded-xl shadow-sm border-l-4 border-gray-200 cursor-pointer active:bg-gray-50">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <p className="font-extrabold text-slate-800">{a.id} <span className="text-xs text-gray-400 font-normal">({a.sexe === 'male' ? 'Mâle' : 'Femelle'})</span></p>
                    <p className="text-xs text-gray-500">J+{days} depuis la naissance</p>
                  </div>
                  <span className={`text-xs font-bold text-white px-2 py-1 rounded-full ${action.color}`}>
                    {action.label}
                  </span>
                </div>
                <div className="flex gap-4 text-xs text-gray-600 border-t pt-2 mt-2">
                  <span>P0: {a.pesees.find(p => p.type_pesee === 'P0')?.poids || '?'} kg</span>
                  <span>P30: {a.pesees.find(p => p.type_pesee === 'P30')?.poids || '...'} kg</span>
                  <span>P90: {a.pesees.find(p => p.type_pesee === 'P90')?.poids || '...'} kg</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* PANNEAU DE SAISIE ET DE ROUTAGE */}
      {selectedAgneau && (
        <div className="absolute inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={closeAndRefresh}></div>
          <div className="relative bg-white rounded-t-3xl p-6 shadow-2xl max-h-[80vh] overflow-y-auto">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4"></div>
            
            {!routingResult ? (
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-2">Gestion des Pesées</h2>
                <p className="text-center text-sm text-gray-500 mb-4">{selectedAgneau.id}</p>
                
                <div className="bg-gray-50 p-4 rounded-xl mb-6 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1 text-center">P0 (Naissance)</label>
                      <input 
                        type="number" 
                        step="0.1" 
                        value={editP0} 
                        onChange={e => setEditP0(e.target.value)} 
                        className="w-full border border-gray-300 rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none" 
                        placeholder="--"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1 text-center">P30 (30j)</label>
                      <input 
                        type="number" 
                        step="0.1" 
                        value={editP30} 
                        onChange={e => setEditP30(e.target.value)} 
                        className="w-full border border-gray-300 rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none" 
                        placeholder="--"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1 text-center">P90 (90j)</label>
                      <input 
                        type="number" 
                        step="0.1" 
                        value={editP90} 
                        onChange={e => setEditP90(e.target.value)} 
                        className="w-full border border-gray-300 rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none" 
                        placeholder="--"
                      />
                    </div>
                  </div>
                </div>

                <button onClick={handleSavePesees} className="w-full bg-[#2C5E43] text-white font-bold py-4 rounded-xl shadow-md hover:bg-[#245035] transition-colors">
                  Enregistrer les pesées
                </button>
              </>
            ) : (
              /* AFFICHAGE DU RÉSULTAT DU ROUTAGE AUTO */
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-4">Analyse Terminée !</h2>
                <div className={`text-center p-6 rounded-2xl mb-4 ${routingResult.routeColor}`}>
                  <p className="font-black text-xl mb-2">{routingResult.routeLabel}</p>
                  <p className="text-sm opacity-90">{routingResult.routeDetails}</p>
                </div>
                
                <div className="bg-gray-50 p-4 rounded-xl space-y-2 mb-4 text-sm">
                  <div className="flex justify-between"><span>GMQ P0-P30 :</span><b>{routingResult.gmq1} g/j</b></div>
                  <div className="flex justify-between"><span>GMQ P30-P90 :</span><b>{routingResult.gmq2} g/j</b></div>
                  <div className="flex justify-between border-t pt-2 mt-2 text-base"><span className="font-bold">GMQ Global :</span><b className="text-[#2C5E43]">{routingResult.gmqGlobal} g/j</b></div>
                </div>

                <button onClick={closeAndRefresh} className="w-full bg-[#2C5E43] text-white font-bold py-4 rounded-xl">
                  Fermer et mettre à jour le troupeau
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
