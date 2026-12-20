// src/utils/growthRouting.ts
import { db, type Animal, type Lot } from '../db';
import type { RouteType } from './growthEngine';

export const isLotCompatibleWithRoute = (
  lotType: Lot['type'],
  targetRoute: RouteType
): boolean => {
  if (targetRoute === 'engraissement') return lotType === 'engraissement';
  if (targetRoute === 'reproduction') return lotType === 'reproduction';
  // Revente, stock, selection_race ne sont compatibles avec aucun lot d'engraissement/reproduction
  return false;
};

export const findAnimalCurrentLot = async (animalId: string): Promise<Lot | null> => {
  const allLots = await db.lots.toArray();
  return allLots.find(l => l.animal_ids.includes(animalId)) || null;
};

export interface ReclassificationResult {
  ok: boolean;
  reason?: 'not_found' | 'deceased' | 'stale';
  removedFromLot?: { lotId: number; lotNom: string; oldEffectif: number; newEffectif: number };
}

export const confirmGrowthReclassificationAtomic = async (params: {
  animalId: string;
  targetRoute: RouteType;
  expectedCurrentStatut: Animal['statut'];
  expectedLotId: number | null;
  expectedLotEffectif: number | null;
}): Promise<ReclassificationResult> => {
  const {
    animalId,
    targetRoute,
    expectedCurrentStatut,
    expectedLotId,
    expectedLotEffectif
  } = params;

  return db.transaction('rw', db.animals, db.lots, async () => {
    const freshAnimal = await db.animals.get(animalId);
    if (!freshAnimal) return { ok: false, reason: 'not_found' };
    if (freshAnimal.statut === 'decede') return { ok: false, reason: 'deceased' };

    // Vérifier que le statut n'a pas changé depuis l'affichage
    if (freshAnimal.etat_sante === 'quarantaine' || freshAnimal.statut !== expectedCurrentStatut) {
      return { ok: false, reason: 'stale' };
    }

    const allLots = await db.lots.toArray();
    const freshLot = allLots.find(l => l.animal_ids.includes(animalId)) || null;
    const freshLotId = freshLot?.id ?? null;
    const freshLotEffectif = freshLot?.effectif_N ?? null;

    // Vérifier que l'appartenance au lot et son effectif n'ont pas changé depuis l'affichage
    if (freshLotId !== expectedLotId || freshLotEffectif !== expectedLotEffectif) {
      return { ok: false, reason: 'stale' };
    }

    // 1. Mettre à jour le statut de l'animal
    await db.animals.update(animalId, { statut: targetRoute });

    // 2. Si le lot actuel est incompatible, retirer l'animal et recalculer effectif + poids moyen
    //    (sans jamais déplacer automatiquement l'animal vers un autre lot)
    if (freshLot && freshLot.id !== undefined && !isLotCompatibleWithRoute(freshLot.type, targetRoute)) {
      const remainingIds = freshLot.animal_ids.filter(id => id !== animalId);
      const remainingAnimals =
        remainingIds.length > 0
          ? await db.animals.where('id').anyOf(remainingIds).toArray()
          : [];
      const newEffectif = remainingIds.length;
      const newAvgWeight =
        remainingAnimals.length > 0
          ? remainingAnimals.reduce((sum, a) => sum + (a.poids_initial || 0), 0) / remainingAnimals.length
          : 0;

      await db.lots.update(freshLot.id, {
        animal_ids: remainingIds,
        effectif_N: newEffectif,
        poids_moyen_W: newAvgWeight
      });

      return {
        ok: true,
        removedFromLot: {
          lotId: freshLot.id,
          lotNom: freshLot.nom,
          oldEffectif: freshLot.effectif_N,
          newEffectif
        }
      };
    }

    return { ok: true };
  });
};
