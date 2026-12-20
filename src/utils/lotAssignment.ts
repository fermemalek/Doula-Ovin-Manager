// src/utils/lotAssignment.ts
import { db, type Animal, type Lot } from '../db';
import { getAnimalDisplayTag, normalizeEarTag } from './earTag';

import { validAnimalDate, getTodayLocalYmd } from './gestation';

export const recomputeLotMetrics = async (
  animalIds: string[]
): Promise<{ effectif_N: number; poids_moyen_W: number }> => {
  if (animalIds.length === 0) {
    return { effectif_N: 0, poids_moyen_W: 0 };
  }
  const members = await db.animals.where('id').anyOf(animalIds).toArray();
  const living = members.filter(a => a.statut !== 'decede');
  const effectif_N = living.length;
  const totalWeight = living.reduce((sum, a) => sum + (a.poids_initial || 0), 0);
  const poids_moyen_W = effectif_N > 0 ? totalWeight / effectif_N : 0;
  return { effectif_N, poids_moyen_W };
};

export interface UpdateAnimalAndLotResult {
  animal: Animal;
  assignedLotName?: string;
}

/**
 * Met à jour une fiche animal (boucle immuable + unicité + garde décès) ET synchronise
 * atomiquement son appartenance à un lot lorsque son statut est `reproduction` ou `engraissement`.
 *
 * - `targetLotId`: ID d'un lot existant du même type, ou `'auto'` (défaut) pour rejoindre
 *   le premier lot existant de ce type ou créer automatiquement « Lot Reproduction » / « Lot Engraissement ».
 */
