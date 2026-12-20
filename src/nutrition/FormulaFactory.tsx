import { uiText } from '../utils/uiText';
import {scaleMix} from './scale';
import {useLanguage} from '../context/LanguageContext';
// src/nutrition/FormulaFactory.tsx
import { useState, useEffect, useMemo } from 'react';
import { db, type Ingredient, type Formula } from '../db';

interface LigneFormule {
  prix_inconnu?: boolean;
  tempId: number;
  ingredient_id: number;
  quantite_kg: number;
  nom: string;
  ufl_kg_ms: number;
  pdi_g_kg_ms: number;
  prix_dzd_kg: number;
  calcium_g_kg_ms: number;
  phosphore_g_kg_ms: number;
  mat_percent: number;
  amidon_percent: number;
}

export const FormulaFactory = ({ onNavigate }: { onNavigate: (view: any) => void }) => {
  const ar=useLanguage().language==='ar';
  const states=ar?{draft:'مسودة',test:'قيد التجربة',validated:'معتمدة',archived:'مؤرشفة'}:{draft:'Brouillon',test:'En essai',validated:'Validée',archived:'Archivée'};
  const [state,setState]=useState<keyof typeof states>('draft');
  const [goal,setGoal]=useState('');
  const [archives,setArchives]=useState(false);
  const [formulas, setFormulas] = useState<Formula[]>([]);
  const [ingredientsLib, setIngredientsLib] = useState<Ingredient[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [nomFormule, setNomFormule] = useState('');
  const [lignes, setLignes] = useState<LigneFormule[]>([]);
  const [selectedIngredientToAdd, setSelectedIngredientToAdd] = useState<number | null>(null);
  const [selectedFormulaId, setSelectedFormulaId] = useState<number | null>(null);

  const handleEditFormula = (formula: Formula) => {
    setGoal('');
    setState(formula.statut_formule||'draft');
    setSelectedFormulaId(formula.id || null);
    setNomFormule(formula.nom);
    const loadedLignes: LigneFormule[] = formula.ingredients_list.map((item, idx) => {
      const ing = ingredientsLib.find(i => i.id === item.ingredient_id);
      return {
        tempId: idx,
        ingredient_id: item.ingredient_id,
        quantite_kg: item.quantite_kg,
        nom: item.nom || ing?.nom || 'Inconnu',
        ufl_kg_ms: item.ufl_kg_ms !== undefined ? item.ufl_kg_ms : (ing?.ufl_kg_ms || 0),
        pdi_g_kg_ms: item.pdi_g_kg_ms !== undefined ? item.pdi_g_kg_ms : (ing?.pdi_g_kg_ms || 0),
        prix_inconnu: item.prix_inconnu ?? (item.prix_dzd_kg===undefined ? ing?.prix_inconnu : false),
        prix_dzd_kg: item.prix_dzd_kg !== undefined ? item.prix_dzd_kg : (ing?.prix_dzd_kg || 0),
        calcium_g_kg_ms: item.calcium_g_kg_ms !== undefined ? item.calcium_g_kg_ms : (ing?.calcium_g_kg_ms || 0),
        phosphore_g_kg_ms: item.phosphore_g_kg_ms !== undefined ? item.phosphore_g_kg_ms : (ing?.phosphore_g_kg_ms || 0),
        mat_percent: item.mat_percent !== undefined ? item.mat_percent : (ing?.mat_percent || 0),
        amidon_percent: item.amidon_percent !== undefined ? item.amidon_percent : (ing?.amidon_percent || 0)
      };
    });
    setLignes(loadedLignes);
    setIsCreating(true);
  };

  useEffect(() => {
    const loadData = async () => {
      let lib = await db.ingredients.toArray();
      if (lib.length === 0) {
        const defaults = [
          { nom: 'Orge', ufl_kg_ms: 1.12, pdi_g_kg_ms: 85, calcium_g_kg_ms: 0.6, phosphore_g_kg_ms: 3.7, mat_percent: 10.5, amidon_percent: 55, prix_dzd_kg: 50 },
          { nom: 'Son de blé', ufl_kg_ms: 0.75, pdi_g_kg_ms: 110, calcium_g_kg_ms: 1.4, phosphore_g_kg_ms: 10, mat_percent: 14.5, amidon_percent: 21, prix_dzd_kg: 10 },
          { nom: 'Maïs', ufl_kg_ms: 1.22, pdi_g_kg_ms: 65, calcium_g_kg_ms: 0.3, phosphore_g_kg_ms: 3, mat_percent: 8.8, amidon_percent: 74, prix_dzd_kg: 56 },
          { nom: 'Soja', ufl_kg_ms: 1.32, pdi_g_kg_ms: 115, calcium_g_kg_ms: 2.7, phosphore_g_kg_ms: 5.5, mat_percent: 38, amidon_percent: 5, prix_dzd_kg: 20 },
          { nom: 'Calcaire', ufl_kg_ms: 0, pdi_g_kg_ms: 0, calcium_g_kg_ms: 380, phosphore_g_kg_ms: 0, mat_percent: 0, amidon_percent: 0, prix_dzd_kg: 0 },
          { nom: 'Bicarbonate de sodium', ufl_kg_ms: 0, pdi_g_kg_ms: 0, calcium_g_kg_ms: 0, phosphore_g_kg_ms: 0, mat_percent: 0, amidon_percent: 0, prix_dzd_kg: 0 },
          { nom: 'CMV', ufl_kg_ms: 0, pdi_g_kg_ms: 0, calcium_g_kg_ms: 150, phosphore_g_kg_ms: 55, mat_percent: 0, amidon_percent: 0, prix_dzd_kg: 150 },
          { nom: 'Sel', ufl_kg_ms: 0, pdi_g_kg_ms: 0, calcium_g_kg_ms: 0, phosphore_g_kg_ms: 0, mat_percent: 0, amidon_percent: 0, prix_dzd_kg: 0 },
          { nom: 'Levure', ufl_kg_ms: 0, pdi_g_kg_ms: 0, calcium_g_kg_ms: 0, phosphore_g_kg_ms: 0, mat_percent: 0, amidon_percent: 0, prix_dzd_kg: 12 },
          { nom: 'Capteur de mycotoxines', ufl_kg_ms: 0, pdi_g_kg_ms: 0, calcium_g_kg_ms: 0, phosphore_g_kg_ms: 0, mat_percent: 0, amidon_percent: 0, prix_dzd_kg: 0 },
          { nom: 'Acide organique', ufl_kg_ms: 0, pdi_g_kg_ms: 0, calcium_g_kg_ms: 0, phosphore_g_kg_ms: 0, mat_percent: 0, amidon_percent: 0, prix_dzd_kg: 0 }
        ];
        await db.ingredients.bulkAdd(defaults);
        lib = await db.ingredients.toArray();
      }

      let forms = await db.formulas.toArray();
      if (forms.length === 0) {
        const getIngDetails = (name: string) => {
          const ing = lib.find(i => i.nom.toLowerCase() === name.toLowerCase());
          return {
            ingredient_id: ing?.id || 0,
            nom: ing?.nom || name,
            ufl_kg_ms: ing?.ufl_kg_ms || 0,
            pdi_g_kg_ms: ing?.pdi_g_kg_ms || 0,
            prix_dzd_kg: ing?.prix_dzd_kg || 0,
            calcium_g_kg_ms: ing?.calcium_g_kg_ms || 0,
            phosphore_g_kg_ms: ing?.phosphore_g_kg_ms || 0,
            mat_percent: ing?.mat_percent || 0,
            amidon_percent: ing?.amidon_percent || 0
          };
        };

        const defaultFormulaIngredients = [
          { ...getIngDetails('Orge'), quantite_kg: 43 },
          { ...getIngDetails('Son de blé'), quantite_kg: 25 },
          { ...getIngDetails('Maïs'), quantite_kg: 20 },
          { ...getIngDetails('Soja'), quantite_kg: 8 },
          { ...getIngDetails('Calcaire'), quantite_kg: 2 },
          { ...getIngDetails('Bicarbonate de sodium'), quantite_kg: 1 },
          { ...getIngDetails('CMV'), quantite_kg: 1 },
          { ...getIngDetails('Sel'), quantite_kg: 0.8 },
          { ...getIngDetails('Levure'), quantite_kg: 0.1 },
          { ...getIngDetails('Capteur de mycotoxines'), quantite_kg: 0.1 },
          { ...getIngDetails('Acide organique'), quantite_kg: 0.1 }
        ];

        const formulasToCreate: Omit<Formula, 'id'>[] = [
          {
            nom: 'Formule Entretien',
            ingredients_list: defaultFormulaIngredients,
            total_poids_kg: 101.1,
            ufl_final: 1.01,
            pdi_final: 85.31,
            calcium_final: 9.88,
            phosphore_final: 5.62,
            mat_final: 12.80,
            amidon_final: 43.62,
            cout_dzd_kg: 37.90
          },
          {
            nom: 'Formule Gestation Agneau(1)',
            ingredients_list: defaultFormulaIngredients,
            total_poids_kg: 101.1,
            ufl_final: 1.01,
            pdi_final: 85.31,
            calcium_final: 9.88,
            phosphore_final: 5.62,
            mat_final: 12.80,
            amidon_final: 43.62,
            cout_dzd_kg: 37.90
          },
          {
            nom: 'Formule Gestation Agneau (2)',
            ingredients_list: defaultFormulaIngredients,
            total_poids_kg: 101.1,
            ufl_final: 1.01,
            pdi_final: 85.31,
            calcium_final: 9.88,
            phosphore_final: 5.62,
            mat_final: 12.80,
            amidon_final: 43.62,
            cout_dzd_kg: 37.90
          },
          {
            nom: 'Lactation Agneau(1)',
            ingredients_list: defaultFormulaIngredients,
            total_poids_kg: 101.1,
            ufl_final: 1.01,
            pdi_final: 85.31,
            calcium_final: 9.88,
            phosphore_final: 5.62,
            mat_final: 12.80,
            amidon_final: 43.62,
            cout_dzd_kg: 37.90
          },
          {
            nom: 'Lactation Agneau (2)',
            ingredients_list: defaultFormulaIngredients,
            total_poids_kg: 101.1,
            ufl_final: 1.01,
            pdi_final: 85.31,
            calcium_final: 9.88,
            phosphore_final: 5.62,
            mat_final: 12.80,
            amidon_final: 43.62,
            cout_dzd_kg: 37.90
          }
        ];

        await db.formulas.bulkAdd(formulasToCreate);
        forms = await db.formulas.toArray();
      }

      setIngredientsLib(lib);
      setFormulas(forms);
    };
    loadData();
  }, []);

  const addLigne = () => {
    if (selectedIngredientToAdd === null || isNaN(selectedIngredientToAdd)) return;
    const ing = ingredientsLib.find(i => i.id === selectedIngredientToAdd);
    if (!ing) return;
    setLignes([...lignes, {
      tempId: Date.now(),
      ingredient_id: ing.id!,
      quantite_kg: 0,
      nom: ing.nom,
      ufl_kg_ms: ing.ufl_kg_ms,
      pdi_g_kg_ms: ing.pdi_g_kg_ms,
      prix_inconnu: ing.prix_inconnu,
      prix_dzd_kg: ing.prix_dzd_kg,
      calcium_g_kg_ms: ing.calcium_g_kg_ms,
      phosphore_g_kg_ms: ing.phosphore_g_kg_ms,
      mat_percent: ing.mat_percent,
      amidon_percent: ing.amidon_percent
    }]);
    setSelectedIngredientToAdd(null);
  };

  const updateLigneField = (tempId: number, field: keyof LigneFormule, value: any) => {
    setLignes(lignes.map(l => l.tempId === tempId ? { ...l, [field]: value } : l));
  };

  const updateQuantite = (tempId: number, qty: number) => {
    updateLigneField(tempId, 'quantite_kg', qty);
  };

  const removeLigne = (tempId: number) => {
    setLignes(lignes.filter(l => l.tempId !== tempId));
  };

  // LE MOTEUR DE CALCUL EXACT DE TON DOCUMENT
  const calculs = useMemo(() => {
    let totalPoids = 0;
    let totalUFL = 0;
    let totalPDI = 0;
    let totalCout = 0;
    let totalCalcium = 0;
    let totalPhosphore = 0;
    let totalMAT = 0;
    let totalAmidon = 0;

    lignes.forEach(l => {
      const qty = l.quantite_kg;
      const ufl = l.ufl_kg_ms || 0;
      const pdi = l.pdi_g_kg_ms || 0;
      const prix = l.prix_dzd_kg || 0;
      const ca = l.calcium_g_kg_ms || 0;
      const p = l.phosphore_g_kg_ms || 0;
      const mat = l.mat_percent || 0;
      const amidon = l.amidon_percent || 0;

      totalPoids += qty;
      totalUFL += (ufl * qty);
      totalPDI += (pdi * qty);
      totalCout += (prix * qty);
      totalCalcium += (ca * qty);
      totalPhosphore += (p * qty);
      totalMAT += (mat * qty);
      totalAmidon += (amidon * qty);
    });

    return {
      totalPoids: parseFloat(totalPoids.toFixed(2)),
      ufl_sum: parseFloat(totalUFL.toFixed(2)),
      pdi_sum: Math.round(totalPDI),
      calcium_sum: parseFloat(totalCalcium.toFixed(1)),
      phosphore_sum: parseFloat(totalPhosphore.toFixed(1)),
      mat_sum: parseFloat((totalMAT / 100).toFixed(2)), // weight of MAT in kg
      amidon_sum: parseFloat((totalAmidon / 100).toFixed(2)), // weight of Amidon in kg
      
      ufl_final: totalPoids > 0 ? parseFloat((totalUFL / totalPoids).toFixed(2)) : 0,
      pdi_final: totalPoids > 0 ? parseFloat((totalPDI / totalPoids).toFixed(2)) : 0,
      calcium_final: totalPoids > 0 ? parseFloat((totalCalcium / totalPoids).toFixed(2)) : 0,
      phosphore_final: totalPoids > 0 ? parseFloat((totalPhosphore / totalPoids).toFixed(2)) : 0,
      mat_final: totalPoids > 0 ? parseFloat((totalMAT / totalPoids).toFixed(2)) : 0,
      amidon_final: totalPoids > 0 ? parseFloat((totalAmidon / totalPoids).toFixed(2)) : 0,
      cout_dzd_kg: totalPoids > 0 ? parseFloat((totalCout / totalPoids).toFixed(2)) : 0
    };
  }, [lignes]);

  const incomplete=lignes.some(l=>l.prix_inconnu&&l.quantite_kg>0);
  const handleSaveFormula = async () => {
    if (!nomFormule || lignes.length === 0 || calculs.totalPoids === 0) return alert(uiText("Nommez la formule et ajoutez des ingrédients avec un poids > 0"));
    
    if(lignes.some(l=>l.quantite_kg<0||l.prix_dzd_kg<0))return alert('Valeur négative · قيمة سالبة');
    const formulaData = {
      statut_formule:state,
      prix_incomplet:incomplete,
      nom: nomFormule,
      ingredients_list: lignes.map(l => ({ 
        ingredient_id: l.ingredient_id, 
        quantite_kg: l.quantite_kg,
        nom: l.nom,
        ufl_kg_ms: l.ufl_kg_ms,
        pdi_g_kg_ms: l.pdi_g_kg_ms,
        prix_inconnu:l.prix_inconnu,
        prix_dzd_kg: l.prix_dzd_kg,
        calcium_g_kg_ms: l.calcium_g_kg_ms,
        phosphore_g_kg_ms: l.phosphore_g_kg_ms,
        mat_percent: l.mat_percent,
        amidon_percent: l.amidon_percent
      })),
      total_poids_kg: calculs.totalPoids,
      ufl_final: calculs.ufl_final,
      pdi_final: calculs.pdi_final,
      calcium_final: calculs.calcium_final,
      phosphore_final: calculs.phosphore_final,
      mat_final: calculs.mat_final,
      amidon_final: calculs.amidon_final,
      cout_dzd_kg: calculs.cout_dzd_kg
    };

    if (selectedFormulaId) {
      await db.formulas.update(selectedFormulaId, formulaData);
      alert(ar ? `تم حفظ الخلطة «${nomFormule}» بالقيمة النهائية ${calculs.ufl_final} UFL` : `Formule "${nomFormule}" mise à jour !\nValeur finale : ${calculs.ufl_final} UFL`);
    } else {
      await db.formulas.add(formulaData);
      alert(ar ? `تم حفظ الخلطة «${nomFormule}» بالقيمة النهائية ${calculs.ufl_final} UFL` : `Formule "${nomFormule}" sauvegardée !\nValeur finale : ${calculs.ufl_final} UFL`);
    }
    resetForm();
    // Recharger la liste
    const forms = await db.formulas.toArray();
    setFormulas(forms);
  };

  const resetForm = () => {
    setIsCreating(false);
    setGoal('');
    setState('draft');
    setSelectedFormulaId(null);
    setNomFormule('');
    setLignes([]);
  };

  const handleDeleteFormula = async (id: number) => {
    const confirmCode = window.prompt(uiText("Supprimer cette formule ?\nTapez 'o' ou '0' pour confirmer :"));
    const cleanCode = confirmCode?.trim().toLowerCase();
    if (cleanCode !== 'o' && cleanCode !== '0') {
      alert(uiText("Suppression annulée (code incorrect)."));
      return;
    }
    await db.formulas.delete(id);
    setFormulas(formulas.filter(f => f.id !== id));
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-white border-b border-gray-200 p-4 ps-14 sticky top-0 z-10 flex flex-wrap gap-2 justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-gray-800">{uiText("Usine à Formules")}</h1>
          <p className="text-sm text-gray-500">{uiText("Espace Nutritionniste (Concentrés)")}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onNavigate('nutrition-lib')} className="bg-gray-800 text-white px-4 py-2 rounded-lg font-bold text-sm active:scale-95 transition-transform">
            {uiText("Ingrédients")}
          </button>
          <button onClick={() => setIsCreating(true)} className="bg-[#2C5E43] text-white px-4 py-2 rounded-lg font-bold text-sm active:scale-95 transition-transform">{uiText("+ Nouvelle Formule")}</button>
        </div>
      </header>

      {/* LISTE DES FORMULES EXISTANTES */}
      <div className="p-4 space-y-3">
        <label className="text-sm"><input type="checkbox" checked={archives} onChange={e=>setArchives(e.target.checked)}/> {ar?'إظهار الأرشيف':'Afficher les archives'} ({formulas.filter(x=>x.statut_formule==='archived').length})</label>
        {formulas.filter(f=>archives||f.statut_formule!=='archived').map(f => (
          <div key={f.id} onClick={() => handleEditFormula(f)} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 cursor-pointer active:bg-gray-50 hover:border-gray-200 transition-all space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-extrabold text-lg text-slate-800">{uiText(f.nom)}</h3>
                <span className="text-xs font-bold text-emerald-800">{f.statut_formule?states[f.statut_formule]:(ar?'غير مصنفة':'Non classée')}</span>
                <p className="text-xs text-gray-500">{uiText("Mélange de concentré •")} {f.total_poids_kg} {uiText("kg •")} {f.prix_incomplet?'—':f.cout_dzd_kg} {uiText("DZD/kg")}</p>
              </div>
              <button onClick={(e) => { e.stopPropagation(); handleDeleteFormula(f.id!); }} className="text-red-500 hover:text-red-700 p-1">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              </button>
            </div>

            {/* TABLEAU RÉCAPITULATIF DES INGRÉDIENTS AVEC SURCHARGES LOCALES */}
            <div className="overflow-x-auto rounded-lg border border-gray-100">
              <table className="w-full text-[10px] text-left text-gray-500">
                <thead className="bg-gray-50 text-gray-700 font-bold uppercase text-[8px]">
                  <tr>
                    <th className="px-2 py-1.5">{uiText("Ingrédient")}</th>
                    <th className="px-2 py-1.5 text-center">{uiText("Qté (kg)")}</th>
                    <th className="px-2 py-1.5 text-center">UFL</th>
                    <th className="px-2 py-1.5 text-center">PDI</th>
                    <th className="px-2 py-1.5 text-center">Ca</th>
                    <th className="px-2 py-1.5 text-center">P</th>
                    <th className="px-2 py-1.5 text-center">MAT%</th>
                    <th className="px-2 py-1.5 text-center">{uiText("Amid%")}</th>
                    <th className="px-2 py-1.5 text-right">{uiText("Coût (DZD)")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(() => {
                    let totalUflSum = 0;
                    let totalPdiSum = 0;
                    let totalCaSum = 0;
                    let totalPSum = 0;
                    let totalMatSum = 0;
                    let totalAmidonSum = 0;
                    let totalCoutSum = 0;

                    const rows = f.ingredients_list.map((ing, idx) => {
                      const libIng = ingredientsLib.find(item => item.id === ing.ingredient_id);
                      const nom = ing.nom || libIng?.nom || 'Inconnu';
                      const ufl = ing.ufl_kg_ms !== undefined ? ing.ufl_kg_ms : (libIng?.ufl_kg_ms || 0);
                      const pdi = ing.pdi_g_kg_ms !== undefined ? ing.pdi_g_kg_ms : (libIng?.pdi_g_kg_ms || 0);
                      const ca = ing.calcium_g_kg_ms !== undefined ? ing.calcium_g_kg_ms : (libIng?.calcium_g_kg_ms || 0);
                      const p = ing.phosphore_g_kg_ms !== undefined ? ing.phosphore_g_kg_ms : (libIng?.phosphore_g_kg_ms || 0);
                      const mat = ing.mat_percent !== undefined ? ing.mat_percent : (libIng?.mat_percent || 0);
                      const amidon = ing.amidon_percent !== undefined ? ing.amidon_percent : (libIng?.amidon_percent || 0);
                      const prix = ing.prix_dzd_kg !== undefined ? ing.prix_dzd_kg : (libIng?.prix_dzd_kg || 0);
                      const totalCout = ing.quantite_kg * prix;

                      const uflVal = ufl * ing.quantite_kg;
                      const pdiVal = pdi * ing.quantite_kg;
                      const caVal = ca * ing.quantite_kg;
                      const pVal = p * ing.quantite_kg;
                      const matVal = ing.quantite_kg * (mat / 100);
                      const amidonVal = ing.quantite_kg * (amidon / 100);

                      totalUflSum += uflVal;
                      totalPdiSum += pdiVal;
                      totalCaSum += caVal;
                      totalPSum += pVal;
                      totalMatSum += matVal;
                      totalAmidonSum += amidonVal;
                      totalCoutSum += totalCout;

                      return (
                        <tr key={idx} className="bg-white hover:bg-gray-50/50">
                          <td className="px-2 py-1 font-medium text-gray-900">{uiText(nom)}</td>
                          <td className="px-2 py-1 text-center font-bold text-slate-800">{ing.quantite_kg}</td>
                          <td className="px-2 py-1 text-center font-medium">
                            <span className="text-slate-800">{uflVal.toFixed(1)}</span>
                            <span className="text-[8px] text-gray-400 block font-normal">({ufl.toFixed(2)})</span>
                          </td>
                          <td className="px-2 py-1 text-center font-medium">
                            <span className="text-slate-800">{Math.round(pdiVal)}</span>
                            <span className="text-[8px] text-gray-400 block font-normal">({pdi})</span>
                          </td>
                          <td className="px-2 py-1 text-center font-medium">
                            <span className="text-slate-800">{caVal.toFixed(1)}</span>
                            <span className="text-[8px] text-gray-400 block font-normal">({ca})</span>
                          </td>
                          <td className="px-2 py-1 text-center font-medium">
                            <span className="text-slate-800">{pVal.toFixed(1)}</span>
                            <span className="text-[8px] text-gray-400 block font-normal">({p})</span>
                          </td>
                          <td className="px-2 py-1 text-center font-medium">
                            <span className="text-slate-800">{matVal.toFixed(2)} {uiText("kg")}</span>
                            <span className="text-[8px] text-gray-400 block font-normal">({mat}%)</span>
                          </td>
                          <td className="px-2 py-1 text-center font-medium">
                            <span className="text-slate-800">{amidonVal.toFixed(2)} {uiText("kg")}</span>
                            <span className="text-[8px] text-gray-400 block font-normal">({amidon}%)</span>
                          </td>
                          <td className="px-2 py-1 text-right font-medium">
                            <span className="text-slate-800">{ing.prix_inconnu?'—':totalCout.toFixed(0)}</span>
                            <span className="text-[8px] text-gray-400 block font-normal">({ing.prix_inconnu?'—':prix})</span>
                          </td>
                        </tr>
                      );
                    });

                    return (
                      <>
                        {rows}
                        {/* LIGNE DES TOTAUX (SOMME ABSOLUE) */}
                        <tr className="bg-[#2C5E43]/5 font-bold text-[#2C5E43] border-t border-[#2C5E43]/20">
                          <td className="px-2 py-1 uppercase text-[8px] font-extrabold">{uiText("Total Mélange (Somme)")}</td>
                          <td className="px-2 py-1 text-center font-black">{f.total_poids_kg}</td>
                          <td className="px-2 py-1 text-center font-black">{totalUflSum.toFixed(1)}</td>
                          <td className="px-2 py-1 text-center font-black">{Math.round(totalPdiSum)}</td>
                          <td className="px-2 py-1 text-center font-black">{totalCaSum.toFixed(1)}</td>
                          <td className="px-2 py-1 text-center font-black">{totalPSum.toFixed(1)}</td>
                          <td className="px-2 py-1 text-center font-black">{totalMatSum.toFixed(2)} {uiText("kg")}</td>
                          <td className="px-2 py-1 text-center font-black">{totalAmidonSum.toFixed(2)} {uiText("kg")}</td>
                          <td className="px-2 py-1 text-right font-black">{f.prix_incomplet?'—':totalCoutSum.toFixed(0)} {uiText("DZD")}</td>
                        </tr>
                        {/* LIGNE DES MOYENNES (TAUX GLOBAL / KG DE RATION) */}
                        <tr className="bg-gray-50 font-bold text-gray-700 border-t border-gray-200">
                          <td className="px-2 py-1.5 uppercase text-[8px] font-extrabold">{uiText("Taux Global (/kg MS)")}</td>
                          <td className="px-2 py-1.5 text-center font-black">-</td>
                          <td className="px-2 py-1.5 text-center font-black text-slate-800">{f.ufl_final}</td>
                          <td className="px-2 py-1.5 text-center font-black text-slate-800">{f.pdi_final}</td>
                          <td className="px-2 py-1.5 text-center font-black text-slate-800">{(f.calcium_final || 0).toFixed(2)}</td>
                          <td className="px-2 py-1.5 text-center font-black text-slate-800">{(f.phosphore_final || 0).toFixed(2)}</td>
                          <td className="px-2 py-1.5 text-center font-black text-slate-800">{(f.mat_final || 0).toFixed(1)}%</td>
                          <td className="px-2 py-1.5 text-center font-black text-slate-800">{(f.amidon_final || 0).toFixed(1)}%</td>
                          <td className="px-2 py-1.5 text-right font-black text-[#2C5E43]">{f.prix_incomplet?'—':f.cout_dzd_kg} {uiText("DZD/kg")}</td>
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {/* PANNEAU DE CRÉATION DE FORMULE */}
      {isCreating && (
        <div className="fixed inset-0 z-50 bg-gray-800/50 overflow-y-auto">
          <div className="min-h-screen bg-gray-50 p-4 pb-8">
            <header className="bg-white p-4 rounded-xl shadow-sm flex justify-between items-center mb-4">
              <h2 className="text-lg font-bold">{selectedFormulaId ? 'Modifier la Formule' : 'Nouvelle Formule'}</h2>
              <button onClick={resetForm} className="text-gray-500 font-bold">{uiText("Annuler")}</button>
            </header>

            <div className="bg-white p-4 rounded-xl shadow-sm mb-4">
              <label className="block text-sm font-bold text-gray-700 mb-1">{uiText("Nom de la formule")}</label>
              <input type="text" value={nomFormule} onChange={e => setNomFormule(e.target.value)} className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder={uiText("Ex: Concentré Finition Agneaux")} />
            </div>

            <div className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm space-y-2">
              <select className="p-2 rounded w-full" value={state} onChange={e=>setState(e.target.value as keyof typeof states)}>
                {Object.entries(states).map(([k,v])=><option key={k} value={k}>{v}</option>)}
              </select>
              <div className="flex gap-2">
                <input className="min-w-0 flex-1 rounded p-2" type="number" min="0" step="any" placeholder={ar?'الوزن المطلوب (كغ)':'Poids visé (kg)'} value={goal} onChange={e=>setGoal(e.target.value)}/>
                <button className="text-white bg-emerald-800 p-2 rounded" onClick={()=>{
                  try{setLignes(scaleMix(lignes,Number(goal)))}catch(e){alert(String(e))}
                }}>{ar?'تعديل الكميات':'Redimensionner'}</button>
              </div>
              <button className="underline" onClick={async()=>{
                const lib=await db.ingredients.toArray();
                setLignes(prev=>prev.map(l=>{
                  const ing=lib.find(i=>i.id===l.ingredient_id);
                  return ing?{...l,prix_dzd_kg:ing.prix_dzd_kg,prix_inconnu:ing.prix_inconnu}:l;
                }));
              }}>{ar?'تطبيق أسعار المكتبة':'Appliquer les tarifs de la bibliothèque'}</button>
              {incomplete&&<p>{ar?'السعر غير مكتمل':'Coût incomplet'}</p>}
              {selectedFormulaId&&<button className="block underline" onClick={()=>{setSelectedFormulaId(null);setState('draft');setNomFormule(nomFormule+' (2)')}}>{ar?'متابعة العمل على نسخة':'Continuer sur une copie'}</button>}
            </div>
            {/* SÉLECTEUR D'INGRÉDIENTS */}
            <div className="bg-white p-4 rounded-xl shadow-sm mb-4 flex gap-2">
              <select value={selectedIngredientToAdd || ''} onChange={e => setSelectedIngredientToAdd(Number(e.target.value))} className="flex-1 border border-gray-300 rounded-lg p-3 bg-white outline-none">
                <option value="">{uiText("Sélectionner un ingrédient...")}</option>
                {ingredientsLib.map(i => <option key={i.id} value={i.id}>{uiText(i.nom)}</option>)}
              </select>
              <button onClick={addLigne} className="bg-gray-200 px-4 rounded-lg font-bold active:bg-gray-300">{uiText("Ajouter")}</button>
            </div>

            {/* TABLEAU DES QUANTITÉS */}
            <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-4 p-3 space-y-4">
              <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider mb-2">{uiText("Ingrédients & Quantités")}</h3>
              {lignes.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">{uiText("Aucun ingrédient sélectionné. Utilisez le sélecteur ci-dessus.")}</p>
              ) : (
                <div className="space-y-4">
                  {lignes.map(l => {
                    const qty = l.quantite_kg || 0;
                    const prixUnitaire = l.prix_dzd_kg || 0;
                    const coutTotal = qty * prixUnitaire;
                    
                    return (
                      <div key={l.tempId} className="border border-gray-200 rounded-xl p-3 bg-gray-50/50 space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-slate-800 text-base">{uiText(l.nom)}</span>
                          <button onClick={() => removeLigne(l.tempId)} className="text-red-500 hover:text-red-700 p-1">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                          </button>
                        </div>
                        
                        <div className="grid grid-cols-12 gap-3 items-center">
                          <div className="col-span-5">
                            <label className="block text-[10px] text-gray-500 font-bold mb-0.5">{uiText("Quantité (kg)")}</label>
                            <input type="number" step="0.1" value={l.quantite_kg || ''} onChange={e => updateQuantite(l.tempId, parseFloat(e.target.value) || 0)} className="w-full border border-gray-300 rounded-lg p-2 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43] text-sm text-center bg-white" placeholder={uiText("kg")} />
                          </div>
                          <div className="col-span-4 text-center">
                            <label className="block text-[10px] text-gray-500 font-bold mb-0.5">{uiText("Prix (DZD/kg)")}</label>
                            <input type="number" step="any" min="0" value={l.prix_inconnu?'':l.prix_dzd_kg} onChange={e=>setLignes(lignes.map(x=>x===l?{...x,prix_inconnu:e.target.value==='',prix_dzd_kg:Number(e.target.value)}:x))} className="w-full border border-gray-300 rounded-lg p-2 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43] text-sm text-center bg-white" placeholder={uiText("DZD")} />
                          </div>
                          <div className="col-span-3 text-right">
                            <span className="block text-[10px] text-gray-500 font-bold mb-0.5">{uiText("Total (DZD)")}</span>
                            <span className="text-sm font-black text-[#2C5E43]">{l.prix_inconnu?'—':coutTotal.toFixed(2)} {uiText("DZD")}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-6 gap-1 pt-2 border-t border-gray-100 text-[10px] text-gray-600 text-center">
                          <div>
                            <span className="block text-gray-400 font-semibold">UFL</span>
                            <input type="number" step="0.01" value={l.ufl_kg_ms || ''} onChange={e => updateLigneField(l.tempId, 'ufl_kg_ms', parseFloat(e.target.value) || 0)} className="w-full border border-gray-300 rounded text-center text-xs p-0.5 focus:border-[#2C5E43] outline-none bg-white" />
                          </div>
                          <div>
                            <span className="block text-gray-400 font-semibold">PDI</span>
                            <input type="number" value={l.pdi_g_kg_ms || ''} onChange={e => updateLigneField(l.tempId, 'pdi_g_kg_ms', parseFloat(e.target.value) || 0)} className="w-full border border-gray-300 rounded text-center text-xs p-0.5 focus:border-[#2C5E43] outline-none bg-white" />
                          </div>
                          <div>
                            <span className="block text-gray-400 font-semibold">Ca</span>
                            <input type="number" value={l.calcium_g_kg_ms || ''} onChange={e => updateLigneField(l.tempId, 'calcium_g_kg_ms', parseFloat(e.target.value) || 0)} className="w-full border border-gray-300 rounded text-center text-xs p-0.5 focus:border-[#2C5E43] outline-none bg-white" />
                          </div>
                          <div>
                            <span className="block text-gray-400 font-semibold">P</span>
                            <input type="number" value={l.phosphore_g_kg_ms || ''} onChange={e => updateLigneField(l.tempId, 'phosphore_g_kg_ms', parseFloat(e.target.value) || 0)} className="w-full border border-gray-300 rounded text-center text-xs p-0.5 focus:border-[#2C5E43] outline-none bg-white" />
                          </div>
                          <div>
                            <span className="block text-gray-400 font-semibold">MAT</span>
                            <input type="number" value={l.mat_percent || ''} onChange={e => updateLigneField(l.tempId, 'mat_percent', parseFloat(e.target.value) || 0)} className="w-full border border-gray-300 rounded text-center text-xs p-0.5 focus:border-[#2C5E43] outline-none bg-white" />
                          </div>
                          <div>
                            <span className="block text-gray-400 font-semibold">{uiText("Amid")}</span>
                            <input type="number" value={l.amidon_percent || ''} onChange={e => updateLigneField(l.tempId, 'amidon_percent', parseFloat(e.target.value) || 0)} className="w-full border border-gray-300 rounded text-center text-xs p-0.5 focus:border-[#2C5E43] outline-none bg-white" />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RÉSULTAT FINAL DU CALCUL */}
            {lignes.length > 0 && (
              <div className="bg-[#2C5E43] text-white p-4 rounded-xl shadow-lg space-y-3">
                <h3 className="font-bold text-green-200">{uiText("RÉSULTAT DE LA FORMULE")}</h3>
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="bg-white/10 rounded-lg p-2">
                    <p className="text-xs text-green-200">{uiText("Poids Total")}</p>
                    <p className="text-xl font-black">{calculs.totalPoids} {uiText("kg")}</p>
                  </div>
                  <div className="bg-white/10 rounded-lg p-2">
                    <p className="text-xs text-green-200">{uiText("Coût / kg")}</p>
                    <p className="text-xl font-black">{incomplete?'—':calculs.cout_dzd_kg} <span className="text-xs font-normal">{uiText("DZD")}</span></p>
                  </div>
                </div>
                <div className="border-t border-white/20 pt-3 grid grid-cols-2 gap-3 text-center">
                  <div>
                    <p className="text-[10px] text-green-200">{uiText("UFL / kg MS")}</p>
                    <p className="text-xl font-black">{calculs.ufl_final}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-green-200">{uiText("PDI (g) / kg MS")}</p>
                    <p className="text-xl font-black">{calculs.pdi_final}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-green-200">{uiText("Calcium (Ca)")}</p>
                    <p className="text-xl font-black">{calculs.calcium_final} {uiText("g/kg")}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-green-200">{uiText("Phosphore (P)")}</p>
                    <p className="text-xl font-black">{calculs.phosphore_final} {uiText("g/kg")}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-green-200">MAT</p>
                    <p className="text-xl font-black">{calculs.mat_final} %</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-green-200">{uiText("Amidon")}</p>
                    <p className="text-xl font-black">{calculs.amidon_final} %</p>
                  </div>
                </div>
                <p className="text-[10px] text-green-300 text-center">{uiText("(Calcul : Sommes des apports divisées par le poids total)")}</p>
                
                <button onClick={handleSaveFormula} disabled={calculs.totalPoids === 0} className="w-full bg-white text-[#2C5E43] font-extrabold py-4 rounded-xl mt-2 disabled:bg-gray-400 active:scale-[0.98] transition-transform">
                  {uiText("SAUVEGARDER CETTE FORMULE")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
