// src/utils/deathRectification.ts
import { db, type Animal, type DeathCauseStatus, type DeathRecord, type DeathRectificationLog } from '../db';
import { diffDaysYmd, getTodayLocalYmd } from './gestation';

export type AuthorizedRectifierRole = 'proprietaire' | 'veterinaire' | 'responsable_habilite';

export interface RectifyDeathInput {
  animalId: string;
  auteur: string;
  role: AuthorizedRectifierRole | 'executant_non_habilite';
  motif: string;
  expectedVersion?: number; // Protection contre les conflits hors connexion
  dateDeces: string; // YYYY-MM-DD
  heureDeces?: string;
  statutCause: DeathCauseStatus;
  causeDetail?: string;
  justificatifCause?: string;
  symptomesObservations?: string;
  temperatureC?: number;
  teteeObservee?: string;
  soinsRecus?: string;
  veterinaire?: string;
  piecesJointes?: string[];
  autopsie?: string;
  suiviMereFratrie?: string;
  coutDzd?: number;
}

export interface RectifyDeathResult {
  deathRecord: DeathRecord;
  logsCreated: number;
  ageAtDeathDays: number | null;
}

export const computeAgeAtDeathDays = (
  animal: Pick<Animal, 'date_naissance'>,
  dateDeces: string
): number | null => {
  if (!animal.date_naissance || !/^\d{4}-\d{2}-\d{2}/.test(animal.date_naissance)) return null;
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateDeces)) return null;
  const days = diffDaysYmd(animal.date_naissance.slice(0, 10), dateDeces.slice(0, 10));
  return days >= 0 ? days : null;
};

/**
 * Complète ou rectifie la fiche de mortalité d'un animal DÉJÀ décédé dans une seule transaction Dexie.
 *
 * Garanties strictes (OV-ORDRE-006) :
 * - Contrôle le rôle habilité et le statut `decede` dans la transaction.
 * - Conserve intégralement `cause_originale_brute` (texte saisi avant cette mise à jour) sans reclassement auto.
 * - Refuse toute date future ou antérieure à la date de naissance connue.
 * - Détecte les conflits de version hors connexion via `expectedVersion`.
 * - NE réactive JAMAIS l'animal, NE rouvre JAMAIS les rappels, NE modifie JAMAIS les lots/portées,
 *   et garantit un décès UNIQUE (clé primaire `animal_id` dans `death_records`).
 * - Journalise chaque champ modifié (auteur, date, motif, ancienne et nouvelle valeur).
 */