export const updateAnimalAndAssignLotAtomic = async (
  animalId: string,
  newEarTagRaw: string,
  otherUpdates: Omit<Partial<Animal>, 'id' | 'numero_boucle'>,
  targetLotId: number | 'auto' = 'auto'
): Promise<UpdateAnimalAndLotResult> => {
  const normalizedTag = normalizeEarTag(newEarTagRaw);
  if (!normalizedTag) {
    throw new Error('Le numéro de boucle est obligatoire.');
  }

  return db.transaction('rw', db.animals, db.lots, db.historique_identification, db.gestations, async () => {
    const current = await db.animals.get(animalId);
    if (!current) {
      throw new Error('Animal introuvable.');
    }
    if (current.statut === 'decede') {
      throw new Error('Modification refusée : cet animal a été déclaré décédé.');
    }

    if (current.statut === 'restitue') throw new Error('Animal déjà restitué.');
    if (otherUpdates.etat_sante !== undefined && otherUpdates.etat_sante !== current.etat_sante)
      throw Error('Utiliser la fiche sanitaire pour changer l’état de santé.');
    const next = { ...current, ...otherUpdates };
    const isolated = current.etat_sante === 'quarantaine';
    if (isolated && (next.statut !== current.statut ||
      (targetLotId !== 'auto' && !(await db.lots.get(targetLotId))?.animal_ids.includes(animalId))))
      throw Error('Affectation bloquée pendant la quarantaine.');
    if (next.date_sevrage && !validAnimalDate(next.date_sevrage, next.date_naissance, next.date_deces))
      throw new Error('Date de sevrage invalide. Vérifier la naissance et la date du jour.');
    if (otherUpdates.est_gestante !== undefined) {
      const active = (await db.gestations.where('animal_id').equals(animalId).toArray())
        .filter(g => g.statut === 'en_cours');
      if (active.length > 1) throw new Error('Plusieurs gestations en cours. Vérifier les dossiers.');
      if (next.est_gestante && next.gestation_mode) {
        const record = {
          animal_id: animalId, mode: next.gestation_mode, date_saillie: next.date_saillie,
          id_belier: next.id_belier_saillie, date_constat: next.date_constat_gestation || active[0]?.date_constat || getTodayLocalYmd(),
          mois_estimes: next.mois_gestation, jours_estimes_sup: next.jours_gestation_sup,
          date_agnelage_prevue: next.date_agnelage_prevue, observations: next.observations_gestation
        };
        if (active[0]?.id) await db.gestations.update(active[0].id, record);
        else await db.gestations.add({ ...record, statut: 'en_cours', date_creation: new Date().toISOString() });
      } else if (active.length && !next.est_gestante && current.est_gestante) {
        throw new Error('Enregistrer d’abord l’issue de la gestation en cours.');
      }
    }
    const allAnimals = await db.animals.toArray();
    const duplicate = allAnimals.find(
      a => a.id !== animalId && normalizeEarTag(getAnimalDisplayTag(a)) === normalizedTag
    );
    if (duplicate) {
      throw new Error(
        `Le numéro de boucle « ${normalizedTag} » est déjà utilisé par un autre animal du troupeau.`
      );
    }

    const prevTag = getAnimalDisplayTag(current);
    const nowIso = new Date().toISOString();

    const patch: Partial<Animal> = {
      ...otherUpdates,
      numero_boucle:
        normalizedTag !== normalizeEarTag(current.id) || current.numero_boucle !== undefined
          ? normalizedTag
          : undefined
    };

    await db.animals.update(animalId, patch);

    // Historiser tout changement de numéro de boucle ou de filiation
    if (normalizeEarTag(prevTag) !== normalizedTag) {
      await db.historique_identification.add({
        animal_id: animalId,
        champ: 'numero_boucle',
        ancienne_valeur: prevTag,
        nouvelle_valeur: normalizedTag,
        date_modification: nowIso
      });
    }
    if (otherUpdates.id_pere !== undefined && otherUpdates.id_pere !== current.id_pere) {
      await db.historique_identification.add({
        animal_id: animalId,
        champ: 'id_pere',
        ancienne_valeur: current.id_pere || 'Inconnu',
        nouvelle_valeur: otherUpdates.id_pere || 'Inconnu',
        date_modification: nowIso
      });
    }
    if (otherUpdates.id_mere !== undefined && otherUpdates.id_mere !== current.id_mere) {
      await db.historique_identification.add({
        animal_id: animalId,
        champ: 'id_mere',
        ancienne_valeur: current.id_mere || 'Inconnue',
        nouvelle_valeur: otherUpdates.id_mere || 'Inconnue',
        date_modification: nowIso
      });
    }
    const updatedAnimal: Animal = { ...current, ...patch };
    if (isolated) {
      for (const lot of await db.lots.toArray()) {
        if (lot.id && lot.animal_ids.includes(animalId))
          await db.lots.update(lot.id, await recomputeLotMetrics(lot.animal_ids));
      }
      return {animal:updatedAnimal};
    }
    const newStatut = updatedAnimal.statut;

    const allLots = await db.lots.toArray();

    // Si le nouveau statut est 'reproduction' ou 'engraissement', affecter l'animal à un lot
    if (newStatut === 'reproduction' || newStatut === 'engraissement') {
      let destinationLot: Lot | undefined;
      if (typeof targetLotId === 'number') {
        destinationLot = allLots.find(l => l.id === targetLotId && l.type === newStatut);
      }
      if (!destinationLot) {
        destinationLot = allLots.find(l => l.type === newStatut);
      }

      // Retirer l'animal de tout autre lot auquel il appartenait
      for (const lot of allLots) {
        if (!lot.id) continue;
        if (destinationLot && lot.id === destinationLot.id) continue;
        if (lot.animal_ids.includes(animalId)) {
          const remainingIds = lot.animal_ids.filter(id => id !== animalId);
          const metrics = await recomputeLotMetrics(remainingIds);
          await db.lots.update(lot.id, {
            animal_ids: remainingIds,
            effectif_N: metrics.effectif_N,
            poids_moyen_W: metrics.poids_moyen_W
          });
        }
      }

      if (destinationLot && destinationLot.id !== undefined) {
        const nextIds = destinationLot.animal_ids.includes(animalId)
          ? destinationLot.animal_ids
          : [...destinationLot.animal_ids, animalId];
        const metrics = await recomputeLotMetrics(nextIds);
        await db.lots.update(destinationLot.id, {
          animal_ids: nextIds,
          effectif_N: metrics.effectif_N,
          poids_moyen_W: metrics.poids_moyen_W
        });
        return { animal: updatedAnimal, assignedLotName: destinationLot.nom };
      } else {
        const defaultName =
          newStatut === 'reproduction' ? 'Lot Reproduction' : 'Lot Engraissement';
        await db.lots.add({
          nom: defaultName,
          type: newStatut,
          poids_moyen_W: updatedAnimal.poids_initial || 0,
          effectif_N: 1,
          animal_ids: [animalId],
          date_creation: new Date().toISOString()
        });
        return { animal: updatedAnimal, assignedLotName: defaultName };
      }
    }

    // Sinon (stock, revente, etc.), retirer l'animal de tout lot existant
    for (const lot of allLots) {
      if (!lot.id || !lot.animal_ids.includes(animalId)) continue;
      const remainingIds = lot.animal_ids.filter(id => id !== animalId);
      const metrics = await recomputeLotMetrics(remainingIds);
      await db.lots.update(lot.id, {
        animal_ids: remainingIds,
        effectif_N: metrics.effectif_N,
        poids_moyen_W: metrics.poids_moyen_W
      });
    }

    return { animal: updatedAnimal };
  });
};

