// src/purchase/NewPurchaseForm.tsx
import React, { useState, useMemo } from 'react';
import { db } from '../db';
import { calculateAnimalNeeds } from './inraEngine';
import { genererChronoAutomatique } from '../utils/chrono';

export const NewPurchaseForm = () => {
  const [poids, setPoids] = useState<string>('');
  const [sexe, setSexe] = useState<'male' | 'femelle' | ''>('');
  const [dateArrivee, setDateArrivee] = useState(new Date().toISOString().split('T')[0]);
  const [anneeMatricule, setAnneeMatricule] = useState(new Date().getFullYear().toString().slice(-2));
  const [wilayaMatricule, setWilayaMatricule] = useState('');
  const [chronoAuto, setChronoAuto] = useState('00000');
  const [race, setRace] = useState('');
  const [prix, setPrix] = useState('');
  const [provenance, setProvenance] = useState('');
  const [hauteur, setHauteur] = useState('');
  const [longueur, setLongueur] = useState('');
  const [signes, setSignes] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [dateNaissance, setDateNaissance] = useState('');

  const besoins = useMemo(() => {
    const poidsNum = parseFloat(poids);
    if (isNaN(poidsNum)) return null;
    return calculateAnimalNeeds(poidsNum);
  }, [poids]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhoto(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDateArrivee(val);
    if (val) {
      setAnneeMatricule(val.substring(2, 4)); // Remplit automatiquement l'année
    }
  };

  const handleWilayaChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setWilayaMatricule(val);
    if (val.length === 2) {
      const nouveauChrono = await genererChronoAutomatique(anneeMatricule, val);
      setChronoAuto(nouveauChrono);
    } else {
      setChronoAuto('00000');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const idBoucleFinal = `${anneeMatricule}-${wilayaMatricule}-${chronoAuto}`;
    
    try {
      await db.animals.add({
        id: idBoucleFinal,
        origine: 'achat',
        sexe: sexe as 'male' | 'femelle', // Cast to fit the db schema
        race,
        poids_initial: parseFloat(poids),
        date_arrivee: dateArrivee,
        prix_achat: parseFloat(prix) || 0,
        provenance,
        date_naissance: dateNaissance || undefined,
        gabarit: { hauteur: parseFloat(hauteur) || 0, longueur: parseFloat(longueur) || 0 },
        signes,
        photo: photo || undefined,
        statut: 'stock',
        date_creation: new Date().toISOString()
      });

      alert(`Mouton ${idBoucleFinal} sauvegardé avec succès dans la base !`);
      
      // Réinitialisation du formulaire
      setAnneeMatricule(new Date().getFullYear().toString().slice(-2));
      setWilayaMatricule(''); setChronoAuto('00000'); setRace(''); setPoids('');
      setPrix(''); setProvenance(''); setHauteur(''); setLongueur(''); setSignes(''); setPhoto(null);
      setSexe(''); setDateNaissance('');
    } catch (error) {
      console.error("Erreur de sauvegarde :", error);
      alert("Erreur lors de la sauvegarde.");
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8">
      <header className="bg-[#2C5E43] text-white p-4 sticky top-0 z-10 shadow-md">
        <h1 className="text-lg font-bold">Nouvel Achat</h1>
        <p className="text-xs text-green-200">Enregistrement individuel</p>
      </header>

      <form onSubmit={handleSubmit} className="p-4 space-y-6">
        
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Identification</h2>
          
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Matricule Unique (AA-WW-CCCCC) *</label>
              <div className="flex items-center gap-2">
                <input type="text" maxLength={2} required value={anneeMatricule} onChange={e => setAnneeMatricule(e.target.value)} className="w-16 text-center border border-gray-300 rounded-lg p-3 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="24" />
                <span className="text-gray-500 font-bold text-xl">-</span>
                <input type="text" maxLength={2} required value={wilayaMatricule} onChange={handleWilayaChange} className="w-16 text-center border border-gray-300 rounded-lg p-3 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="17" />
                <span className="text-gray-500 font-bold text-xl">-</span>
                <input type="text" value={chronoAuto} readOnly className="flex-1 text-center border border-gray-200 bg-gray-100 rounded-lg p-3 font-bold text-gray-600 cursor-not-allowed" />
              </div>
              <p className="text-[10px] text-gray-400 mt-1">Année - Wilaya - Chrono</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Race</label>
                <input type="text" list="races-list" value={race} onChange={e => setRace(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="Sélectionner ou saisir une nouvelle race" />
                <datalist id="races-list">
                  <option value="Ouled Djellal" />
                  <option value="Hamra" />
                  <option value="Rhemra" />
                  <option value="Barberine" />
                  <option value="D'man" />
                </datalist>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date d'arrivée</label>
                <input type="date" value={dateArrivee} onChange={handleDateChange}
                  className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Provenance</label>
                <input type="text" value={provenance} onChange={e => setProvenance(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="Ex: Marché de Djelfa" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date de naissance (ou estimation)</label>
                <input type="date" value={dateNaissance} onChange={e => setDateNaissance(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]" />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Sexe *</label>
              <div className="flex gap-4 mt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="sexeAchat" value="male" checked={sexe === 'male'} onChange={() => setSexe('male')} className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300" required />
                  <span className="text-sm font-medium text-gray-700">Mâle</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="sexeAchat" value="femelle" checked={sexe === 'femelle'} onChange={() => setSexe('femelle')} className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300" required />
                  <span className="text-sm font-medium text-gray-700">Femelle</span>
                </label>
              </div>
            </div>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Morphologie</h2>
          
          <div className="flex items-center gap-4">
            <label className="w-20 h-20 bg-gray-100 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-gray-50 transition-colors overflow-hidden">
              {photo ? (
                <img src={photo} alt="Mouton" className="w-full h-full object-cover" />
              ) : (
                <>
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  <span className="text-[10px] text-gray-400 mt-1">Photo</span>
                </>
              )}
              <input type="file" accept="image/*" capture="environment" onChange={handlePhotoChange} className="hidden" />
            </label>
            
            <div className="flex-1 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Poids Initial (kg) *</label>
                <input type="number" step="0.1" required value={poids} onChange={e => setPoids(e.target.value)}
                  className="w-full border-2 border-[#2C5E43] rounded-lg p-3 font-bold text-lg text-center outline-none" placeholder="0.0" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Prix Achat (DZD)</label>
                <input type="number" value={prix} onChange={e => setPrix(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="0" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Hauteur Tour Poitrine (cm)</label>
              <input type="number" value={hauteur} onChange={e => setHauteur(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Longueur Corps (cm)</label>
              <input type="number" value={longueur} onChange={e => setLongueur(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Signes distinctifs</label>
            <input type="text" value={signes} onChange={e => setSignes(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder="Tâche noire, corne cassée..." />
          </div>
        </div>

        {besoins && (
          <div className="bg-[#2C5E43] text-white p-4 rounded-xl shadow-lg">
            <h2 className="text-sm font-bold text-green-200 uppercase tracking-wider mb-3 flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
              Besoins Estimés (Entretien)
            </h2>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div className="flex justify-between bg-white/10 rounded px-2 py-1">
                <span className="text-green-200">Poids Métab. (W0.75)</span>
                <span className="font-bold">{besoins.poidsMetabolique}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2 py-1">
                <span className="text-green-200">UFL / jour</span>
                <span className="font-bold">{besoins.uflJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2 py-1">
                <span className="text-green-200">PDI (g/jour)</span>
                <span className="font-bold">{besoins.pdiJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2 py-1">
                <span className="text-green-200">Ca (g/jour)</span>
                <span className="font-bold">{besoins.calciumJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2 py-1">
                <span className="text-green-200">P (g/jour)</span>
                <span className="font-bold">{besoins.phosphoreJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2 py-1">
                <span className="text-green-200">Ingest. (kg MS)</span>
                <span className="font-bold">{besoins.capaciteIngestionKgMS}</span>
              </div>
            </div>
          </div>
        )}

        <button 
          type="submit" 
          className="w-full bg-[#2C5E43] hover:bg-[#245035] active:bg-[#1a3b28] text-white font-bold py-4 rounded-xl shadow-lg active:scale-[0.98] transition-all"
        >
          Enregistrer l'achat
        </button>

      </form>
    </div>
  );
}
