// src/utils/migration.ts
import { db, type Animal } from '../db';
import { getAnimalDisplayTag } from './earTag';

export const MIGRATION_V12_ID = 'v12-reproduction-genealogy-gestation-147';

export interface MigrationReport {
  alreadyApplied: boolean;
  animalsScanned: number;
  shortNumbersAssigned: number;
  legacy180dGestationsFlagged: number;
  gestationsCreated: number;
}

/**
 * Extrait un candidat de numéro individuel court sur 5 chiffres à partir d'un matricule/boucle existant
 * (ex: "26-17-02214" -> "02214"), sans jamais modifier `id` ni `numero_boucle`.
 */
const extractFiveDigitCandidate = (tag: string): string | null => {
  const parts = tag.trim().split('-');
  const last = parts[parts.length - 1] || '';
  if (/^\d{5}$/.test(last)) return last;
  const digits = tag.replace(/\D/g, '');
  if (digits.length >= 5) return digits.slice(-5);
  return null;
};

/**
 * Migration versionnée, idempotente et strictement non destructive (v1.11 -> v1.12) :
 * - Ne supprime aucune fiche, aucun lot, aucune pesée, aucun soin.
 * - Ne modifie jamais `animals.id` ni `numero_boucle`.
 * - Attribue un `numero_court` (5 chiffres) unique aux animaux qui n'en ont pas encore.
 * - Détecte les anciennes gestations calculées sur 180 jours (6 mois) et les signale pour révision
 *   sans effacer les dates existantes.
 * - Ne fusionne jamais les anciennes naissances en naissances multiples.
 */
export const runSafeV12Migration = async (): Promise<MigrationReport> => {
  const existingMeta = await db.migration_meta.get(MIGRATION_V12_ID);
  if (existingMeta) {
    return {
      alreadyApplied: true,
      animalsScanned: 0,
      shortNumbersAssigned: 0,
      legacy180dGestationsFlagged: 0,
      gestationsCreated: 0
    };
  }

  let animalsScanned = 0;
  let shortNumbersAssigned = 0;
  let legacy180dGestationsFlagged = 0;
  let gestationsCreated = 0;

  await db.transaction(
    'rw',
    db.animals,
    db.gestations,
    db.migration_meta,
    async () => {
      const metaCheck = await db.migration_meta.get(MIGRATION_V12_ID);
      if (metaCheck) return;

      const allAnimals = await db.animals.toArray();
      const existingGestations = await db.gestations.toArray();
      const activeGestationAnimalIds = new Set(
        existingGestations.filter(g => g.statut === 'en_cours').map(g => g.animal_id)
      );

      animalsScanned = allAnimals.length;
      const usedShortNumbers = new Set<string>(
        allAnimals.map(a => a.numero_court).filter((v): v is string => Boolean(v))
      );

      // Trouver la plus grande valeur numérique déjà utilisée sur 5 chiffres pour les allocations nouvelles
      let nextNumericShort = 1;
      for (const sn of usedShortNumbers) {
        const n = parseInt(sn, 10);
        if (!isNaN(n) && n >= nextNumericShort) nextNumericShort = n + 1;
      }

      const allocateShortNumber = (animal: Animal): string => {
        const candidate = extractFiveDigitCandidate(getAnimalDisplayTag(animal));
        if (candidate && !usedShortNumbers.has(candidate)) {
          usedShortNumbers.add(candidate);
          const n = parseInt(candidate, 10);
          if (!isNaN(n) && n >= nextNumericShort) nextNumericShort = n + 1;
          return candidate;
        }
        while (usedShortNumbers.has(String(nextNumericShort).padStart(5, '0'))) {
          nextNumericShort++;
        }
        const allocated = String(nextNumericShort).padStart(5, '0');
        usedShortNumbers.add(allocated);
        nextNumericShort++;
        return allocated;
      };

      const nowIso = new Date().toISOString();

      for (const animal of allAnimals) {
        const patch: Partial<Animal> = {};
        let needsUpdate = false;

        if (!animal.numero_court) {
          patch.numero_court = allocateShortNumber(animal);
          shortNumbersAssigned++;
          needsUpdate = true;
        }

        // Détecter une ancienne gestation 180j (calculée avant v1.12, sans gestation_mode)
        if (
          animal.sexe === 'femelle' &&
          animal.est_gestante &&
          !animal.gestation_mode
        ) {
          patch.gestation_mode = animal.date_agnelage_prevue ? 'duree_estimee' : 'duree_inconnue';
          patch.gestation_legacy_180j = true;
          legacy180dGestationsFlagged++;
          needsUpdate = true;

          if (!activeGestationAnimalIds.has(animal.id)) {
            await db.gestations.add({
              animal_id: animal.id,
              mode: patch.gestation_mode,
              date_constat: animal.date_constat_gestation || animal.date_creation.slice(0, 10),
              mois_estimes: animal.mois_gestation,
              date_agnelage_prevue: animal.date_agnelage_prevue,
              statut: 'en_cours',
              legacy_180j: true,
              revision_requise: true,
              observations:
                'Gestation migrée depuis v1.11 (ancien calcul 6 mois / 180 j) — à vérifier.',
              date_creation: nowIso
            });
            gestationsCreated++;
            activeGestationAnimalIds.add(animal.id);
          }
        }

        if (needsUpdate) {
          await db.animals.update(animal.id, patch);
        }
      }

      await db.migration_meta.put({
        id: MIGRATION_V12_ID,
        version: 12,
        applied_at: nowIso,
        summary: `Scanned ${animalsScanned}, shortNumbers=${shortNumbersAssigned}, legacy180j=${legacy180dGestationsFlagged}, gestations=${gestationsCreated}`
      });
    }
  );

  return {
    alreadyApplied: false,
    animalsScanned,
    shortNumbersAssigned,
    legacy180dGestationsFlagged,
    gestationsCreated
  };
};