/**
 * Trouve les animaux vivants ayant un statut `reproduction` ou `engraissement`
 * qui ne figurent dans aucun lot de `db.lots` (animaux affectés manuellement avant ce correctif).
 */
export const findOrphanLotAnimals = async (): Promise<{
  reproduction: Animal[];
  engraissement: Animal[];
}> => {
  const [animals, lots] = await Promise.all([db.animals.toArray(), db.lots.toArray()]);
  const assignedIds = new Set<string>();
  for (const lot of lots) {
    for (const id of lot.animal_ids) {
      assignedIds.add(id);
    }
  }
  const reproduction = animals.filter(
    a => a.statut === 'reproduction' && a.etat_sante !== 'quarantaine' && !assignedIds.has(a.id)
  );
  const engraissement = animals.filter(
    a => a.statut === 'engraissement' && a.etat_sante !== 'quarantaine' && !assignedIds.has(a.id)
  );
  return { reproduction, engraissement };
};

/**
 * Regroupe atomiquement tous les animaux orphelins d'un type donné (`reproduction` ou `engraissement`)
 * dans un lot existant de ce type ou dans un nouveau lot créé automatiquement.
 */
export const groupOrphanAnimalsIntoLotAtomic = async (
  type: 'reproduction' | 'engraissement',
  customLotName?: string
): Promise<{ lotId: number; lotNom: string; addedCount: number }> => {
  return db.transaction('rw', db.animals, db.lots, async () => {
    const [animals, lots] = await Promise.all([db.animals.toArray(), db.lots.toArray()]);
    const assignedIds = new Set<string>();
    for (const lot of lots) {
      for (const id of lot.animal_ids) {
        assignedIds.add(id);
      }
    }
    const orphans = animals.filter(a => a.statut === type && a.etat_sante !== 'quarantaine' && !assignedIds.has(a.id));
    if (orphans.length === 0) {
      throw new Error('Aucun animal hors lot à regrouper.');
    }

    const orphanIds = orphans.map(a => a.id);
    const existingLot = lots.find(l => l.type === type);

    if (existingLot && existingLot.id !== undefined) {
      const nextIds = Array.from(new Set([...existingLot.animal_ids, ...orphanIds]));
      const metrics = await recomputeLotMetrics(nextIds);
      await db.lots.update(existingLot.id, {
        animal_ids: nextIds,
        effectif_N: metrics.effectif_N,
        poids_moyen_W: metrics.poids_moyen_W
      });
      return {
        lotId: existingLot.id,
        lotNom: existingLot.nom,
        addedCount: orphanIds.length
      };
    }

    const nom =
      customLotName?.trim() ||
      (type === 'reproduction' ? 'Lot Reproduction' : 'Lot Engraissement');
    const metrics = await recomputeLotMetrics(orphanIds);
    const lotId = (await db.lots.add({
      nom,
      type,
      poids_moyen_W: metrics.poids_moyen_W,
      effectif_N: metrics.effectif_N,
      animal_ids: orphanIds,
      date_creation: new Date().toISOString()
    })) as number;

    return { lotId, lotNom: nom, addedCount: orphanIds.length };
  });
};

/**
 * Remet atomiquement un animal en Réserve (statut 'stock') en le retirant de son lot
 * et en recalculant l'effectif et le poids moyen du lot.
 */
export const returnAnimalToStockAtomic = async (animalId: string): Promise<Animal> => {
  const current = await db.animals.get(animalId);
  if (!current) throw new Error('Animal introuvable.');
  const { animal } = await updateAnimalAndAssignLotAtomic(
    animalId,
    getAnimalDisplayTag(current),
    { statut: 'stock' },
    'auto'
  );
  return animal;
};

