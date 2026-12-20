import { uiText } from '../utils/uiText';
// src/nutrition/IngredientLibrary.tsx
import { useState, useEffect } from 'react';
import { db, type Ingredient } from '../db';

export const IngredientLibrary = ({ onNavigate }: { onNavigate: (view: any) => void }) => {
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [selected, setSelected] = useState<Ingredient | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ 
    nom: '', 
    ufl_kg_ms: '', 
    pdi_g_kg_ms: '', 
    prix_dzd_kg: '',
    calcium_g_kg_ms: '',
    phosphore_g_kg_ms: '',
    mat_percent: '',
    amidon_percent: ''
  });

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    let list = await db.ingredients.toArray();
    if (list.length > 0 && list.some(i => i.calcium_g_kg_ms === undefined)) {
      await db.ingredients.clear();
      list = [];
    }
    if (list.length === 0) {
      const defaults: Omit<Ingredient, 'id'>[] = [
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
      list = await db.ingredients.toArray();
    }
    setIngredients(list);
  };

  const openAdd = () => {
    setSelected({nom:'',prix_inconnu:true,prix_dzd_kg:0,ufl_kg_ms:0,pdi_g_kg_ms:0,calcium_g_kg_ms:0,phosphore_g_kg_ms:0,mat_percent:0,amidon_percent:0});
    setForm({ 
      nom: '', 
      ufl_kg_ms: '', 
      pdi_g_kg_ms: '', 
      prix_dzd_kg: '',
      calcium_g_kg_ms: '',
      phosphore_g_kg_ms: '',
      mat_percent: '',
      amidon_percent: ''
    });
    setIsEditing(false);
  };

  const openEdit = (ing: Ingredient) => {
    setSelected(ing);
    setForm({ 
      nom: ing.nom, 
      ufl_kg_ms: ing.ufl_kg_ms.toString(), 
      pdi_g_kg_ms: ing.pdi_g_kg_ms.toString(), 
      prix_dzd_kg: ing.prix_inconnu ? '' : String(ing.prix_dzd_kg ?? ''),
      calcium_g_kg_ms: (ing.calcium_g_kg_ms || 0).toString(),
      phosphore_g_kg_ms: (ing.phosphore_g_kg_ms || 0).toString(),
      mat_percent: (ing.mat_percent || 0).toString(),
      amidon_percent: (ing.amidon_percent || 0).toString()
    });
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!form.nom) return alert(uiText("Le nom est obligatoire"));
    const price=form.prix_dzd_kg===''?null:Number(form.prix_dzd_kg);
    if(price!==null&&(!Number.isFinite(price)||price<0))return alert('Prix invalide · سعر غير صالح');
    const entry={date:new Date().toISOString(),prix:price};
    const data = {
      prix_inconnu:price===null,
      nom: form.nom, 
      ufl_kg_ms: parseFloat(form.ufl_kg_ms) || 0, 
      pdi_g_kg_ms: parseFloat(form.pdi_g_kg_ms) || 0, 
      prix_dzd_kg: parseFloat(form.prix_dzd_kg) || 0,
      calcium_g_kg_ms: parseFloat(form.calcium_g_kg_ms) || 0,
      phosphore_g_kg_ms: parseFloat(form.phosphore_g_kg_ms) || 0,
      mat_percent: parseFloat(form.mat_percent) || 0,
      amidon_percent: parseFloat(form.amidon_percent) || 0
    };
    if (isEditing && selected?.id) {
      const saved=await db.transaction('rw',db.ingredients,async()=>{
        const current=await db.ingredients.get(selected.id!);
        if(!current||JSON.stringify(current)!==JSON.stringify(selected))throw Error('Actualiser · تحديث');
        const old=current.prix_inconnu?null:current.prix_dzd_kg;
        const tarifs=current.tarifs||[{date:'',prix:old}];
        await db.ingredients.update(selected.id!,{...data,tarifs:old===price?tarifs:[...tarifs,entry]});
        return true;
      }).catch(e=>{alert(String(e));return false});
      if(!saved)return;
    } else {
      await db.ingredients.add({...data,tarifs:[entry]});
    }
    setSelected(null);
    load();
  };

  const handleDelete = async () => {
    if (!selected?.id) return;
    const confirmCode = window.prompt(`Supprimer ${selected.nom} de la bibliothèque ?\nTapez 'o' ou '0' pour confirmer :`);
    const cleanCode = confirmCode?.trim().toLowerCase();
    if (cleanCode !== 'o' && cleanCode !== '0') {
      alert(uiText("Suppression annulée (code incorrect)."));
      return;
    }
    await db.ingredients.delete(selected.id);
    setSelected(null);
    load();
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-white border-b border-gray-200 p-4 ps-14 sticky top-0 z-10 flex flex-wrap gap-2 justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-gray-800">{uiText("Bibliothèque Ingrédients")}</h1>
          <p className="text-sm text-gray-500">{uiText("Espace Nutritionniste (Matières Premières)")}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onNavigate('formula-factory')} className="bg-gray-800 text-white px-4 py-2 rounded-lg font-bold text-sm active:scale-95 transition-transform">
            {uiText("Formules")}
          </button>
          <button onClick={openAdd} className="bg-[#2C5E43] text-white px-4 py-2 rounded-lg font-bold text-sm active:scale-95 transition-transform flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            {uiText("Ajouter")}
          </button>
        </div>
      </header>

      <div className="p-4 space-y-3">
        {ingredients.map(ing => (
          <div key={ing.id} onClick={() => openEdit(ing)} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 cursor-pointer active:bg-gray-50 flex justify-between items-center">
            <div>
              <h3 className="font-extrabold text-slate-800">{uiText(ing.nom)}</h3>
              <div className="flex gap-4 mt-1 text-sm text-gray-600">
                <span><b>{ing.ufl_kg_ms}</b> UFL</span>
                <span><b>{ing.pdi_g_kg_ms}</b> {uiText("g PDI")}</span>
              </div>
            </div>
            {ing.prix_inconnu && <span>{uiText("— DZD")}</span>}
            {!ing.prix_inconnu && (
              <span className="text-sm font-black text-[#2C5E43] bg-green-50 px-2 py-1 rounded">{ing.prix_dzd_kg} {uiText("DZD")}</span>
            )}
          </div>
        ))}
      </div>

      {/* PANNEAU D'ÉDITION / AJOUT */}
      {selected !== null && (
        <div className="absolute inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelected(null)}></div>
          <div className="relative max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl p-6 shadow-2xl">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4"></div>
            <h2 className="text-lg font-extrabold text-gray-800 text-center mb-6">{isEditing ? `Modifier : ${selected.nom}` : 'Nouvel Ingrédient'}</h2>
            
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">{uiText("Nom de l'ingrédient *")}</label>
                <input type="text" value={form.nom} onChange={e => setForm({...form, nom: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder={uiText("Ex: Tourteau de colza")} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">{uiText("UFL / kg MS")}</label>
                  <input type="number" step="0.01" value={form.ufl_kg_ms} onChange={e => setForm({...form, ufl_kg_ms: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="0.00" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">{uiText("PDI (g) / kg MS")}</label>
                  <input type="number" step="1" value={form.pdi_g_kg_ms} onChange={e => setForm({...form, pdi_g_kg_ms: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="—" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">{uiText("Calcium (Ca)")}</label>
                  <input type="number" step="0.1" value={form.calcium_g_kg_ms} onChange={e => setForm({...form, calcium_g_kg_ms: e.target.value})} className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="—" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">{uiText("Phosphore (P)")}</label>
                  <input type="number" step="0.1" value={form.phosphore_g_kg_ms} onChange={e => setForm({...form, phosphore_g_kg_ms: e.target.value})} className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="—" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">MAT (%)</label>
                  <input type="number" step="0.1" value={form.mat_percent} onChange={e => setForm({...form, mat_percent: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="—" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">{uiText("Amidon (%)")}</label>
                  <input type="number" step="0.1" value={form.amidon_percent} onChange={e => setForm({...form, amidon_percent: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="—" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">{uiText("Prix d'achat (DZD / kg)")}</label>
                <span className="block text-xs">{uiText("Vide = inconnu · 0 = gratuit")}<br/>فارغ = غير معروف · 0 = مجاني</span>
                <details className="text-xs"><summary>{uiText("Historique · سجل الأسعار")}</summary>{selected.tarifs?.slice().reverse().map((h,i)=><p key={i}>{h.date?new Date(h.date).toLocaleString():'Ancien tarif'} · {h.prix??'—'} {uiText("DZD/kg")}</p>)}</details>
                <input type="number" min="0" step="any" value={form.prix_dzd_kg} onChange={e => setForm({...form, prix_dzd_kg: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="—" />
                <p className="text-[10px] text-gray-400 mt-1"></p>
              </div>
            </div>

            <div className="flex gap-2">
              <button onClick={handleSave} className="flex-1 bg-[#2C5E43] text-white font-bold py-3 rounded-xl">
                {isEditing ? 'Valider' : 'Ajouter'}
              </button>
              {isEditing && (
                <button onClick={handleDelete} className="flex-1 bg-red-50 text-red-600 font-bold py-3 rounded-xl flex items-center justify-center gap-1">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  {uiText("Supprimer")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