export const rectifyDeceasedAnimalAtomic = async (
  input: RectifyDeathInput
): Promise<RectifyDeathResult> => {
  if (input.role === 'executant_non_habilite') {
    throw new Error('Action refusée : vous n’êtes pas habilité à rectifier un décès.');
  }
  if (!input.auteur.trim()) {
    throw new Error("Le nom de l'auteur de la rectification est obligatoire.");
  }
  if (!input.motif.trim()) {
    throw new Error('Le motif de la rectification est obligatoire.');
  }

  const today = getTodayLocalYmd();
  const cleanDate = input.dateDeces?.trim().slice(0, 10);
  if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Veuillez saisir une date réelle de décès valide.');
  }
  if (cleanDate > today) {
    throw new Error('La date de décès ne peut pas être dans le futur.');
  }

  if (input.statutCause === 'confirmee' && !input.justificatifCause?.trim()) {
    throw new Error('Une cause confirmée nécessite un justificatif (ex: avis vétérinaire, autopsie, analyse).');
  }

  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [db.animals, db.death_records, db.death_rectification_logs],
    async () => {
      const animal = await db.animals.get(input.animalId);
      if (!animal) {
        throw new Error('Animal introuvable.');
      }
      if (animal.statut !== 'decede') {
        throw new Error(
          'Rectification refusée : cet animal n’est pas enregistré comme décédé.'
        );
      }

      // Refuser une date antérieure à la date de naissance connue
      if (animal.date_naissance && /^\d{4}-\d{2}-\d{2}/.test(animal.date_naissance)) {
        const birthYmd = animal.date_naissance.slice(0, 10);
        if (cleanDate < birthYmd) {
          throw new Error(
            `La date de décès (${cleanDate}) ne peut pas être antérieure à la date de naissance (${birthYmd}).`
          );
        }
      }

      const existing = await db.death_records.get(animal.id);
      if (
        existing &&
        input.expectedVersion !== undefined &&
        existing.version !== input.expectedVersion
      ) {
        throw new Error(
          `Conflit de modification hors connexion détecté (version attendue ${input.expectedVersion}, version actuelle ${existing.version}). Rechargez la fiche avant de réessayer.`
        );
      }

      // Conserver le texte brut d'origine TEL QUEL (jamais écrasé ni reclassé automatiquement)
      const originalRawText =
        existing?.cause_originale_brute !== undefined
          ? existing.cause_originale_brute
          : animal.cause_deces || undefined;

      const prevState: Partial<DeathRecord> = existing || {
        date_deces: animal.date_deces || cleanDate,
        statut_cause: animal.cause_deces ? 'hypothese' : 'inconnue',
        cause_detail: animal.cause_deces || undefined,
        symptomes_observations: undefined
      };

      const nextRecord: DeathRecord = {
        animal_id: animal.id,
        cause_originale_brute: originalRawText,
        date_deces: cleanDate,
        heure_deces: input.heureDeces?.trim() || undefined,
        symptomes_observations: input.symptomesObservations?.trim() || undefined,
        statut_cause: input.statutCause,
        cause_detail: input.causeDetail?.trim() || undefined,
        justificatif_cause: input.justificatifCause?.trim() || undefined,
        temperature_c: input.temperatureC,
        tetee_observee: input.teteeObservee?.trim() || undefined,
        soins_recus: input.soinsRecus?.trim() || undefined,
        veterinaire: input.veterinaire?.trim() || undefined,
        pieces_jointes: input.piecesJointes,
        autopsie: input.autopsie?.trim() || undefined,
        suivi_mere_fratrie: input.suiviMereFratrie?.trim() || undefined,
        cout_dzd: input.coutDzd,
        version: (existing?.version ?? 0) + 1,
        date_creation: existing?.date_creation || nowIso,
        date_modification: nowIso
      };

      // Journaliser chaque champ modifié
      const trackedFields: (keyof DeathRecord)[] = [
        'date_deces',
        'heure_deces',
        'statut_cause',
        'cause_detail',
        'justificatif_cause',
        'symptomes_observations',
        'temperature_c',
        'tetee_observee',
        'soins_recus',
        'veterinaire',
        'autopsie',
        'suivi_mere_fratrie',
        'cout_dzd'
      ];

      const logsToAdd: DeathRectificationLog[] = [];
      for (const field of trackedFields) {
        const oldVal = prevState[field] !== undefined ? String(prevState[field]) : '';
        const newVal = nextRecord[field] !== undefined ? String(nextRecord[field]) : '';
        if (oldVal !== newVal) {
          logsToAdd.push({
            animal_id: animal.id,
            auteur: input.auteur.trim(),
            date_rectification: nowIso,
            motif: input.motif.trim(),
            champ: field,
            ancienne_valeur: oldVal || undefined,
            nouvelle_valeur: newVal || undefined
          });
        }
      }

      await db.death_records.put(nextRecord);
      if (logsToAdd.length > 0) {
        await db.death_rectification_logs.bulkAdd(logsToAdd);
      }

      // Mettre à jour UNIQUEMENT date_deces et le libellé résumé cause_deces sur `animals`
      // SANS JAMAIS toucher au statut 'decede', aux lots, aux portées ni aux rappels !
      const summaryCause =
        nextRecord.statut_cause === 'inconnue'
          ? 'Cause inconnue'
          : nextRecord.cause_detail || (nextRecord.statut_cause === 'hypothese' ? 'Hypothèse en cours' : 'Cause confirmée');

      await db.animals.update(animal.id, {
        date_deces: cleanDate,
        cause_deces: summaryCause
      });

      return {
        deathRecord: nextRecord,
        logsCreated: logsToAdd.length,
        ageAtDeathDays: computeAgeAtDeathDays(animal, cleanDate)
      };
    }
  );
};
