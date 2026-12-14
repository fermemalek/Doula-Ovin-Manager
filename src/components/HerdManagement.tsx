import React, { useState } from 'react';
import { 
  Plus, 
  Search, 
  Trash2, 
  Baby, 
  ShieldAlert, 
  LineChart, 
  Heart, 
  Info,
  Calendar, 
  Activity
} from 'lucide-react';
import type { Animal, TreatmentRecord } from '../types';

interface HerdManagementProps {
  animals: Animal[];
  onSaveAnimal: (animal: Animal) => void;
  onDeleteAnimal: (idUnique: string) => void;
  showAddFormByDefault?: boolean;
}

export const HerdManagement: React.FC<HerdManagementProps> = ({
  animals,
  onSaveAnimal,
  onDeleteAnimal,
  showAddFormByDefault = false
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [showAddForm, setShowAddForm] = useState(showAddFormByDefault);
  const [selectedAnimal, setSelectedAnimal] = useState<Animal | null>(null);
  
  // Birth Wizard State
  const [showBirthWizard, setShowBirthWizard] = useState(false);
  const [birthMotherId, setBirthMotherId] = useState('');
  const [birthLambId, setBirthLambId] = useState('');
  const [birthWeight, setBirthWeight] = useState(3.5);
  const [colostrumBrix, setColostrumBrix] = useState<number>(25);
  const birthDate = new Date().toISOString().substring(0, 16);
  const [checklist, setChecklist] = useState<string[]>([]);
  
  // Custom Fields Temp State
  const [customKey, setCustomKey] = useState('');
  const [customVal, setCustomVal] = useState('');
  const [tempCustomFields, setTempCustomFields] = useState<Record<string, string>>({});

  // New Animal Form State
  const [newId, setNewId] = useState('');
  const [newOrientation, setNewOrientation] = useState<'Reproduction' | 'Engraissement' | 'Sélection de Race'>('Reproduction');
  const [newRace, setNewRace] = useState('Ouled Djellal');
  const [newWeight, setNewWeight] = useState(40);
  const [newHauteur, setNewHauteur] = useState(65);
  const [newLongueur, setNewLongueur] = useState(70);
  const newSigns = '';
  const [newPrice, setNewPrice] = useState(35000);
  const newProvenance = 'Marché de Djelfa';
  const [newMother, setNewMother] = useState('');
  const [newFather, setNewFather] = useState('');
  const [newHealth, setNewHealth] = useState<'Sain' | 'Malade' | 'En traitement'>('Sain');

  // Treatment record form state
  const [treatmentType, setTreatmentType] = useState<'Vaccin' | 'Déparasitage' | 'Soin individuel' | 'Autre'>('Vaccin');
  const [treatmentProduct, setTreatmentProduct] = useState('');
  const [treatmentRappel, setTreatmentRappel] = useState('');

  // Weight record state
  const [newPeseeDate, setNewPeseeDate] = useState(new Date().toISOString().substring(0, 10));
  const [newPeseeWeight, setNewPeseeWeight] = useState(40);

  const handleAddCustomField = () => {
    if (customKey && customVal) {
      setTempCustomFields(prev => ({ ...prev, [customKey]: customVal }));
      setCustomKey('');
      setCustomVal('');
    }
  };

  const handleCreateAnimal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newId) return;

    const animal: Animal = {
      id_unique: newId,
      categorie_orientation: newOrientation,
      race: newRace,
      poids_initial: newWeight,
      gabarit: {
        hauteur_tour_de_poitrine: newHauteur,
        longueur_corps: newLongueur
      },
      signes_distinctifs: newSigns,
      date_arrivee: new Date().toISOString().substring(0, 10),
      prix_achat: newPrice,
      provenance: newProvenance,
      id_mere: newMother || undefined,
      id_pere: newFather || undefined,
      etat_sante_actuel: newHealth,
      historique_traitements: [],
      historique_pesees: [{ date_pesee: new Date().toISOString().substring(0, 10), poids_kg: newWeight }],
      historique_nec: [{ date_note: new Date().toISOString().substring(0, 10), valeur_nec: 3 }],
      champs_personnalises: tempCustomFields,
      galerie_fichiers: []
    };

    onSaveAnimal(animal);
    
    // Reset
    setNewId('');
    setTempCustomFields({});
    setShowAddForm(false);
  };

  const handleAddTreatment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnimal || !treatmentProduct) return;

    const newRecord: TreatmentRecord = {
      date_intervention: new Date().toISOString().substring(0, 10),
      type_action: treatmentType,
      produit_utilise: treatmentProduct,
      date_rappel_prevue: treatmentRappel || undefined
    };

    const updated: Animal = {
      ...selectedAnimal,
      historique_traitements: [...(selectedAnimal.historique_traitements || []), newRecord]
    };

    onSaveAnimal(updated);
    setSelectedAnimal(updated);
    setTreatmentProduct('');
    setTreatmentRappel('');
  };

  const handleAddPesee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnimal) return;

    const updated: Animal = {
      ...selectedAnimal,
      historique_pesees: [
        ...(selectedAnimal.historique_pesees || []),
        { date_pesee: newPeseeDate, poids_kg: newPeseeWeight }
      ]
    };

    onSaveAnimal(updated);
    setSelectedAnimal(updated);
  };

  const handleToggleChecklist = (item: string) => {
    setChecklist(prev => 
      prev.includes(item) ? prev.filter(i => i !== item) : [...prev, item]
    );
  };

  const handleDeclareBirthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!birthLambId) return;

    const lamb: Animal = {
      id_unique: birthLambId,
      categorie_orientation: 'Reproduction', // default
      race: selectedAnimal?.race || 'Ouled Djellal',
      poids_initial: birthWeight,
      gabarit: {},
      signes_distinctifs: `Nouveau-né de la mère ${birthMotherId}`,
      date_arrivee: birthDate.substring(0, 10),
      prix_achat: 0,
      provenance: 'Né sur l\'exploitation',
      id_mere: birthMotherId,
      etat_sante_actuel: 'Sain',
      historique_traitements: [],
      historique_pesees: [{ date_pesee: birthDate.substring(0, 10), poids_kg: birthWeight }],
      historique_nec: [{ date_note: birthDate.substring(0, 10), valeur_nec: 3 }],
      champs_personnalises: {},
      galerie_fichiers: [],
      birthDate: birthDate,
      colostrumBrix: colostrumBrix,
      colostrumReceivedMl: birthWeight * 100, // 10% rule
      checklistCompleted: checklist
    };

    onSaveAnimal(lamb);
    setShowBirthWizard(false);
    setBirthLambId('');
    setChecklist([]);
  };

  const filteredAnimals = animals.filter(animal => {
    const matchesSearch = animal.id_unique.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          animal.race.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = filterCategory === 'All' || animal.categorie_orientation === filterCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-6">
      {/* Top action bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Gestion du Troupeau</h2>
          <p className="text-slate-500 text-sm">Visualisez et gérez la base de données de vos ovins et le suivi généalogique.</p>
        </div>
        <button
          onClick={() => {
            setShowAddForm(!showAddForm);
            setSelectedAnimal(null);
          }}
          className="bg-primary hover:bg-primary-dark text-white font-semibold py-2.5 px-4 rounded-xl shadow-md flex items-center gap-2 text-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          Nouveau Mouton
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN: List & Filters */}
        <div className={`${(selectedAnimal || showAddForm || showBirthWizard) ? 'hidden lg:block' : 'block'} lg:col-span-1 space-y-4`}>
          <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-sm space-y-4">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher par boucle, race..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            
            {/* Category Filter */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {['All', 'Reproduction', 'Engraissement', 'Sélection de Race'].map(cat => (
                <button
                  key={cat}
                  onClick={() => setFilterCategory(cat)}
                  className={`text-xs px-3 py-1.5 rounded-full font-medium transition-colors whitespace-nowrap ${
                    filterCategory === cat
                      ? 'bg-primary text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat === 'All' ? 'Tous' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Animals List */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden max-h-[500px] overflow-y-auto">
            {filteredAnimals.length === 0 ? (
              <div className="p-8 text-center text-slate-400">Aucun animal trouvé</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredAnimals.map(animal => {
                  const isSelected = selectedAnimal?.id_unique === animal.id_unique;
                  return (
                    <div
                      key={animal.id_unique}
                      onClick={() => {
                        setSelectedAnimal(animal);
                        setShowAddForm(false);
                      }}
                      className={`p-4 flex items-center justify-between cursor-pointer transition-colors ${
                        isSelected ? 'bg-emerald-50/50 border-l-4 border-primary' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-lg">
                          🐑
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-800 font-mono text-sm">Boucle: {animal.id_unique}</h4>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-slate-400">{animal.race}</span>
                            <span className="w-1 h-1 bg-slate-300 rounded-full"></span>
                            <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full">
                              {animal.categorie_orientation}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Health Status Badge */}
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        animal.etat_sante_actuel === 'Sain' 
                          ? 'bg-emerald-100 text-emerald-700' 
                          : animal.etat_sante_actuel === 'Malade'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}>
                        {animal.etat_sante_actuel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Detail / Form */}
        <div className={`${(!selectedAnimal && !showAddForm && !showBirthWizard) ? 'hidden lg:block' : 'block'} lg:col-span-2 space-y-6`}>
          {/* Back button for mobile */}
          {(selectedAnimal || showAddForm || showBirthWizard) && (
            <button
              onClick={() => {
                setSelectedAnimal(null);
                setShowAddForm(false);
                setShowBirthWizard(false);
              }}
              className="lg:hidden bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-2 px-4 rounded-xl text-xs flex items-center gap-1.5"
            >
              ← Retour à la liste
            </button>
          )}

          {/* Birth Wizard Modal Simulator */}
          {showBirthWizard && selectedAnimal && (
            <div className="bg-white border-2 border-emerald-500 rounded-2xl p-6 shadow-xl space-y-4">
              <div className="flex items-center gap-2 text-primary font-bold">
                <Baby className="w-6 h-6" />
                <h3>Protocole Agnelage & Déclaration de Naissance</h3>
              </div>
              <p className="text-slate-500 text-xs">
                Déclarez la naissance de l'agneau de la mère <strong>{selectedAnimal.id_unique}</strong>. Le calculateur appliquera la règle des 10% de colostrum.
              </p>

              <form onSubmit={handleDeclareBirthSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Mère ID</label>
                    <input
                      type="text"
                      value={birthMotherId}
                      disabled
                      className="w-full bg-slate-100 border border-slate-200 rounded-xl p-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Boucle Agneau ID (Obligatoire)</label>
                    <input
                      type="text"
                      value={birthLambId}
                      onChange={e => setBirthLambId(e.target.value)}
                      placeholder="Ex: A9021"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-mono focus:border-primary focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Poids de Naissance (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      max="10"
                      value={birthWeight}
                      onChange={e => setBirthWeight(parseFloat(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:border-primary focus:outline-none font-bold"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Qualité Colostrum (Brix)</label>
                    <select
                      value={colostrumBrix}
                      onChange={e => setColostrumBrix(parseInt(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:border-primary focus:outline-none"
                    >
                      <option value={32}>Excellent (&gt; 30 Brix)</option>
                      <option value={24}>Moyen (22 - 25 Brix)</option>
                      <option value={18}>Mauvais (&lt; 22 Brix)</option>
                    </select>
                  </div>
                </div>

                {/* Colostrum Alert Box */}
                {colostrumBrix < 22 && (
                  <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl text-red-700 text-xs flex gap-2">
                    <ShieldAlert className="w-5 h-5 flex-shrink-0" />
                    <div>
                      <strong>Alerte :</strong> Colostrum de faible qualité. Pensez à utiliser une banque de colostrum ou un substitut.
                    </div>
                  </div>
                )}

                {/* Colostrum Calculator Output */}
                <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl text-emerald-800 text-sm space-y-1">
                  <strong>Quantité minimale de Colostrum à distribuer (premières 24h) :</strong>
                  <div className="text-xl font-bold text-emerald-700 font-mono">
                    {Math.round(birthWeight * 100)} ml
                  </div>
                  <div className="text-xs text-emerald-600">
                    Soit 10% du poids vif ({birthWeight} kg), à diviser en 3 ou 4 repas de {Math.round((birthWeight * 100) / 4)} ml.
                  </div>
                </div>

                {/* Checklist */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-500">Gestes Sanitaires Immédiats</label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-700">
                    {[
                      'Dégagement des voies respiratoires nose/mouth',
                      'Désinfection du cordon ombilical à l\'iode 7%',
                      'Vérification de la tétine de la mère',
                      'Aide à la première tétée sous 2h'
                    ].map(item => (
                      <label key={item} className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checklist.includes(item)}
                          onChange={() => handleToggleChecklist(item)}
                          className="rounded text-primary focus:ring-primary w-4 h-4"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 35h alarm notice */}
                <div className="bg-slate-50 border border-slate-250 p-3 rounded-xl text-xs text-slate-600 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-slate-500" />
                  <span>
                    Une alerte critique sera programmée automatiquement à <strong>+35 heures</strong> pour la pesée de contrôle et la vigor test.
                  </span>
                </div>

                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setShowBirthWizard(false)}
                    className="px-4 py-2 border border-slate-200 rounded-xl text-xs text-slate-600"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-semibold"
                  >
                    Enregistrer Naissance
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Add Animal Form */}
          {showAddForm && (
            <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-sm space-y-6">
              <h3 className="text-lg font-bold text-slate-800">Acheter ou Enregistrer un Ovin</h3>
              <form onSubmit={handleCreateAnimal} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Boucle ID (RFID/Unique)</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: FR9832"
                      value={newId}
                      onChange={e => setNewId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-primary font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Catégorie & Orientation</label>
                    <select
                      value={newOrientation}
                      onChange={e => setNewOrientation(e.target.value as any)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-primary"
                    >
                      <option value="Reproduction">Reproduction</option>
                      <option value="Engraissement">Engraissement</option>
                      <option value="Sélection de Race">Sélection de Race</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Race</label>
                    <input
                      type="text"
                      value={newRace}
                      onChange={e => setNewRace(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Poids Initial (kg)</label>
                    <input
                      type="number"
                      value={newWeight}
                      onChange={e => setNewWeight(parseFloat(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Prix d'Achat (DZD)</label>
                    <input
                      type="number"
                      value={newPrice}
                      onChange={e => setNewPrice(parseFloat(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Père ID (Parenté)</label>
                    <input
                      type="text"
                      placeholder="Optionnel"
                      value={newFather}
                      onChange={e => setNewFather(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-primary font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Mère ID (Parenté)</label>
                    <input
                      type="text"
                      placeholder="Optionnel"
                      value={newMother}
                      onChange={e => setNewMother(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-primary font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Hauteur Poitrine (cm)</label>
                    <input
                      type="number"
                      value={newHauteur}
                      onChange={e => setNewHauteur(parseFloat(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Longueur Corps (cm)</label>
                    <input
                      type="number"
                      value={newLongueur}
                      onChange={e => setNewLongueur(parseFloat(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Statut Médical Initial</label>
                    <select
                      value={newHealth}
                      onChange={e => setNewHealth(e.target.value as any)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm"
                    >
                      <option value="Sain">Sain</option>
                      <option value="Malade">Malade</option>
                      <option value="En traitement">En traitement</option>
                    </select>
                  </div>
                </div>

                {/* Custom Fields Builder */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <span className="text-xs font-semibold text-slate-600 block">Champs Personnalisés Dynamiques</span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Clé (ex: Qualité Laine)"
                      value={customKey}
                      onChange={e => setCustomKey(e.target.value)}
                      className="bg-white border border-slate-250 rounded-lg p-2 text-xs flex-1"
                    />
                    <input
                      type="text"
                      placeholder="Valeur (ex: Excellente)"
                      value={customVal}
                      onChange={e => setCustomVal(e.target.value)}
                      className="bg-white border border-slate-250 rounded-lg p-2 text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomField}
                      className="bg-slate-700 text-white rounded-lg px-3 py-2 text-xs"
                    >
                      Ajouter
                    </button>
                  </div>
                  
                  {/* Custom fields list */}
                  {Object.keys(tempCustomFields).length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                      {Object.entries(tempCustomFields).map(([k, v]) => (
                        <span key={k} className="text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-100 rounded px-2 py-0.5">
                          <strong>{k}:</strong> {v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="border border-slate-200 text-slate-500 rounded-xl px-4 py-2 text-sm"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="bg-primary hover:bg-primary-dark text-white rounded-xl px-4 py-2 text-sm font-semibold"
                  >
                    Enregistrer l'Animal
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Animal Details Panel */}
          {selectedAnimal ? (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              {/* Header */}
              <div className="p-6 bg-slate-900 text-white flex items-start justify-between">
                <div className="flex gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center text-3xl">
                    🐑
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-bold font-mono">Boucle: {selectedAnimal.id_unique}</h3>
                      <span className="text-[10px] bg-primary/30 text-emerald-300 font-semibold px-2 py-0.5 rounded-full border border-emerald-500/20">
                        {selectedAnimal.categorie_orientation}
                      </span>
                    </div>
                    <p className="text-slate-400 text-xs mt-1">Race: {selectedAnimal.race} • Provenance: {selectedAnimal.provenance}</p>
                  </div>
                </div>

                <div className="flex gap-2">
                  {selectedAnimal.categorie_orientation === 'Reproduction' && (
                    <button
                      onClick={() => {
                        setBirthMotherId(selectedAnimal.id_unique);
                        setShowBirthWizard(true);
                      }}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl p-2 flex items-center gap-1.5 text-xs font-semibold"
                    >
                      <Baby className="w-4 h-4" />
                      Déclarer Naissance
                    </button>
                  )}
                  <button
                    onClick={() => {
                      onDeleteAnimal(selectedAnimal.id_unique);
                      setSelectedAnimal(null);
                    }}
                    className="bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white rounded-xl p-2.5 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Tabs / Subsections */}
              <div className="p-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Left sub-column: Info */}
                  <div className="space-y-4">
                    <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2 pb-2 border-b">
                      <Info className="w-4 h-4 text-slate-500" />
                      Descriptif & Parenté
                    </h4>
                    
                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                        <span className="text-slate-400 uppercase font-medium">Père</span>
                        <p className="font-mono font-bold mt-1 text-slate-700">{selectedAnimal.id_pere || 'Inconnu'}</p>
                      </div>
                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                        <span className="text-slate-400 uppercase font-medium">Mère</span>
                        <p className="font-mono font-bold mt-1 text-slate-700">{selectedAnimal.id_mere || 'Inconnue'}</p>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between py-1.5 border-b border-slate-100">
                        <span className="text-slate-500">Poids initial :</span>
                        <span className="font-bold text-slate-800">{selectedAnimal.poids_initial} kg</span>
                      </div>
                      {selectedAnimal.gabarit && (
                        <>
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Hauteur Tour Poitrine :</span>
                            <span className="font-semibold text-slate-800">{selectedAnimal.gabarit.hauteur_tour_de_poitrine || '--'} cm</span>
                          </div>
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Longueur Corps :</span>
                            <span className="font-semibold text-slate-800">{selectedAnimal.gabarit.longueur_corps || '--'} cm</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between py-1.5 border-b border-slate-100">
                        <span className="text-slate-500">Signes distinctifs :</span>
                        <span className="text-slate-650 italic">{selectedAnimal.signes_distinctifs || 'Aucun'}</span>
                      </div>
                    </div>

                    {/* Custom fields list */}
                    {Object.keys(selectedAnimal.champs_personnalises || {}).length > 0 && (
                      <div className="pt-2">
                        <span className="text-xs font-semibold text-slate-600 block mb-2">Champs Personnalisés</span>
                        <div className="grid grid-cols-2 gap-2">
                          {Object.entries(selectedAnimal.champs_personnalises).map(([k, v]) => (
                            <div key={k} className="bg-slate-50 p-2 rounded-lg border border-slate-200 text-xs">
                              <span className="text-slate-400 block text-[9px] uppercase">{k}</span>
                              <span className="font-semibold text-slate-700">{v}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right sub-column: Performance & GMQ */}
                  <div className="space-y-4">
                    <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2 pb-2 border-b">
                      <LineChart className="w-4 h-4 text-slate-500" />
                      Performances & Courbe de Croissance
                    </h4>

                    {/* Render growth comparison chart as SVG */}
                    {(() => {
                      const weights = selectedAnimal.historique_pesees || [];
                      const p0 = weights[0]?.poids_kg || selectedAnimal.poids_initial;
                      const p30 = weights[1]?.poids_kg || p0;
                      const p90 = weights[2]?.poids_kg || p30;
                      
                      // Calculate GMQs
                      const gmq30 = Math.round(((p30 - p0) / 30) * 1000);
                      const gmq90 = Math.round(((p90 - p30) / 60) * 1000);
                      const gmqGlobal = Math.round(((p90 - p0) / 90) * 1000);

                      // Routing decision
                      let route = 'VENTE IMMEDIATE (Sous-performance)';
                      let routeColor = 'bg-red-50 text-red-700 border-red-200';
                      let routeColorTag = '🔴';
                      if (gmqGlobal >= 250) {
                        route = 'ENGRAISSEMENT INTENSIF (Présélection de Race)';
                        routeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                        routeColorTag = '🟢';
                      } else if (gmqGlobal >= 180) {
                        route = 'PRODUCTION / SOUCHE (Renouvellement)';
                        routeColor = 'bg-amber-50 text-amber-700 border-amber-200';
                        routeColorTag = '🟡';
                      }

                      return (
                        <div className="space-y-4">
                          <div className="h-28 w-full bg-slate-50 rounded-xl p-4 flex items-end justify-around border">
                            {/* P0 bar */}
                            <div className="flex flex-col items-center">
                              <span className="text-[10px] font-bold text-slate-600 font-mono mb-1">{p0} kg</span>
                              <div className="w-8 bg-slate-400 rounded-t-md" style={{ height: `${p0 * 2}px` }}></div>
                              <span className="text-[9px] text-slate-400 mt-1 uppercase font-bold">P0</span>
                            </div>
                            {/* P30 bar */}
                            <div className="flex flex-col items-center">
                              <span className="text-[10px] font-bold text-slate-600 font-mono mb-1">{p30} kg</span>
                              <div className="w-8 bg-primary-light rounded-t-md" style={{ height: `${p30 * 2}px` }}></div>
                              <span className="text-[9px] text-slate-400 mt-1 uppercase font-bold">P30</span>
                            </div>
                            {/* P90 bar */}
                            <div className="flex flex-col items-center">
                              <span className="text-[10px] font-bold text-slate-600 font-mono mb-1">{p90} kg</span>
                              <div className="w-8 bg-primary rounded-t-md" style={{ height: `${p90 * 2}px` }}></div>
                              <span className="text-[9px] text-slate-400 mt-1 uppercase font-bold">P90</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center text-xs">
                            <div className="bg-slate-50 p-2 rounded-lg border">
                              <span className="text-[9px] text-slate-400 block uppercase font-semibold">GMQ P30</span>
                              <span className="font-bold text-slate-700 font-mono">{gmq30} g/j</span>
                            </div>
                            <div className="bg-slate-50 p-2 rounded-lg border">
                              <span className="text-[9px] text-slate-400 block uppercase font-semibold">GMQ P90</span>
                              <span className="font-bold text-slate-700 font-mono">{gmq90} g/j</span>
                            </div>
                            <div className="bg-slate-50 p-2 rounded-lg border">
                              <span className="text-[9px] text-slate-400 block uppercase font-semibold">GMQ Global</span>
                              <span className="font-bold text-emerald-700 font-mono">{gmqGlobal} g/j</span>
                            </div>
                          </div>

                          {/* Routing output box */}
                          <div className={`p-4 rounded-xl border text-xs ${routeColor}`}>
                            <div className="font-bold flex items-center gap-1.5">
                              <span>{routeColorTag}</span>
                              <span>Conseil d'Orientation :</span>
                            </div>
                            <p className="mt-1 font-semibold">{route}</p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Treatment logger section */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                  <div className="space-y-4">
                    <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2 pb-2 border-b">
                      <Heart className="w-4 h-4 text-red-500" />
                      Traitements & Carnet Sanitaire
                    </h4>
                    
                    <form onSubmit={handleAddTreatment} className="flex gap-2">
                      <select
                        value={treatmentType}
                        onChange={e => setTreatmentType(e.target.value as any)}
                        className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs"
                      >
                        <option value="Vaccin">Vaccin</option>
                        <option value="Déparasitage">Déparasitage</option>
                        <option value="Soin individuel">Soin</option>
                      </select>
                      <input
                        type="text"
                        required
                        placeholder="Produit (ex: Ivermectine)"
                        value={treatmentProduct}
                        onChange={e => setTreatmentProduct(e.target.value)}
                        className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs flex-1"
                      />
                      <button
                        type="submit"
                        className="bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg px-3 py-2"
                      >
                        Ajouter
                      </button>
                    </form>

                    <div className="max-h-36 overflow-y-auto space-y-2 text-xs">
                      {selectedAnimal.historique_traitements?.length === 0 ? (
                        <p className="text-slate-400 italic">Aucun traitement enregistré.</p>
                      ) : (
                        selectedAnimal.historique_traitements?.map((t, idx) => (
                          <div key={idx} className="bg-slate-50 p-2 rounded-lg border border-slate-100 flex justify-between items-center">
                            <div>
                              <span className="font-bold text-slate-700">{t.type_action}</span> : {t.produit_utilise}
                            </div>
                            <span className="text-[10px] text-slate-400 font-mono">{t.date_intervention}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Add weighing history logging */}
                  <div className="space-y-4">
                    <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2 pb-2 border-b">
                      <Activity className="w-4 h-4 text-emerald-500" />
                      Historique des Pesées
                    </h4>

                    <form onSubmit={handleAddPesee} className="flex gap-2">
                      <input
                        type="date"
                        value={newPeseeDate}
                        onChange={e => setNewPeseeDate(e.target.value)}
                        className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono"
                      />
                      <input
                        type="number"
                        step="0.1"
                        required
                        placeholder="Poids en kg"
                        value={newPeseeWeight}
                        onChange={e => setNewPeseeWeight(parseFloat(e.target.value))}
                        className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-bold w-24"
                      />
                      <button
                        type="submit"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg px-3 py-2"
                      >
                        Peser
                      </button>
                    </form>

                    <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs font-mono">
                      {selectedAnimal.historique_pesees?.map((p, idx) => (
                        <div key={idx} className="flex justify-between py-1 border-b border-slate-100">
                          <span className="text-slate-500">{p.date_pesee}</span>
                          <span className="font-bold text-slate-800">{p.poids_kg} kg</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
              <Info className="w-8 h-8 text-slate-300" />
              <p>Sélectionnez un animal dans la liste pour afficher ses performances individuelles.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
