// src/birth/BirthDeclarationForm.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db, type Animal } from '../db';
import { genererChronoAutomatique } from '../utils/chrono';

export const BirthDeclarationForm = () => {
  const [idMere, setIdMere] = useState('');
  const [idPere, setIdPere] = useState('');
  const [poidsNaissance, setPoidsNaissance] = useState<string>('');
  const [sexe, setSexe] = useState<'male' | 'femelle' | ''>('');
  const [brixValue, setBrixValue] = useState<string>('');
  const [checklist, setChecklist] = useState([false, false, false, false]);
  const [animauxList, setAnimauxList] = useState<Animal[]>([]);
  const [anneeAgneau, setAnneeAgneau] = useState(new Date().getFullYear().toString().slice(-2));
  const [wilayaAgneau, setWilayaAgneau] = useState('00'); // '00' par défaut pour "Né sur l'exploitation"
  const [chronoAgneau, setChronoAgneau] = useState('00000');

  // Filtrage des listes par sexe
  const meresList = useMemo(() => {
    return animauxList.filter(a => a.sexe === 'femelle');
  }, [animauxList]);

  const peresList = useMemo(() => {
    return animauxList.filter(a => a.sexe === 'male');
  }, [animauxList]);

  // Calculs dynamiques
  const colostrumData = useMemo(() => {
    const poids = parseFloat(poidsNaissance);
    const brix = parseFloat(brixValue);
    
    if (isNaN(poids) || isNaN(brix)) return null;

    let status = 'Excellent';
    let isAlert = false;
    let alertMsg = '';

    if (brix < 22) {
      status = 'Mauvais';
      isAlert = true;
      alertMsg = 'Colostrum de faible qualité. Pensez à utiliser une banque de colostrum ou un substitut.';
    } else if (brix >= 22 && brix <= 25) {
      status = 'Moyen (Surveillance)';
      isAlert = false;
    } else if (brix > 25 && brix <= 30) {
      status = 'Bon';
    }

    // Formule corrigée : 10% du poids converti en ml (x100)
    const quantiteMl = poids * 100; 
    const repas = Math.round(quantiteMl / 3.5); // Moyenne de 3 à 4 repas

    return { status, isAlert, alertMsg, quantiteMl, repas, brix };
  }, [poidsNaissance, brixValue]);

  useEffect(() => {
    const loadAnimals = async () => {
      const animaux = await db.animals.toArray();
      setAnimauxList(animaux);
    };
    loadAnimals();
  }, []);

  const handleWilayaAgneauChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setWilayaAgneau(val);
    if (val.length === 2) {
      const nouveauChrono = await genererChronoAutomatique(anneeAgneau, val);
      setChronoAgneau(nouveauChrono);
    } else {
      setChronoAgneau('00000');
    }
  };

  const handleCheck = (index: number) => {
    const newChecklist = [...checklist];
    newChecklist[index] = !newChecklist[index];
    setChecklist(newChecklist);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colostrumData) return;

    const idAgneau = `${anneeAgneau}-${wilayaAgneau}-${chronoAgneau}`;

    try {
      // 1. Créer la fiche de l'agneau dans la base
      await db.animals.add({
        id: idAgneau,
        origine: 'naissance',
        date_naissance: new Date().toISOString(),
        id_mere: idMere,
        id_pere: idPere,
        race: 'Né sur place', 
        sexe: sexe as 'male' | 'femelle', // Cast to fit the db schema
        poids_initial: parseFloat(poidsNaissance),
        date_arrivee: new Date().toISOString(),
        brix_mere: colostrumData.brix, // Associé à la mère pour le suivi génétique
        statut: 'stock',
        date_creation: new Date().toISOString()
      });

      // 2. Enregistrer la première pesée (P0) dans la base
      await db.pesees.add({
        animal_id: idAgneau,
        date_pesee: new Date().toISOString(),
        poids: parseFloat(poidsNaissance),
        type_pesee: 'P0'
      });

      // 3. Mettre à jour la fiche de la MÈRE avec le score Brix pour le suivi génétique
      if (idMere) {
        const mere = await db.animals.get(idMere);
        if (mere) {
          await db.animals.update(idMere, { 
            brix_mere: colostrumData.brix 
          });
        }
      }

      alert(`Agneau ${idAgneau} et sa pesée P0 sauvegardés dans la base !`);
      
      // Réinitialisation du formulaire
      setIdMere(''); setIdPere(''); setPoidsNaissance(''); setBrixValue('');
      setAnneeAgneau(new Date().getFullYear().toString().slice(-2));
      setWilayaAgneau('00'); setChronoAgneau('00000');
      setChecklist([false, false, false, false]);
      setSexe('');
    } catch (error) {
      console.error("Erreur de sauvegarde :", error);
      alert("Erreur lors de la sauvegarde.");
    }
  };

  const gestes = [
    "Dégagement des voies respiratoires (nez et bouche).",
    "Désinfection du cordon ombilical (Iode à 7%).",
    "Vérification de la tétine de la mère (retirer le bouchon de cire).",
    "Aide à la première tétée (dans les 2 premières heures)."
  ];

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-[#2C5E43] text-white p-4 sticky top-0 z-10 shadow-md">
        <h1 className="text-lg font-bold">Protocole Agnelage</h1>
        <p className="text-xs text-green-200">Déclaration de naissance</p>
      </header>

      <form onSubmit={handleSubmit} className="p-4 space-y-6">
        
        {/* SECTION PARENTÉ */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Parenté & Identification Agneau</h2>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Mère *</label>
              <select value={idMere} onChange={e => setIdMere(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]">
                <option value="">Sélectionner la mère</option>
                {meresList.map(a => (
                  <option key={a.id} value={a.id}>{a.id} ({a.race})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Père</label>
              <select value={idPere} onChange={e => setIdPere(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]">
                <option value="">Sélectionner le père</option>
                {peresList.map(a => (
                  <option key={a.id} value={a.id}>{a.id} ({a.race})</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Matricule de l'Agneau</label>
            <div className="flex items-center gap-2">
              <input type="text" maxLength={2} value={anneeAgneau} onChange={e => setAnneeAgneau(e.target.value)} className="w-16 text-center border border-gray-300 rounded-lg p-3 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
              <span className="text-gray-500 font-bold text-xl">-</span>
              <input type="text" maxLength={2} value={wilayaAgneau} onChange={handleWilayaAgneauChange} className="w-16 text-center border border-gray-300 rounded-lg p-3 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="00" />
              <span className="text-gray-500 font-bold text-xl">-</span>
              <input type="text" value={chronoAgneau} readOnly className="flex-1 text-center border border-gray-200 bg-gray-100 rounded-lg p-3 font-bold text-gray-600 cursor-not-allowed" />
            </div>
            <p className="text-[10px] text-gray-400 mt-1">Laisser 00 pour la Wilaya si l'agneau est né sur l'exploitation</p>
          </div>
        </div>

        {/* SECTION NÉONATALE */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Données Néonatales</h2>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Poids Naissance (kg) *</label>
              <input type="number" step="0.1" required value={poidsNaissance} onChange={e => setPoidsNaissance(e.target.value)}
                className="w-full border-2 border-[#2C5E43] rounded-lg p-3 font-bold text-lg text-center outline-none" placeholder="0.0" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Test Brix (Chiffre) *</label>
              <input type="number" step="0.1" required value={brixValue} onChange={e => setBrixValue(e.target.value)}
                className="w-full border-2 border-gray-300 rounded-lg p-3 font-bold text-lg text-center outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="0.0" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Sexe de l'agneau *</label>
            <div className="flex gap-4 mt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="sexeNaissance" value="male" checked={sexe === 'male'} onChange={() => setSexe('male')} className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300" required />
                <span className="text-sm font-medium text-gray-700">Mâle</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="sexeNaissance" value="femelle" checked={sexe === 'femelle'} onChange={() => setSexe('femelle')} className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300" required />
                <span className="text-sm font-medium text-gray-700">Femelle</span>
              </label>
            </div>
          </div>

          {/* ALERTE BRIX ROUGE CLIGNOTANTE */}
          {colostrumData?.isAlert && (
            <div className="bg-red-100 border-l-4 border-red-500 text-red-800 p-4 rounded-r-lg animate-pulse">
              <p className="font-extrabold text-sm">⚠️ ALERTE COLLOSTRUM</p>
              <p className="text-xs mt-1">{colostrumData.alertMsg}</p>
            </div>
          )}

          {/* BLOC VERT CALCUL COLOSTRUM */}
          {colostrumData && !colostrumData.isAlert && (
            <div className="bg-green-50 border border-green-200 text-green-800 p-4 rounded-lg">
              <p className="font-bold text-sm text-green-700 mb-1">Qualité : {colostrumData.status}</p>
            </div>
          )}

          {colostrumData && (
            <div className="bg-[#2C5E43] text-white p-4 rounded-xl shadow-lg mt-2">
              <p className="text-green-200 text-xs font-bold mb-2">QUANTITÉ MINIMALE À DISTRIBUTION</p>
              <p className="text-3xl font-black">{colostrumData.quantiteMl} <span className="text-base font-normal">ml</span></p>
              <p className="text-green-200 text-xs mt-1">À diviser en 3 ou 4 repas d'environ {colostrumData.repas} ml</p>
            </div>
          )}
        </div>

        {/* CHECK-LIST SANTÉ */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Gestes Sanitaires Immédiats</h2>
          
          {gestes.map((geste, index) => (
            <label key={index} className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${checklist[index] ? 'bg-green-50 border-green-300' : 'bg-gray-50 border-gray-200'}`}>
              <input type="checkbox" checked={checklist[index]} onChange={() => handleCheck(index)} className="mt-1 w-5 h-5 text-[#2C5E43] rounded focus:ring-[#2C5E43]" />
              <span className={`text-sm ${checklist[index] ? 'text-green-800 line-through' : 'text-gray-700'}`}>{geste}</span>
            </label>
          ))}
        </div>

        <button 
          type="submit" 
          disabled={!checklist.every(c => c) || !colostrumData}
          className="w-full bg-[#2C5E43] hover:bg-[#245035] disabled:bg-gray-400 active:bg-[#1a3b28] text-white font-bold py-4 rounded-xl shadow-lg active:scale-[0.98] transition-all"
        >
          Valider et Programmer Alerte T+35h
        </button>

      </form>
    </div>
  );
}
