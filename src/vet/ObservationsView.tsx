import { uiText } from '../utils/uiText';
// src/vet/ObservationsView.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Camera,
  Plus,
  CheckCircle2,
  Trash2,
  Share2,
  Search,
  X,
  Eye,
  RotateCcw
} from 'lucide-react';
import { db, type Animal, type VetObservation } from '../db';
import { useLanguage } from '../context/LanguageContext';
import { readAndCompressImage } from '../utils/imageHelper';
import { getAnimalDisplayTag } from '../utils/earTag';

interface ObservationsViewProps {
  onBack: () => void;
}

type FilterTab = 'pending' | 'sent' | 'all';

export const ObservationsView: React.FC<ObservationsViewProps> = ({ onBack }) => {
  const { language, isRtl } = useLanguage();
  const isAr = language === 'ar';

  const [observations, setObservations] = useState<VetObservation[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');

  // New observation modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedAnimalId, setSelectedAnimalId] = useState('');
  const [remarque, setRemarque] = useState('');
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [photoLoading, setPhotoLoading] = useState(false);

  // Photo lightbox
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [obs, anims] = await Promise.all([
        db.vet_observations.toArray(),
        db.animals.toArray()
      ]);
      obs.sort((a, b) => b.date_observation.localeCompare(a.date_observation));
      anims.sort((a, b) => a.id.localeCompare(b.id));
      setObservations(obs);
      setAnimals(anims);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const animalMap = new Map(animals.map(a => [a.id, a]));

  const pendingCount = observations.filter(o => !o.transmis_vet).length;
  const sentCount = observations.filter(o => o.transmis_vet).length;

  const filtered = observations.filter(o => {
    if (filter === 'pending' && o.transmis_vet) return false;
    if (filter === 'sent' && !o.transmis_vet) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const animal = animalMap.get(o.animal_id);
      const displayTag = animal ? getAnimalDisplayTag(animal).toLowerCase() : '';
      return (
        displayTag.includes(q) ||
        o.animal_id.toLowerCase().includes(q) ||
        o.remarque.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoLoading(true);
    try {
      const compressed = await readAndCompressImage(file);
      setPhoto(compressed);
    } catch {
      alert(uiText('Impossible de charger cette photo.'));
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleCreateObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnimalId || !remarque.trim()) return;

    await db.vet_observations.add({
      animal_id: selectedAnimalId,
      date_observation: new Date().toISOString(),
      remarque: remarque.trim(),
      photo,
      transmis_vet: false
    });

    setSelectedAnimalId('');
    setRemarque('');
    setPhoto(undefined);
    setShowAddModal(false);
    await loadData();
  };

  const toggleTransmis = async (obs: VetObservation) => {
    if (!obs.id) return;
    const next = !obs.transmis_vet;
    await db.vet_observations.update(obs.id, {
      transmis_vet: next,
      date_transmission: next ? new Date().toISOString() : undefined
    });
    await loadData();
  };

  const handleDelete = async (id?: number) => {
    if (!id) return;
    if (!window.confirm(uiText('Supprimer cette observation ?'))) return;
    await db.vet_observations.delete(id);
    await loadData();
  };

  const handleShareSummary = async () => {
    const listToShare = observations.filter(o => !o.transmis_vet);
    if (listToShare.length === 0) {
      alert(uiText('Aucune observation en attente à transmettre au vétérinaire.'));
      return;
    }

    const lines = [
      '📋 Doula Ovin-Manager — Observations pour le vétérinaire',
      `Date : ${new Date().toLocaleDateString('fr-FR')}`,
      `Nombre de remarques : ${listToShare.length}`,
      ''
    ];
    for (const o of listToShare) {
      const d = new Date(o.date_observation).toLocaleDateString('fr-FR');
      const a = animalMap.get(o.animal_id);
      const sexeLabel = a?.sexe === 'femelle' ? 'Brebis' : a?.sexe === 'male' ? 'Bélier/Mâle' : 'Ovin';
      lines.push(`• ${o.animal_id} (${sexeLabel}) [${d}] : ${o.remarque}${o.photo ? ' (📷 Photo jointe dans l’appli)' : ''}`);
    }
    const text = lines.join('\n');

    try {
      if (navigator.share) {
        await navigator.share({ title: 'Observations Vétérinaire', text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareFeedback('Résumé copié ! Vous pouvez le coller dans WhatsApp ou SMS.');
        setTimeout(() => setShareFeedback(null), 3500);
      } else {
        window.prompt('Copiez ce résumé pour le vétérinaire :', text);
      }
    } catch {
      // L'utilisateur a annulé le partage
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-24">
      <header className="bg-[#2C5E43] text-white p-4 pt-5 sticky top-0 z-20 shadow-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBack}
              className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition-colors active:scale-95 flex-shrink-0"
              aria-label={uiText("Retour")}
            >
              <ArrowLeft
                className="w-5 h-5"
                style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }}
              />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold flex items-center gap-2 truncate">
                <Eye className="w-5 h-5 flex-shrink-0" />
                {isAr ? 'ملاحظات للبيطري' : 'Observations'}
              </h1>
              <p className="text-xs text-green-100 truncate">
                {isAr
                  ? 'ملاحظات وصور جاهزة للعرض على البيطري'
                  : 'Remarques et photos à transmettre au vétérinaire'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleShareSummary}
            className="bg-white/20 hover:bg-white/30 text-white text-xs font-bold px-2.5 py-2 rounded-xl flex items-center gap-1 flex-shrink-0"
            title={uiText("Partager au vétérinaire")}
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">{uiText("Partager")}</span>
          </button>
        </div>

        {/* Onglets de filtre */}
        <div className="grid grid-cols-3 gap-1.5 mt-3 bg-black/15 p-1 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setFilter('pending')}
            className={`py-2 rounded-lg transition-colors ${
              filter === 'pending' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-green-100'
            }`}
          >
            {uiText("À montrer (")}{pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('sent')}
            className={`py-2 rounded-lg transition-colors ${
              filter === 'sent' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-green-100'
            }`}
          >
            {uiText("Vues (")}{sentCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`py-2 rounded-lg transition-colors ${
              filter === 'all' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-green-100'
            }`}
          >
            {uiText("Toutes (")}{observations.length})
          </button>
        </div>
      </header>

      <div className="p-4 space-y-4 max-w-2xl mx-auto">
        {shareFeedback && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold p-3 rounded-xl">
            {shareFeedback}
          </div>
        )}

        {/* Bouton + Nouvelle observation + Recherche */}
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="w-full bg-[#2C5E43] hover:bg-[#245035] text-white font-bold py-3.5 px-4 rounded-2xl shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 text-sm"
        >
          <Plus className="w-5 h-5" />
          {isAr ? 'إضافة ملاحظة / صورة للبيطري' : 'Ajouter une remarque / photo pour le vétérinaire'}
        </button>

        <div className="relative">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
              isRtl ? 'right-3.5' : 'left-3.5'
            }`}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={uiText("Rechercher par matricule ou texte...")}
            className={`w-full bg-white border border-slate-200 rounded-xl py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43] ${
              isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'
            }`}
          />
        </div>

        {/* Liste des observations */}
        {loading ? (
          <p className="text-center text-sm text-slate-400 py-12">{uiText("Chargement...")}</p>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-8 text-center text-slate-400 space-y-2">
            <Camera className="w-12 h-12 mx-auto opacity-30" />
            <p className="font-bold text-slate-600">
              {filter === 'pending'
                ? uiText('Aucune observation en attente pour le vétérinaire')
                : uiText('Aucune observation enregistrée')}
            </p>
            <p className="text-xs">
              {uiText("Ajoutez des remarques (avec ou sans photo) depuis ici ou depuis la fiche de chaque brebis/mouton.")}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(obs => {
              const animal = animalMap.get(obs.animal_id);
              const d = new Date(obs.date_observation);
              return (
                <div
                  key={obs.id}
                  className={`bg-white rounded-2xl border p-4 shadow-sm space-y-3 ${
                    obs.transmis_vet ? 'border-emerald-200 bg-emerald-50/30' : 'border-amber-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-slate-900">
                          {animal ? getAnimalDisplayTag(animal) : obs.animal_id}
                        </span>
                        {animal && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {animal.sexe === 'femelle' ? uiText('Brebis') : uiText('Mâle')} • {animal.race || 'Race N/C'}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            obs.transmis_vet
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {obs.transmis_vet ? 'Vu par le vétérinaire' : 'À montrer au vétérinaire'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {d.toLocaleDateString('fr-FR')} à{' '}
                        {d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(obs.id)}
                      className="text-slate-400 hover:text-red-600 p-1 rounded-lg"
                      aria-label={uiText("Supprimer")}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-sm text-slate-800 whitespace-pre-wrap">{obs.remarque}</p>

                  {obs.photo && (
                    <button
                      type="button"
                      onClick={() => setZoomPhoto(obs.photo!)}
                      className="block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                    >
                      <img
                        src={obs.photo}
                        alt={`Observation ${obs.animal_id}`}
                        className="w-full max-h-56 object-cover hover:opacity-95 transition-opacity"
                      />
                    </button>
                  )}

                  <div className="pt-1 border-t border-slate-100 flex justify-end">
                    <button
                      type="button"
                      onClick={() => toggleTransmis(obs)}
                      className={`text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-colors ${
                        obs.transmis_vet
                          ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          : 'bg-[#2C5E43] text-white hover:bg-[#245035]'
                      }`}
                    >
                      {obs.transmis_vet ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          {uiText("Remettre à montrer")}
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {uiText("Marquer vu par le vétérinaire")}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Nouvelle Observation */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setShowAddModal(false)}
          />
          <form
            onSubmit={handleCreateObservation}
            className="relative bg-white rounded-t-3xl p-5 shadow-2xl max-h-[90vh] flex flex-col space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
                <Camera className="w-5 h-5 text-[#2C5E43]" />
                {uiText("Nouvelle observation vétérinaire")}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-3 pr-1 flex-1">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Brebis / Mouton concerné *")}
                </label>
                <select
                  required
                  value={selectedAnimalId}
                  onChange={e => setSelectedAnimalId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
                >
                  <option value="">{uiText("Sélectionner un animal")}</option>
                  {animals.map(a => (
                    <option key={a.id} value={a.id}>
                      {getAnimalDisplayTag(a)} ({a.sexe === 'femelle' ? uiText('Brebis') : uiText('Mâle')} • {a.race || 'Race N/C'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Remarque à transmettre au vétérinaire *")}
                </label>
                <textarea
                  required
                  rows={3}
                  value={remarque}
                  onChange={e => setRemarque(e.target.value)}
                  placeholder={uiText("Ex: Boiterie patte avant droite, plaie à l'oreille, toux depuis 2 jours, perte d'appétit...")}
                  className="w-full border border-slate-300 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Photo (optionnelle)")}
                </label>
                {photo ? (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200">
                    <img src={photo} alt={uiText("Aperçu")} className="w-full max-h-48 object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhoto(undefined)}
                      className="absolute top-2 right-2 bg-black/70 text-white p-1.5 rounded-full"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="w-full border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-slate-50 text-slate-500">
                    <Camera className="w-6 h-6 text-[#2C5E43]" />
                    <span className="text-xs font-bold">
                      {photoLoading ? 'Traitement de la photo...' : 'Prendre ou choisir une photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm"
              >
                {uiText("Annuler")}
              </button>
              <button
                type="submit"
                disabled={photoLoading}
                className="py-3 rounded-xl bg-[#2C5E43] text-white font-bold text-sm hover:bg-[#245035]"
              >
                {uiText("Enregistrer")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lightbox Photo */}
      {zoomPhoto && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomPhoto(null)}
        >
          <button
            type="button"
            onClick={() => setZoomPhoto(null)}
            className="absolute top-4 right-4 bg-white/20 text-white p-2 rounded-full"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={zoomPhoto}
            alt={uiText("Zoom observation")}
            className="max-w-full max-h-[85vh] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
