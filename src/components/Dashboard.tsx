import React from 'react';
import { Scale, Info, ChevronRight, Activity } from 'lucide-react';
import { calculateNeeds, STAGES, getMetabolicWeight } from '../utils/formulas';

interface DashboardProps {
  weight: number;
  setWeight: (w: number) => void;
  onNavigateToTab: (tab: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ weight, setWeight, onNavigateToTab }) => {
  const handleWeightChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (!isNaN(val)) {
      setWeight(val);
    }
  };

  const metabolicWeight = getMetabolicWeight(weight);

  return (
    <div className="space-y-8 p-1 sm:p-4">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Tableau de Bord & Paramètres Globaux</h2>
          <p className="text-slate-500 text-sm">Définissez le poids vif de la brebis pour recalculer dynamiquement ses besoins selon son état physiologique.</p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-50 text-primary border border-emerald-100 rounded-lg text-xs font-semibold">
          <Activity className="w-4 h-4 animate-pulse" />
          Moteur INRA 2026 Actif
        </div>
      </div>

      {/* Input section & Explanation Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Weight Input Card */}
        <div className="bg-slate-850 border border-slate-700 bg-slate-900 rounded-2xl p-6 shadow-xl relative overflow-hidden text-white lg:col-span-1">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-full blur-2xl -mr-10 -mt-10"></div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-slate-200 flex items-center gap-2">
              <Scale className="w-5 h-5 text-emerald-400" />
              Poids Vif de la Brebis
            </h3>
            <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full font-medium">Variable (W)</span>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">
                Poids Vif (kg)
              </label>
              <div className="relative rounded-xl shadow-sm">
                <input
                  type="number"
                  min="30"
                  max="130"
                  step="0.5"
                  value={weight}
                  onChange={handleWeightChange}
                  className="block w-full rounded-xl border-slate-700 bg-slate-950 text-white text-3xl font-bold py-3 pl-4 pr-12 focus:border-emerald-500 focus:ring-emerald-500 transition-colors bg-amber-500/10 border-amber-500/30 text-amber-300"
                />
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4">
                  <span className="text-slate-400 text-lg font-bold">kg</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800/80 flex justify-between items-center text-sm">
              <span className="text-slate-400">Poids Métabolique (W<sup>0.75</sup>) :</span>
              <span className="font-mono text-emerald-400 font-bold text-lg">{metabolicWeight.toFixed(3)} kg<sup>0.75</sup></span>
            </div>
          </div>
        </div>

        {/* Informative / Methodology Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col justify-between lg:col-span-2">
          <div>
            <h3 className="font-semibold text-slate-850 flex items-center gap-2 text-slate-800">
              <Info className="w-5 h-5 text-primary" />
              Méthodologie de Calcul & Formules
            </h3>
            <p className="text-sm text-slate-500 mt-2 leading-relaxed">
              Ce système implémente les équations théoriques issues du manuel professionnel <strong>"formation riyad.xlsx"</strong> basées sur les standards de nutrition des ovins.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-400 uppercase font-semibold">Énergie (UFL/jour)</span>
                <p className="text-sm font-mono font-semibold text-slate-700 mt-1">0.042 * W<sup>0.75</sup> + Lait</p>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-400 uppercase font-semibold">Protéines (PDI g/jour)</span>
                <p className="text-sm font-mono font-semibold text-slate-700 mt-1">3.25 * W<sup>0.75</sup> + Lait</p>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-400 uppercase font-semibold">Calcium (Ca g/jour)</span>
                <p className="text-sm font-mono font-semibold text-slate-700 mt-1">0.14 * W<sup>0.75</sup> + Lait</p>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-400 uppercase font-semibold">Phosphore (P g/jour)</span>
                <p className="text-sm font-mono font-semibold text-slate-700 mt-1">0.10 * W<sup>0.75</sup> + Lait</p>
              </div>
            </div>
          </div>
          <div className="text-xs text-slate-400 mt-4 italic border-t border-slate-100 pt-3">
            * Les besoins supplémentaires pour le lait correspondent à une lactation avec 1 ou 2 agneaux en début de phase.
          </div>
        </div>
      </div>

      {/* Global Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <div>
            <h3 className="font-semibold text-slate-800">Synthèse Comparative des Besoins</h3>
            <p className="text-slate-500 text-xs mt-0.5">Synthèse des besoins calculés en temps réel pour toutes les phases physiologiques.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left">
            <thead className="bg-slate-50">
              <tr>
                <th scope="col" className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">État Physiologique</th>
                <th scope="col" className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Facteur d'ing. (%)</th>
                <th scope="col" className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Capacité Ing. (kg MS)</th>
                <th scope="col" className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Énergie (UFL/j)</th>
                <th scope="col" className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Protéines (PDI g/j)</th>
                <th scope="col" className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Calcium (Ca g/j)</th>
                <th scope="col" className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Phosphore (P g/j)</th>
                <th scope="col" className="relative px-6 py-4">
                  <span className="sr-only">Naviguer</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {STAGES.map((stage) => {
                const needs = calculateNeeds(weight, stage);
                return (
                  <tr key={stage.id} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="px-6 py-4.5 whitespace-nowrap">
                      <div className="flex flex-col">
                        <span className="font-semibold text-slate-800 group-hover:text-primary transition-colors">{stage.name}</span>
                        <span className="text-xs text-slate-400 truncate max-w-[220px]">{stage.fullName}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4.5 whitespace-nowrap text-center font-medium font-mono text-slate-600">{stage.ingestionFactor.toFixed(1)}%</td>
                    <td className="px-6 py-4.5 whitespace-nowrap text-center font-bold font-mono text-slate-800">{needs.ingestionCapacity.toFixed(3)}</td>
                    <td className="px-6 py-4.5 whitespace-nowrap text-center font-bold font-mono text-emerald-700">{needs.ufl.toFixed(3)}</td>
                    <td className="px-6 py-4.5 whitespace-nowrap text-center font-bold font-mono text-indigo-700">{needs.pdi.toFixed(1)}</td>
                    <td className="px-6 py-4.5 whitespace-nowrap text-center font-bold font-mono text-amber-700">{needs.ca.toFixed(2)}</td>
                    <td className="px-6 py-4.5 whitespace-nowrap text-center font-bold font-mono text-cyan-700">{needs.p.toFixed(2)}</td>
                    <td className="px-6 py-4.5 whitespace-nowrap text-right text-sm font-medium">
                      <button
                        onClick={() => onNavigateToTab(stage.id)}
                        className="inline-flex items-center gap-1 text-primary hover:text-emerald-800 font-semibold transition-all hover:translate-x-0.5"
                      >
                        Consulter
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
