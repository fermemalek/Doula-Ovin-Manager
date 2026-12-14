import React from 'react';
import { Coins, Calculator, Sparkles } from 'lucide-react';
import type { Ingredient } from '../types';
import { getConcentrateProfile, calculateNeeds, solveRation, STAGES } from '../utils/formulas';

interface CostAnalysisProps {
  ingredients: Ingredient[];
  setIngredients: React.Dispatch<React.SetStateAction<Ingredient[]>>;
  weight: number;
  foragePrice: number;
  setForagePrice: (p: number) => void;
  stageForageG: { [key: string]: number };
}

export const CostAnalysis: React.FC<CostAnalysisProps> = ({ 
  ingredients, 
  setIngredients, 
  weight,
  foragePrice,
  setForagePrice,
  stageForageG
}) => {
  const handlePriceChange = (index: number, val: number) => {
    setIngredients(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], unitPrice: Math.max(0, val) };
      return updated;
    });
  };

  const handleQtyChange = (index: number, val: number) => {
    setIngredients(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], quantity: Math.max(0, val) };
      return updated;
    });
  };

  const profile = getConcentrateProfile(ingredients);

  return (
    <div className="space-y-8 p-1 sm:p-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Analyse de Coûts & Formulation Concentré</h2>
          <p className="text-slate-500 text-sm">Gérez les prix unitaires des matières premières et mineral/additifs pour calculer instantanément les coûts de ration.</p>
        </div>
      </div>

      {/* Main Grid: Recipe Table + Metrics Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        {/* Ingredients Recipe Table Card */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
            <h3 className="font-semibold text-slate-850 text-slate-850 flex items-center gap-2">
              <Coins className="w-5 h-5 text-emerald-600" />
              Recette Maîtresse du Mélange
            </h3>
            <span className="text-xs bg-slate-200 text-slate-700 px-2.5 py-1 rounded-full font-semibold">11 Ingrédients</span>
          </div>

          {/* Mobile view: list of cards */}
          <div className="block md:hidden divide-y divide-slate-100 bg-white">
            {ingredients.map((item, idx) => (
              <div key={item.name} className="p-4 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-800">{item.name}</span>
                  <span className="text-[10px] bg-slate-100 text-slate-655 text-slate-500 px-2 py-0.5 rounded font-semibold">{item.category}</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[9px] text-slate-400 block font-bold uppercase tracking-wider mb-0.5">Quantité (kg)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={item.quantity}
                      onChange={(e) => handleQtyChange(idx, parseFloat(e.target.value) || 0)}
                      className="w-full border border-slate-200 rounded-lg p-1.5 text-center font-mono font-bold bg-amber-50/30"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-400 block font-bold uppercase tracking-wider mb-0.5">Prix (DZD/kg)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={item.unitPrice}
                      onChange={(e) => handlePriceChange(idx, parseFloat(e.target.value) || 0)}
                      className="w-full border border-slate-200 rounded-lg p-1.5 text-center font-mono font-bold bg-amber-50/30"
                    />
                  </div>
                </div>
                <div className="text-right font-black text-slate-800 pt-1 font-mono">
                  Total : {(item.quantity * item.unitPrice).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} DZD
                </div>
              </div>
            ))}
          </div>

          {/* Desktop view: Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Ingrédient</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Catégorie</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider text-center w-24">Quantité (kg)</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider text-center w-28">Prix (DZD/kg)</th>
                  <th scope="col" className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider text-right w-28">Total (DZD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {ingredients.map((item, idx) => (
                  <tr key={item.name} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-800">{item.name}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">{item.category}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-center">
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={item.quantity}
                        onChange={(e) => handleQtyChange(idx, parseFloat(e.target.value) || 0)}
                        className="w-20 text-center font-semibold font-mono rounded-lg py-1 px-2 border border-slate-200 bg-amber-50/50 hover:bg-amber-50 focus:bg-white text-slate-800 focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
                      />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-center">
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={item.unitPrice}
                        onChange={(e) => handlePriceChange(idx, parseFloat(e.target.value) || 0)}
                        className="w-24 text-center font-semibold font-mono rounded-lg py-1 px-2 border border-slate-200 bg-amber-50 hover:bg-amber-100/50 focus:bg-white text-slate-900 focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
                      />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right font-bold font-mono text-slate-700">
                      {(item.quantity * item.unitPrice).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} DZD
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-between items-center text-sm font-semibold text-slate-750">
            <span>Forage Référence (Paille) :</span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="0.5"
                value={foragePrice}
                onChange={(e) => setForagePrice(parseFloat(e.target.value) || 0)}
                className="w-20 text-center font-mono rounded-lg py-1 px-2 border border-slate-200 bg-amber-50 text-slate-800"
              />
              <span className="text-xs text-slate-500">DZD/kg</span>
            </div>
          </div>
        </div>

        {/* Nutritional Summary & Matrix Profile */}
        <div className="space-y-6 lg:col-span-1">
          {/* Cost Metrics Card */}
          <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl space-y-5 border border-slate-800">
            <h3 className="font-semibold text-emerald-400 flex items-center gap-2">
              <Calculator className="w-5 h-5" />
              Indicateurs Financiers & Mélange
            </h3>
            
            <div className="space-y-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 text-sm">Poids du Lot :</span>
                <span className="font-mono text-lg font-bold text-white">{profile.totalWeight.toFixed(2)} kg</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 text-sm">Coût Total Mélange :</span>
                <span className="font-mono text-lg font-bold text-emerald-400">{profile.costPerBatch.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} DZD</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 text-sm">Prix au kg Concentré :</span>
                <span className="font-mono text-xl font-black text-amber-300">{profile.costPerKg.toFixed(2)} DZD/kg</span>
              </div>
            </div>

            <div className="border-t border-slate-800/80 pt-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Valeur Nutritionnelle Mix (au kg)</h4>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/50">
                  <span className="text-slate-500">Énergie</span>
                  <div className="font-mono font-bold text-slate-200 mt-0.5">{profile.uflPerKg.toFixed(3)} UFL</div>
                </div>
                <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/50">
                  <span className="text-slate-500">Protéines</span>
                  <div className="font-mono font-bold text-slate-200 mt-0.5">{profile.pdiPerKg.toFixed(2)} g PDI</div>
                </div>
                <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/50">
                  <span className="text-slate-500">Calcium (Ca)</span>
                  <div className="font-mono font-bold text-slate-200 mt-0.5">{profile.caPerKg.toFixed(2)} g</div>
                </div>
                <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/50">
                  <span className="text-slate-500">Phosphore (P)</span>
                  <div className="font-mono font-bold text-slate-200 mt-0.5">{profile.pPerKg.toFixed(2)} g</div>
                </div>
                <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/50">
                  <span className="text-slate-500 font-semibold text-purple-400">MAT %</span>
                  <div className="font-mono font-bold text-slate-200 mt-0.5">{profile.matPercent.toFixed(2)}%</div>
                </div>
                <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/50">
                  <span className="text-slate-500 font-semibold text-blue-400">Amidon %</span>
                  <div className="font-mono font-bold text-slate-200 mt-0.5">{profile.amidonPercent.toFixed(2)}%</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Simulator: Daily Feed Costs Per Ewe */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 bg-slate-50/50">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600 animate-pulse" />
            Simulateur de Coût de Ration Quotidien (Brebis de {weight} kg)
          </h3>
          <p className="text-slate-500 text-xs mt-0.5">Calculé selon les apports optimisés du solveur énergétique.</p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th scope="col" className="px-6 py-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider">Phase Physiologique</th>
                <th scope="col" className="px-6 py-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Fourrage (g)</th>
                <th scope="col" className="px-6 py-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Concentré (g)</th>
                <th scope="col" className="px-6 py-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Coût Fourrage (DZD)</th>
                <th scope="col" className="px-6 py-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Coût Concentré (DZD)</th>
                <th scope="col" className="px-6 py-3.5 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Coût Total / jour / brebis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {STAGES.map(stage => {
                const needs = calculateNeeds(weight, stage);
                const forageG = stageForageG[stage.id] || 1500;
                const ration = solveRation(needs, profile, forageG, stage);
                const dailyForageCost = (ration.forageIntakeG / 1000) * foragePrice;
                const dailyConcCost = (ration.concentrateIntakeG / 1000) * profile.costPerKg;
                const totalDailyCost = dailyForageCost + dailyConcCost;

                return (
                  <tr key={stage.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap font-medium text-slate-800">{stage.name}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-center font-mono font-semibold text-slate-600">{ration.forageIntakeG.toFixed(0)} g</td>
                    <td className="px-6 py-4 whitespace-nowrap text-center font-mono font-semibold text-slate-800">{ration.concentrateIntakeG.toFixed(0)} g</td>
                    <td className="px-6 py-4 whitespace-nowrap text-right font-mono text-slate-500">{dailyForageCost.toFixed(2)} DZD</td>
                    <td className="px-6 py-4 whitespace-nowrap text-right font-mono text-slate-700">{dailyConcCost.toFixed(2)} DZD</td>
                    <td className="px-6 py-4 whitespace-nowrap text-right font-mono font-bold text-primary text-base">{totalDailyCost.toFixed(2)} DZD</td>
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
