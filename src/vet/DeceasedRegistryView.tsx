import { uiText } from '../utils/uiText';
// src/vet/DeceasedRegistryView.tsx
import React, { useState, useEffect } from 'react';
import { db, type Animal, type DeathRecord } from '../db';
import { getAnimalDisplayTag } from '../utils/earTag';
import { DeathRectificationModal } from '../components/DeathRectificationModal';

export const DeceasedRegistryView: React.FC<{ onUpdated?: () => void }> = ({ onUpdated }) => {
  const [deceased, setDeceased] = useState<Animal[]>([]);
  const [deathMap, setDeathMap] = useState<Map<string, DeathRecord>>(new Map());
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Animal | null>(null);

  const load = async () => {
    const [allAnimals, allDeaths] = await Promise.all([
      db.animals.toArray(),
      db.death_records.toArray()
    ]);
    setDeceased(
      allAnimals
        .filter(a => a.statut === 'decede')
        .sort((a, b) => (b.date_deces || '').localeCompare(a.date_deces || ''))
    );
    setDeathMap(new Map(allDeaths.map(d => [d.animal_id, d])));
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = deceased.filter(a => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      getAnimalDisplayTag(a).toLowerCase().includes(q) ||
      a.id.toLowerCase().includes(q) ||
      (a.cause_deces || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2 shadow-sm">
        <h2 className="font-extrabold uppercase text-slate-700">
          {uiText("Registre des animaux décédés (")}{deceased.length})
        </h2>
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={uiText("Rechercher par matricule, boucle ou texte enregistré...")}
          className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="text-center text-slate-400 py-8 bg-white rounded-2xl border border-slate-100">
          {uiText("Aucun animal décédé trouvé.")}
        </p>
      ) : (
        <div className="space-y-2">
          {filtered.map(a => {
            const dr = deathMap.get(a.id);
            return (
              <div key={a.id} className="bg-white border border-slate-200 border-l-4 border-l-slate-500 rounded-xl p-3 space-y-1.5 shadow-sm">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <p className="font-extrabold text-slate-800 text-sm">
                      {getAnimalDisplayTag(a)}{' '}
                      <span className="text-[10px] font-bold text-slate-500">
                        ({a.sexe === 'male' ? '♂ ' + uiText('Mâle') : '♀ ' + uiText('Femelle')})
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {uiText("Décès :")} <strong>{dr?.date_deces || a.date_deces || 'Date N/C'}</strong> {uiText("• Cause :")}{' '}
                      <strong>{dr ? uiText(dr.statut_cause) : a.cause_deces || uiText('Non précisée')}</strong>
                    </p>
                    {dr?.symptomes_observations && (
                      <p className="text-[11px] text-slate-500">{uiText("Observations :")} {dr.symptomes_observations}</p>
                    )}
                    {(dr?.cause_originale_brute || (!dr && a.cause_deces)) && (
                      <p className="text-[10px] text-amber-800">
                        {uiText("Texte d'origine : «")} {dr?.cause_originale_brute || a.cause_deces} »
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected(a)}
                    className="bg-slate-800 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] flex-shrink-0"
                  >
                    {uiText("Compléter ou corriger le décès")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <DeathRectificationModal
          animal={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            void load();
            onUpdated?.();
          }}
        />
      )}
    </div>
  );
};
