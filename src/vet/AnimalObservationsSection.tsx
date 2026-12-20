import { uiText } from '../utils/uiText';
// src/vet/AnimalObservationsSection.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { Camera, Plus, Trash2, CheckCircle2, X, Eye, RotateCcw } from 'lucide-react';
import { db, type VetObservation } from '../db';
import { readAndCompressImage } from '../utils/imageHelper';

interface AnimalObservationsSectionProps {
  animalId: string;
}

export const AnimalObservationsSection: React.FC<AnimalObservationsSectionProps> = ({
  animalId
}) => {
  const [observations, setObservations] = useState<VetObservation[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [remarque, setRemarque] = useState('');
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);

  const loadObservations = useCallback(async () => {
    const list = await db.vet_observations
      .where('animal_id')
      .equals(animalId)
      .toArray();
    list.sort((a, b) => b.date_observation.localeCompare(a.date_observation));
    setObservations(list);
  }, [animalId]);

  useEffect(() => {
    loadObservations();
  }, [loadObservations]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoLoading(true);
    try {
      const compressed = await readAndCompressImage(file);
      setPhoto(compressed);
    } catch {
      alert(uiText('Impossible de charger la photo.'));
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remarque.trim()) return;
    await db.vet_observations.add({
      animal_id: animalId,
      date_observation: new Date().toISOString(),
      remarque: remarque.trim(),
      photo,
      transmis_vet: false
    });
    setRemarque('');
    setPhoto(undefined);
    setShowForm(false);
    await loadObservations();
  };

  const toggleTransmis = async (obs: VetObservation) => {
    if (!obs.id) return;
    const next = !obs.transmis_vet;
    await db.vet_observations.update(obs.id, {
      transmis_vet: next,
      date_transmission: next ? new Date().toISOString() : undefined
    });
    await loadObservations();
  };

  const handleDelete = async (id?: number) => {
    if (!id) return;
    if (!window.confirm(uiText('Supprimer cette remarque ?'))) return;
    await db.vet_observations.delete(id);
    await loadObservations();
  };

  return (
    <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
          <Eye className="w-4 h-4 text-[#2C5E43]" />
          {uiText("Remarques & Photos pour le Vétérinaire")}
        </h2>
        <button
          type="button"
          onClick={() => setShowForm(v => !v)}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-[#2C5E43] text-white hover:bg-[#245035] flex items-center gap-1 flex-shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          {uiText("Ajouter")}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleAdd}
          className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3"
        >
          <textarea
            required
            rows={2}
            value={remarque}
            onChange={e => setRemarque(e.target.value)}
            placeholder={uiText("Remarque à montrer au vétérinaire lors de sa visite (symptôme, plaie, boiterie...)")}
            className="w-full border border-slate-300 bg-white rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
          />

          {photo ? (
            <div className="relative rounded-xl overflow-hidden border border-slate-200">
              <img src={photo} alt={uiText("Aperçu")} className="w-full max-h-40 object-cover" />
              <button
                type="button"
                onClick={() => setPhoto(undefined)}
                className="absolute top-2 right-2 bg-black/70 text-white p-1 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <label className="w-full border border-dashed border-slate-300 bg-white rounded-xl p-3 flex items-center justify-center gap-2 cursor-pointer hover:bg-slate-50 text-xs font-bold text-slate-600">
              <Camera className="w-4 h-4 text-[#2C5E43]" />
              <span>
                {photoLoading ? uiText('Traitement...') : uiText('Joindre une photo (optionnel)')}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setRemarque('');
                setPhoto(undefined);
              }}
              className="py-2 rounded-xl bg-slate-200 text-slate-700 font-bold text-xs"
            >
              {uiText("Annuler")}
            </button>
            <button
              type="submit"
              disabled={photoLoading}
              className="py-2 rounded-xl bg-[#2C5E43] text-white font-bold text-xs hover:bg-[#245035]"
            >
              {uiText("Enregistrer")}
            </button>
          </div>
        </form>
      )}

      {observations.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-3">
          {uiText("Aucune remarque enregistrée pour le vétérinaire sur cette fiche.")}
        </p>
      ) : (
        <div className="space-y-2.5">
          {observations.map(obs => {
            const d = new Date(obs.date_observation);
            return (
              <div
                key={obs.id}
                className={`p-3 rounded-xl border space-y-2 ${
                  obs.transmis_vet
                    ? 'bg-emerald-50/50 border-emerald-200'
                    : 'bg-amber-50/50 border-amber-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                        obs.transmis_vet
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {obs.transmis_vet ? uiText('Vu par le vétérinaire') : uiText('À montrer au vétérinaire')}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {d.toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(obs.id)}
                    className="text-slate-400 hover:text-red-600 p-0.5"
                    aria-label={uiText("Supprimer")}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-xs text-slate-800 whitespace-pre-wrap">{obs.remarque}</p>

                {obs.photo && (
                  <button
                    type="button"
                    onClick={() => setZoomPhoto(obs.photo!)}
                    className="block w-full rounded-lg overflow-hidden border border-slate-200"
                  >
                    <img
                      src={obs.photo}
                      alt={uiText("Photo observation")}
                      className="w-full max-h-40 object-cover"
                    />
                  </button>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => toggleTransmis(obs)}
                    className="text-[11px] font-bold text-[#2C5E43] hover:underline inline-flex items-center gap-1"
                  >
                    {obs.transmis_vet ? (
                      <>
                        <RotateCcw className="w-3 h-3" /> {uiText("Remettre à montrer")}
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> {uiText("Marquer vu par le vétérinaire")}
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {zoomPhoto && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center p-4"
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
            alt={uiText("Zoom")}
            className="max-w-full max-h-[85vh] rounded-xl object-contain"
          />
        </div>
      )}
    </section>
  );
};
