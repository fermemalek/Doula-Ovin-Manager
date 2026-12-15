// src/birth/GrowthTrackingView.tsx
import { useState, useEffect } from 'react';
import { db, type Animal, type Pesee } from '../db';
import { calculateGrowthAndRoute, type GrowthResult } from '../utils/growthEngine';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const MIN_DAYS_FOR_P30 = 15;
const MIN_DAYS_FOR_P90 = 60;
const MIN_DAYS_BETWEEN_P30_P90 = 30;

export const GrowthTrackingView = () => {
  const [agneaux, setAgneaux] = useState<(Animal & { pesees: Pesee[] })[]>([]);
  const [selectedAgneau, setSelectedAgneau] = useState<(Animal & { pesees: Pesee[] }) | null>(null);
  const [editP0, setEditP0] = useState('');
  const [editP30, setEditP30] = useState('');
  const [editP90, setEditP90] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [routingResult, setRoutingResult] = useState<GrowthResult | null>(null);

  const handleSelectAgneau = (a: Animal & { pesees: Pesee[] }) => {
    setSelectedAgneau(a);
    setEditP0(a.pesees.find(p => p.type_pesee === 'P0')?.poids?.toString() || '');
    setEditP30(a.pesees.find(p => p.type_pesee === 'P30')?.poids?.toString() || '');
    setEditP90(a.pesees.find(p => p.type_pesee === 'P90')?.poids?.toString() || '');
    setErrorMsg(null);
    setRoutingResult(null);
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const [allAgneaux, allPesees] = await Promise.all([
      db.animals.where('origine').equals('naissance').toArray(),
      db.pesees.toArray()
    ]);

    const agneauxWithPesees = allAgneaux.map(a => ({
      ...a,
      pesees: allPesees
        .filter(p => p.animal_id === a.id)
        .sort((x, y) => new Date(x.date_pesee).getTime() - new Date(y.date_pesee).getTime())
    }));

    setAgneaux(agneauxWithPesees);
  };

  const getDaysSinceBirth = (dateString: string) => {
    const birth = new Date(dateString);
    const now = new Date();
    return Math.max(0, Math.floor((now.getTime() - birth.getTime()) / MS_PER_DAY));
  };

  const getNextAction = (pesees: Pesee[], daysSinceBirth: number, statut?: Animal['statut']) => {
    if (statut === 'decede') {
      return { type: 'done', status: 'done', label: 'Décédé', color: 'bg-slate-600' };
    }
    const hasP0 = pesees.some(p => p.type_pesee === 'P0');
    const hasP30 = pesees.some(p => p.type_pesee === 'P30');
    const hasP90 = pesees.some(p => p.type_pesee === 'P90');

    if (!hasP0) {
      return { type: 'P0', status: 'missing', label: 'P0 manquant', color: 'bg-red-500' };
    }
    if (!hasP30) {
      if (daysSinceBirth >= 30)
        return { type: 'P30', status: 'overdue', label: `P30 EN RETARD (J+${daysSinceBirth})`, color: 'bg-red-500 animate-pulse' };
      if (daysSinceBirth >= 28)
        return { type: 'P30', status: 'urgent', label: `P30 BIENTÔT (J+${daysSinceBirth})`, color: 'bg-orange-500' };
      return { type: 'P30', status: 'waiting', label: `P30 à J+30 (Actuel: J+${daysSinceBirth})`, color: 'bg-gray-400' };
    }
    if (!hasP90) {
      if (daysSinceBirth >= 90)
        return { type: 'P90', status: 'overdue', label: `P90 EN RETARD (J+${daysSinceBirth})`, color: 'bg-red-500 animate-pulse' };
      if (daysSinceBirth >= 88)
        return { type: 'P90', status: 'urgent', label: `P90 BIENTÔT (J+${daysSinceBirth})`, color: 'bg-orange-500' };
      return { type: 'P90', status: 'waiting', label: `P90 à J+90 (Actuel: J+${daysSinceBirth})`, color: 'bg-gray-400' };
    }
    return { type: 'done', status: 'done', label: 'Suivi terminé', color: 'bg-green-500' };
  };

  const handleSavePesees = async () => {
    if (!selectedAgneau || selectedAgneau.statut === 'decede') return;
    setErrorMsg(null);

    const trimmedP0 = editP0.trim();
    const trimmedP30 = editP30.trim();
    const trimmedP90 = editP90.trim();

    const p0Val = trimmedP0 ? parseFloat(trimmedP0) : null;
    const p30Val = trimmedP30 ? parseFloat(trimmedP30) : null;
    const p90Val = trimmedP90 ? parseFloat(trimmedP90) : null;

    // 1. Validation des poids (refuser 0 ou négatifs)
    if (p0Val !== null && (isNaN(p0Val) || p0Val <= 0)) {
      setErrorMsg('Le poids P0 (naissance) doit être strictement supérieur à 0 kg.');
      return;
    }
    if (p30Val !== null && (isNaN(p30Val) || p30Val <= 0)) {
      setErrorMsg('Le poids P30 doit être strictement supérieur à 0 kg.');
      return;
    }
    if (p90Val !== null && (isNaN(p90Val) || p90Val <= 0)) {
      setErrorMsg('Le poids P90 doit être strictement supérieur à 0 kg.');
      return;
    }

    // 2. Ordre logique des pesées
    if (p30Val !== null && p0Val === null) {
      setErrorMsg('Veuillez enregistrer le poids P0 (naissance) avant P30.');
      return;
    }
    if (p90Val !== null && p30Val === null) {
      setErrorMsg('Veuillez enregistrer le poids P30 avant P90.');
      return;
    }

    // 3. Validation des dates réelles et de l'âge minimal
    const nowIso = new Date().toISOString();
    const existingP0 = selectedAgneau.pesees.find(p => p.type_pesee === 'P0');
    const existingP30 = selectedAgneau.pesees.find(p => p.type_pesee === 'P30');
    const existingP90 = selectedAgneau.pesees.find(p => p.type_pesee === 'P90');

    const dateP0 = existingP0?.date_pesee || selectedAgneau.date_naissance || selectedAgneau.date_arrivee || nowIso;
    const dateP30 = existingP30?.date_pesee || nowIso;
    const dateP90 = existingP90?.date_pesee || nowIso;

    const daysP0toP30 = Math.floor((new Date(dateP30).getTime() - new Date(dateP0).getTime()) / MS_PER_DAY);
    const daysP0toP90 = Math.floor((new Date(dateP90).getTime() - new Date(dateP0).getTime()) / MS_PER_DAY);
    const daysP30toP90 = Math.floor((new Date(dateP90).getTime() - new Date(dateP30).getTime()) / MS_PER_DAY);

    if (p30Val !== null && daysP0toP30 < MIN_DAYS_FOR_P30) {
      setErrorMsg(
        `Pesée P30 impossible si tôt : l'agneau n'a que J+${Math.max(0, daysP0toP30)} (minimum J+${MIN_DAYS_FOR_P30} requis).`
      );
      return;
    }

    if (p90Val !== null && (daysP0toP90 < MIN_DAYS_FOR_P90 || daysP30toP90 < MIN_DAYS_BETWEEN_P30_P90)) {
      setErrorMsg(
        `Pesée P90 impossible si tôt : l'agneau n'a que J+${Math.max(0, daysP0toP90)} (minimum J+${MIN_DAYS_FOR_P90} et au moins ${MIN_DAYS_BETWEEN_P30_P90} jours après P30).`
      );
      return;
    }

    // 4. Sauvegarde atomique ciblée de P0, P30, P90 uniquement, après relecture du statut EN VIGUEUR
    let blockedByDeath = false;
    await db.transaction('rw', db.animals, db.pesees, async () => {
      const freshAnimal = await db.animals.get(selectedAgneau.id);
      if (!freshAnimal || freshAnimal.statut === 'decede') {
        blockedByDeath = true;
        return;
      }

      const freshPesees = await db.pesees.where('animal_id').equals(selectedAgneau.id).toArray();
      const liveP0 = freshPesees.find(p => p.type_pesee === 'P0');
      const liveP30 = freshPesees.find(p => p.type_pesee === 'P30');
      const liveP90 = freshPesees.find(p => p.type_pesee === 'P90');

      const upsertOrDeletePesee = async (
        existing: Pesee | undefined,
        type: 'P0' | 'P30' | 'P90',
        poids: number | null,
        datePesee: string
      ) => {
        if (poids !== null) {
          if (existing?.id !== undefined) {
            await db.pesees.update(existing.id, { poids, date_pesee: datePesee });
          } else {
            await db.pesees.add({
              animal_id: selectedAgneau.id,
              date_pesee: datePesee,
              poids,
              type_pesee: type
            });
          }
        } else if (existing?.id !== undefined) {
          await db.pesees.delete(existing.id);
        }
      };

      await upsertOrDeletePesee(liveP0, 'P0', p0Val, dateP0);
      await upsertOrDeletePesee(liveP30, 'P30', p30Val, dateP30);
      await upsertOrDeletePesee(liveP90, 'P90', p90Val, dateP90);

      if (p0Val !== null) {
        await db.animals.update(selectedAgneau.id, { poids_initial: p0Val });
      }
    });

    if (blockedByDeath) {
      alert("Action refusée : cet animal a été déclaré décédé.");
      closeAndRefresh();
      return;
    }

    // 5. Si P0 + P30 + P90 complets : calculer la recommandation SANS modifier le statut automatiquement
    if (p0Val !== null && p30Val !== null && p90Val !== null) {
      const result = calculateGrowthAndRoute(
        p0Val,
        p30Val,
        p90Val,
        selectedAgneau.sexe as 'male' | 'femelle' | '',
        { dateP0, dateP30, dateP90 }
      );
      setRoutingResult(result);
    } else {
      alert('Pesées enregistrées avec succès !');
      closeAndRefresh();
    }
  };

  const handleConfirmRouting = async () => {
    if (!selectedAgneau || !routingResult) return;
    let blockedByDeath = false;
    await db.transaction('rw', db.animals, async () => {
      const freshAnimal = await db.animals.get(selectedAgneau.id);
      if (!freshAnimal || freshAnimal.statut === 'decede') {
        blockedByDeath = true;
        return;
      }
      await db.animals.update(selectedAgneau.id, { statut: routingResult.route });
    });
    if (blockedByDeath) {
      alert("Classement refusé : cet animal a été déclaré décédé.");
    }
    closeAndRefresh();
  };

  const closeAndRefresh = () => {
    setSelectedAgneau(null);
    setRoutingResult(null);
    setErrorMsg(null);
    loadData();
  };

  const getStatutLabel = (statut: Animal['statut']) => {
    switch (statut) {
      case 'engraissement':
        return 'Engraissement';
      case 'reproduction':
        return 'Reproduction';
      case 'revente':
        return 'Revente';
      case 'selection_race':
        return 'Sélection de race';
      case 'decede':
        return 'Décédé';
      default:
        return 'Réserve (Stock)';
    }
  };

  const selectedAgeDays = selectedAgneau
    ? getDaysSinceBirth(selectedAgneau.date_naissance || selectedAgneau.date_arrivee)
    : 0;

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-[#2C5E43] text-white p-4 pl-14 sticky top-0 z-10 shadow-md">
        <h1 className="text-lg font-bold">Suivi Croissance (P30/P90)</h1>
        <p className="text-xs text-green-200">Calendrier de pesées et recommandation de classement</p>
      </header>

      <div className="p-4 space-y-3">
        {agneaux.length === 0 ? (
          <p className="text-center text-gray-500 pt-10">Aucun agneau né sur l'exploitation.</p>
        ) : (
          agneaux.map(a => {
            const days = getDaysSinceBirth(a.date_naissance || a.date_arrivee);
            const action = getNextAction(a.pesees, days, a.statut);
            const p0Rec = a.pesees.find(p => p.type_pesee === 'P0');
            const p30Rec = a.pesees.find(p => p.type_pesee === 'P30');
            const p90Rec = a.pesees.find(p => p.type_pesee === 'P90');

            const liveGrowth =
              p0Rec && p30Rec
                ? calculateGrowthAndRoute(
                    p0Rec.poids,
                    p30Rec.poids,
                    p90Rec?.poids ?? null,
                    a.sexe as 'male' | 'femelle' | '',
                    {
                      dateP0: p0Rec.date_pesee,
                      dateP30: p30Rec.date_pesee,
                      dateP90: p90Rec?.date_pesee
                    }
                  )
                : null;

            return (
              <div
                key={a.id}
                onClick={() => handleSelectAgneau(a)}
                className="bg-white p-4 rounded-xl shadow-sm border-l-4 border-gray-200 cursor-pointer active:bg-gray-50"
              >
                <div className="flex justify-between items-start gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="font-extrabold text-slate-800">
                      {a.id}{' '}
                      <span className="text-xs text-gray-400 font-normal">
                        ({a.sexe === 'male' ? 'Mâle' : 'Femelle'})
                      </span>
                    </p>
                    <p className="text-xs text-gray-500">
                      J+{days} • Statut : <span className="font-semibold text-slate-700">{getStatutLabel(a.statut)}</span>
                    </p>
                  </div>
                  <span className={`text-xs font-bold text-white px-2 py-1 rounded-full flex-shrink-0 ${action.color}`}>
                    {action.label}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-gray-600 border-t pt-2 mt-2">
                  <span>P0: {p0Rec?.poids ?? '?'} kg</span>
                  <span>P30: {p30Rec?.poids ?? '...'} kg</span>
                  <span>P90: {p90Rec?.poids ?? '...'} kg</span>
                  {liveGrowth?.gmqGlobal !== null && liveGrowth?.gmqGlobal !== undefined ? (
                    <span className="font-bold text-[#2C5E43]">
                      GMQ: {liveGrowth.gmqGlobal} g/j ({liveGrowth.daysGlobal}j)
                    </span>
                  ) : liveGrowth?.gmq1 !== null && liveGrowth?.gmq1 !== undefined ? (
                    <span className="font-bold text-slate-700">
                      GMQ P0-P30: {liveGrowth.gmq1} g/j ({liveGrowth.days1}j)
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* PANNEAU DE SAISIE ET DE RECOMMANDATION */}
      {selectedAgneau && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={closeAndRefresh}></div>
          <div className="relative bg-white rounded-t-3xl p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4"></div>

            {selectedAgneau.statut === 'decede' ? (
              /* MODE LECTURE SEULE POUR UN AGNEAU DÉCÉDÉ */
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">
                  Historique des Pesées (Lecture seule)
                </h2>
                <p className="text-center text-sm text-gray-500 mb-4">
                  {selectedAgneau.id} • <span className="font-bold text-slate-700">Décédé</span>
                  {selectedAgneau.date_deces ? ` le ${selectedAgneau.date_deces}` : ''}
                </p>

                {selectedAgneau.cause_deces && (
                  <div className="bg-slate-100 text-slate-700 text-xs font-medium p-3 rounded-xl mb-4 text-center">
                    Cause : {selectedAgneau.cause_deces}
                  </div>
                )}

                <div className="bg-gray-50 p-4 rounded-xl mb-5 space-y-2 text-sm">
                  {selectedAgneau.pesees.length === 0 ? (
                    <p className="text-center text-xs text-gray-400">Aucune pesée enregistrée.</p>
                  ) : (
                    selectedAgneau.pesees.map((p, idx) => (
                      <div key={p.id ?? idx} className="flex justify-between items-center py-1 border-b border-gray-200/60 last:border-0">
                        <span className="font-bold text-gray-700">{p.type_pesee}</span>
                        <span className="text-xs text-gray-400">
                          {new Date(p.date_pesee).toLocaleDateString('fr-FR')}
                        </span>
                        <span className="font-extrabold text-slate-800">{p.poids} kg</span>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={closeAndRefresh}
                  className="w-full bg-slate-800 text-white font-bold py-3.5 rounded-xl"
                >
                  Fermer
                </button>
              </>
            ) : !routingResult ? (
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">
                  Gestion des Pesées
                </h2>
                <p className="text-center text-sm text-gray-500 mb-4">
                  {selectedAgneau.id} • Âge : J+{selectedAgeDays}
                </p>

                {errorMsg && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl mb-4">
                    {errorMsg}
                  </div>
                )}

                <div className="bg-gray-50 p-4 rounded-xl mb-6 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1 text-center">
                        P0 (Naissance)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editP0}
                        onChange={e => setEditP0(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none"
                        placeholder="--"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1 text-center">
                        P30 (≥ J+15)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editP30}
                        onChange={e => setEditP30(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none"
                        placeholder="--"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1 text-center">
                        P90 (≥ J+60)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editP90}
                        onChange={e => setEditP90(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none"
                        placeholder="--"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSavePesees}
                  className="w-full bg-[#2C5E43] text-white font-bold py-4 rounded-xl shadow-md hover:bg-[#245035] transition-colors"
                >
                  Enregistrer les pesées
                </button>
              </>
            ) : (
              /* PROPOSITION DE CLASSEMENT AVEC VALIDATION MANUELLE */
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">
                  Analyse de Croissance (Recommandation)
                </h2>
                <p className="text-center text-xs text-gray-500 mb-4">
                  Statut actuel conservé : <strong>{getStatutLabel(selectedAgneau.statut)}</strong>
                </p>

                <div className={`text-center p-5 rounded-2xl mb-4 ${routingResult.routeColor}`}>
                  <p className="font-black text-lg mb-1">{routingResult.routeLabel}</p>
                  <p className="text-xs opacity-90">{routingResult.routeDetails}</p>
                </div>

                <div className="bg-gray-50 p-4 rounded-xl space-y-2 mb-5 text-sm">
                  <div className="flex justify-between">
                    <span>GMQ P0 → P30 ({routingResult.days1 ?? 30} j) :</span>
                    <b>{routingResult.gmq1} g/j</b>
                  </div>
                  <div className="flex justify-between">
                    <span>GMQ P30 → P90 ({routingResult.days2 ?? 60} j) :</span>
                    <b>{routingResult.gmq2} g/j</b>
                  </div>
                  <div className="flex justify-between border-t pt-2 mt-2 text-base">
                    <span className="font-bold">
                      GMQ Global ({routingResult.daysGlobal ?? 90} j) :
                    </span>
                    <b className="text-[#2C5E43]">{routingResult.gmqGlobal} g/j</b>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleConfirmRouting}
                    className="w-full bg-[#2C5E43] hover:bg-[#245035] text-white font-bold py-3.5 rounded-xl shadow-md transition-colors"
                  >
                    Valider le classement : {getStatutLabel(routingResult.route)}
                  </button>
                  <button
                    type="button"
                    onClick={closeAndRefresh}
                    className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 rounded-xl transition-colors text-sm"
                  >
                    Garder le statut actuel (ne pas reclasser)
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
