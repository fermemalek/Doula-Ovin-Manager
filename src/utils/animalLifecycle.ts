// src/utils/animalLifecycle.ts
import { db } from '../db';

/**
 * Déclare un animal décédé de façon atomique :
 * 1. Passe son statut à 'decede' avec date et cause, et clôt toute gestation.
 * 2. Le retire de tout lot actif en recalculant l'effectif et le poids moyen.
 * 3. Solde tous ses rappels vétérinaires ouverts.
 */
const getTodayLocalYmd = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const declareAnimalDeceased = async (
  animalId: string,
  dateDeces: string,
  causeDeces?: string
): Promise<void> => {
  const todayStr = getTodayLocalYmd();
  if (!dateDeces || dateDeces > todayStr) {
    throw new Error('La date du décès ne peut pas être dans le futur.');
  }

  await db.transaction('rw', db.animals, db.lots, db.health_records, async () => {
    const animal = await db.animals.get(animalId);
    if (!animal) return;

    await db.animals.update(animalId, {
      statut: 'decede',
      date_deces: dateDeces,
      cause_deces: causeDeces?.trim() || undefined,
      est_gestante: false,
      mois_gestation: undefined,
      date_constat_gestation: undefined,
      date_agnelage_prevue: undefined
    });

    // Retirer l'animal de tous les lots où il figure
    const allLots = await db.lots.toArray();
    for (const lot of allLots) {
      if (!lot.id || !lot.animal_ids.includes(animalId)) continue;
      const remainingIds = lot.animal_ids.filter(id => id !== animalId);
      const remainingAnimals = remainingIds.length > 0
        ? await db.animals.where('id').anyOf(remainingIds).toArray()
        : [];
      const newEffectif = remainingIds.length;
      const newAvgWeight =
        remainingAnimals.length > 0
          ? remainingAnimals.reduce((s, a) => s + (a.poids_initial || 0), 0) / remainingAnimals.length
          : 0;
      await db.lots.update(lot.id, {
        animal_ids: remainingIds,
        effectif_N: newEffectif,
        poids_moyen_W: newAvgWeight
      });
    }

    // Clôturer tous les rappels vétérinaires ouverts de cet animal
    const records = await db.health_records.where('animal_id').equals(animalId).toArray();
    for (const rec of records) {
      if (rec.id && rec.date_rappel && !rec.rappel_clos) {
        await db.health_records.update(rec.id, {
          rappel_clos: true,
          rappel_clos_date: dateDeces
        });
      }
    }
  });
};
