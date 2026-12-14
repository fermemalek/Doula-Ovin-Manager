import React from 'react';
import { 
  ShieldAlert, 
  CheckCircle, 
  AlertTriangle,
  ClipboardList,
  Activity,
  Users,
  Printer,
  ChevronDown
} from 'lucide-react';
import type { StageConfig, Ingredient, Lot } from '../types';
import { calculateNeeds, solveRation, getConcentrateProfile } from '../utils/formulas';

interface StageDetailsProps {
  stage: StageConfig;
  weight: number;
  ingredients: Ingredient[];
  forageIntakeG: number;
  setForageIntakeG: (val: number) => void;
  lots: Lot[];
  activeLotId: string;
  setActiveLotId: (id: string) => void;
}

export const StageDetails: React.FC<StageDetailsProps> = ({ 
  stage, 
  weight, 
  ingredients,
  forageIntakeG,
  setForageIntakeG,
  lots,
  activeLotId,
  setActiveLotId
}) => {
  // Find selected lot
  const selectedLot = lots.find(l => l.id === activeLotId);
  const headcount = selectedLot ? selectedLot.headcount : 1;
  const currentWeight = selectedLot ? selectedLot.averageWeight : weight;
  
  // Formulas
  const needs = calculateNeeds(currentWeight, stage);
  const profile = getConcentrateProfile(ingredients);
  const ration = solveRation(needs, profile, forageIntakeG, stage);

  // Helper for progress bar
  const getPercent = (supplied: number, target: number) => {
    if (target <= 0) return 0;
    return Math.min(100, (supplied / target) * 100);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-xs text-primary font-bold uppercase tracking-widest">{stage.fullName}</span>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight mt-1">{stage.name}</h2>
          <p className="text-slate-500 text-sm">Ration et équilibres pour une brebis de {currentWeight} kg dans cet état physiologique.</p>
        </div>
        
        {/* Lot Selector */}
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Lot Actif :</label>
          <div className="relative">
            <select
              value={activeLotId}
              onChange={(e) => setActiveLotId(e.target.value)}
              className="appearance-none bg-white border border-slate-200 rounded-xl pl-3 pr-8 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary cursor-pointer shadow-sm"
            >
              <option value="">Manuel (Saisie libre)</option>
              {lots.map(l => (
                <option key={l.id} value={l.id}>{l.name} ({l.headcount} têtes)</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2 top-2.5 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Lot Info Badge if selected */}
      {selectedLot && (
        <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-sm">Mode calcul par Lot activé : {selectedLot.name}</h3>
              <p className="text-slate-500 text-xs mt-0.5">
                Ration multipliée automatiquement par <strong>{headcount} têtes</strong> (Poids moyen : {currentWeight} kg).
              </p>
            </div>
          </div>
          <div className="flex gap-4 text-xs font-mono">
            <div>
              <span className="text-slate-400 uppercase text-[9px] block">Besoins globaux UFL</span>
              <span className="font-bold text-slate-800">{(needs.ufl * headcount).toFixed(2)} UFL/j</span>
            </div>
            <div>
              <span className="text-slate-400 uppercase text-[9px] block">Besoins globaux PDI</span>
              <span className="font-bold text-slate-800">{(needs.pdi * headcount).toFixed(0)} g/j</span>
            </div>
          </div>
        </div>
      )}

      {/* Inputs (Forage Portion size input) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <span>🌾 Apport de Fourrage Grossier (par tête)</span>
          </h3>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-500 uppercase">
              Portion de {stage.forageName} (g)
            </label>
            <div className="relative rounded-lg shadow-sm">
              <input
                type="number"
                min="0"
                step="50"
                value={forageIntakeG}
                onChange={(e) => setForageIntakeG(Math.max(0, parseFloat(e.target.value) || 0))}
                className="block w-full rounded-xl border-slate-200 py-2.5 pl-3 pr-12 focus:border-emerald-500 focus:ring-emerald-500 transition-colors bg-amber-50/50 border-amber-300 text-amber-950 font-bold"
              />
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                <span className="text-slate-400 text-sm font-semibold">g</span>
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-400">
            L'apport nutritionnel du fourrage pour cette phase est de : <strong className="font-mono">{stage.forageUfl.toFixed(2)} UFL/kg</strong> et <strong className="font-mono">{stage.foragePdi.toFixed(0)} g PDI/kg</strong>.
          </p>
        </div>

        <div className="bg-slate-900 text-white border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <h3 className="font-bold text-emerald-400 text-sm flex items-center gap-2">
            <Activity className="w-4 h-4" />
            Mélange de Concentré Calculé (Solveur)
          </h3>
          <div className="space-y-1">
            <span className="block text-xs text-slate-400 uppercase font-semibold">
              Ration Concentré Individuel Optimisée :
            </span>
            <div className="text-4xl font-black font-mono text-amber-300">
              {ration.concentrateIntakeG.toFixed(0)} <span className="text-sm font-normal text-slate-400 font-sans">grammes (g)</span>
            </div>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed font-mono">
            UFL Concentré: {profile.uflPerKg.toFixed(2)}/kg MS • Seuil min: 100g
          </p>
        </div>
      </div>

      {/* Warnings & Alerts Badges */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Ca/P Balance Alert */}
        <div className={`p-4 rounded-2xl border flex items-start gap-3 transition-colors ${
          ration.caPStatus === 'good' 
            ? 'bg-emerald-50 border-emerald-100 text-emerald-950' 
            : ration.caPStatus === 'warning'
            ? 'bg-amber-50 border-amber-200 text-amber-950'
            : 'bg-red-50 border-red-200 text-red-950'
        }`}>
          {ration.caPStatus === 'good' ? (
            <CheckCircle className="w-5 h-5 text-emerald-650 mt-0.5 shrink-0 text-emerald-600" />
          ) : ration.caPStatus === 'warning' ? (
            <AlertTriangle className="w-5 h-5 text-amber-650 mt-0.5 shrink-0 text-amber-500" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-650 mt-0.5 shrink-0 text-red-500" />
          )}
          <div>
            <span className="font-bold text-sm">Ratio Calcium / Phosphore (Ca/P)</span>
            <p className="text-xs opacity-80 mt-1">
              Valeur actuelle : <strong className="font-mono text-sm">{ration.caPRatio.toFixed(2)}</strong> (Cible idéale : 1.5 - 2.0)
            </p>
            {ration.caPStatus !== 'good' && (
              <p className="text-[11px] font-semibold mt-1">
                {ration.caPRatio < 1.5 
                  ? "Risque d'hypocalcémie ou de calculs urinaires. Augmentez la craie (calcaire) ou le CMV." 
                  : "Le ratio est trop élevé, ce qui peut inhiber l'absorption du phosphore."}
              </p>
            )}
          </div>
        </div>

        {/* Acidosis Risk Alert */}
        <div className={`p-4 rounded-2xl border flex items-start gap-3 transition-colors ${
          ration.acidosisRisk === 'low' 
            ? 'bg-emerald-50 border-emerald-100 text-emerald-950' 
            : ration.acidosisRisk === 'moderate'
            ? 'bg-amber-50 border-amber-200 text-amber-950'
            : 'bg-red-50 border-red-200 text-red-950'
        }`}>
          {ration.acidosisRisk === 'low' ? (
            <CheckCircle className="w-5 h-5 text-emerald-650 mt-0.5 shrink-0 text-emerald-600" />
          ) : ration.acidosisRisk === 'moderate' ? (
            <AlertTriangle className="w-5 h-5 text-amber-650 mt-0.5 shrink-0 text-amber-500" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-650 mt-0.5 shrink-0 text-red-500" />
          )}
          <div>
            <span className="font-bold text-sm">Risque d'Acidose Subclinique</span>
            <p className="text-xs opacity-80 mt-1">
              Part de Fourrage dans la ration : <strong className="font-mono text-sm">{ration.fiberConcentrateRatio.toFixed(1)}%</strong>
            </p>
            {ration.acidosisRisk !== 'low' && (
              <p className="text-[11px] font-semibold mt-1">
                {ration.acidosisRisk === 'high' 
                  ? "Risque ÉLEVÉ ! La proportion de concentré dépasse 60%. Ajoutez du bicarbonate de sodium ou du foin." 
                  : "Risque Modéré. Surveillez la vitesse d'ingestion et la structure des fibres."}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Energy (UFL) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex justify-between items-start">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Énergie (UFL)</span>
            <span className="text-xs bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-bold font-mono">UFL/j</span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 font-mono">
              {ration.suppliedUfl.toFixed(3)} <span className="text-xs font-normal text-slate-400">/ {needs.ufl.toFixed(3)}</span>
            </div>
            <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
              <div 
                className="bg-emerald-600 h-full rounded-full transition-all duration-500" 
                style={{ width: `${getPercent(ration.suppliedUfl, needs.ufl)}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Proteins (PDI) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex justify-between items-start">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Protéines (PDI)</span>
            <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-bold font-mono">g/j</span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 font-mono">
              {ration.suppliedPdi.toFixed(1)} <span className="text-xs font-normal text-slate-400">/ {needs.pdi.toFixed(1)}</span>
            </div>
            <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
              <div 
                className="bg-indigo-600 h-full rounded-full transition-all duration-500" 
                style={{ width: `${getPercent(ration.suppliedPdi, needs.pdi)}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Calcium (Ca) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex justify-between items-start">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Calcium (Ca)</span>
            <span className="text-xs bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full font-bold font-mono">g/j</span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 font-mono">
              {ration.suppliedCa.toFixed(2)} <span className="text-xs font-normal text-slate-400">/ {needs.ca.toFixed(2)}</span>
            </div>
            <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
              <div 
                className="bg-amber-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${getPercent(ration.suppliedCa, needs.ca)}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Phosphorus (P) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex justify-between items-start">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Phosphore (P)</span>
            <span className="text-xs bg-cyan-50 text-cyan-700 px-2 py-0.5 rounded-full font-bold font-mono">g/j</span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 font-mono">
              {ration.suppliedP.toFixed(2)} <span className="text-xs font-normal text-slate-400">/ {needs.p.toFixed(2)}</span>
            </div>
            <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
              <div 
                className="bg-cyan-600 h-full rounded-full transition-all duration-500" 
                style={{ width: `${getPercent(ration.suppliedP, needs.p)}%` }}
              ></div>
            </div>
          </div>
        </div>
      </div>

      {/* Exécutant task instructions Sheet (Printable) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 print:border-none print:shadow-none">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-slate-800 font-bold">
            <ClipboardList className="w-5 h-5 text-emerald-600" />
            <h3>Fiche de Consignes Journalières (Exécutant)</h3>
          </div>
          <button 
            onClick={handlePrint}
            className="no-print border border-slate-250 hover:bg-slate-50 text-slate-700 font-semibold py-1.5 px-3 rounded-lg text-xs flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimer Consignes
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-700">
          <div className="bg-slate-50 p-4 rounded-xl space-y-3">
            <h4 className="font-bold text-slate-850 uppercase text-[10px] tracking-wider text-slate-400">Menu du Lot : {selectedLot ? selectedLot.name : 'Individuel'}</h4>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>Nombre d'animaux :</span>
                <span className="font-bold text-slate-900">{headcount}</span>
              </div>
              <div className="flex justify-between">
                <span>Phase physiologique :</span>
                <span className="font-semibold text-slate-900">{stage.name}</span>
              </div>
              <div className="flex justify-between">
                <span>Type de Fourrage :</span>
                <span className="font-bold text-primary">{stage.forageName}</span>
              </div>
            </div>
          </div>

          <div className="border border-slate-100 p-4 rounded-xl space-y-3">
            <h4 className="font-bold text-slate-850 uppercase text-[10px] tracking-wider text-slate-400">Quantités à Distribuer par Repas (2 apports/jour)</h4>
            <div className="space-y-3 font-mono">
              <div className="flex justify-between items-baseline border-b pb-1.5">
                <span className="text-slate-500 font-sans">{stage.forageName} :</span>
                <span className="text-lg font-black text-slate-800">
                  {((forageIntakeG * headcount) / 2000).toFixed(2)} kg <span className="text-xs font-normal font-sans text-slate-400">/repas</span>
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-slate-500 font-sans">Concentré Maison :</span>
                <span className="text-lg font-black text-primary">
                  {((ration.concentrateIntakeG * headcount) / 2).toFixed(0)} g <span className="text-xs font-normal font-sans text-slate-400">/repas</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
