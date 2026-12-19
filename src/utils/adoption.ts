// src/utils/adoption.ts
import { db, type AdoptionRecord, type Animal } from '../db';
import { getTodayLocalYmd } from './gestation';

export interface RecordAdoptionInput {
  agneauId: string;
  modeAllaitement: 'naturel_mere' | 'naturel_adoptive' | 'artificiel' | 'mixte';
  mereAdoptiveId?: string;
  dateAdoption: string; // YYYY-MM-DD
  motif?: string;
  dateFinAdoption?: string;
  observations?: string;
}

/**
 * Enregistre une adoption ou un changement de mode d'allaitement dans une transaction atomique.
 * Règle impérative : NE modifie JAMAIS `id_mere`, `id_pere`, `matricule_genealogique` ni `animals.id`.
 */
export const recordAdoptionOrNursingAtomic = async (
  input: RecordAdoptionInput
): Promise<{ adoptionId: number; animal: Animal }> => {
  const today = getTodayLocalYmd();
  const cleanDate = input.dateAdoption?.trim().slice(0, 10);
  if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error("Veuillez saisir une date d'adoption valide.");
  }
  if (cleanDate > today) {
    throw new Error("La date d'adoption ne peut pas être dans le futur.");
  }
  if (input.modeAllaitement === 'naturel_adoptive' && !input.mereAdoptiveId?.trim()) {
    throw new Error('Veuillez sélectionner la mère adoptive.');
  }

  return db.transaction('rw', db.animals, db.adoptions, async () => {
    const lamb = await db.animals.get(input.agneauId);
    if (!lamb) throw new Error('Agneau introuvable.');
    if (lamb.statut === 'decede') {
      throw new Error("Impossible d'enregistrer une adoption pour un animal décédé.");
    }

    let adoptiveId: string | undefined;
    if (input.mereAdoptiveId?.trim()) {
      adoptiveId = input.mereAdoptiveId.trim();
      if (adoptiveId === lamb.id) {
        throw new Error('Un agneau ne peut pas être sa propre mère adoptive.');
      }
      const fosterEwe = await db.animals.get(adoptiveId);
      if (!fosterEwe) throw new Error('Mère adoptive introuvable.');
      if (fosterEwe.sexe !== 'femelle') {
        throw new Error('La mère adoptive doit être une femelle.');
      }
    }

    const rec: AdoptionRecord = {
      agneau_id: lamb.id,
      mere_biologique_id: lamb.id_mere,
      pere_biologique_id: lamb.id_pere,
      mere_adoptive_id: adoptiveId,
      mode_allaitement: input.modeAllaitement,
      date_adoption: cleanDate,
      motif: input.motif?.trim() || undefined,
      date_fin_adoption: input.dateFinAdoption?.trim() || undefined,
      observations: input.observations?.trim() || undefined,
      date_creation: new Date().toISOString()
    };

    const adoptionId = (await db.adoptions.add(rec)) as number;

    const patch: Partial<Animal> = {
      mode_allaitement: input.modeAllaitement,
      id_mere_adoptive: adoptiveId
    };
    await db.animals.update(lamb.id, patch);

    return { adoptionId, animal: { ...lamb, ...patch } };
  });
};
