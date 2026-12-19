// src/birth/birthTransaction.ts
import { db, type Animal, type MiseBasRecord, type GestationStatut } from '../db';
import { getTodayLocalYmd } from '../utils/gestation';
import {
  UNKNOWN_MOTHER_COUNTER_KEY,
  UNKNOWN_PARENT_CODE,
  allocateNextShortNumbers,
  formatGenealogicalMatricule,
  getParentShortCode,
  validateGenealogyLinks
} from '../utils/genealogy';

export interface NewLambInput {
  sexe: 'male' | 'femelle';
  etatNaissance: 'vivant' | 'mort_ne';
  poidsType: 'mesure_naissance' | 'estime_naissance' | 'mesure_ulterieur' | 'inconnu';
  poidsKg?: number;
  race?: string;
  observations?: string;
}

export interface MultipleBirthInput {
  miseBasId?: string; // Clé d'idempotence anti double-clic / multi-onglets
  dateNaissance: string; // YYYY-MM-DD (date réelle, <= aujourd'hui)
  heureNaissance?: string; // HH:mm
  motherId?: string; // undefined ou 'Inconnue' si inconnue
  fatherId?: string; // undefined ou 'Inconnu' si inconnu
  justificationParentsInconnus?: string;
  origineEntree?: 'naissance_exploitation' | 'recueilli_origine_inconnue';
  deroulement?: MiseBasRecord['deroulement'];
  interventionVet?: boolean;
  observationsGenerales?: string;
  brixMere?: number;
  closeMotherGestation?: boolean;
  lambs: NewLambInput[];
}

export interface MultipleBirthResult {
  miseBas: MiseBasRecord;
  createdLambs: Animal[];
  livingCount: number;
  stillbornCount: number;
  alreadySubmitted?: boolean;
}

/**
 * Enregistre une mise bas (simple ou multiple) dans UNE SEULE transaction Dexie atomique :
 * - Crée l'événement `mises_bas`
 * - Attribue les numéros courts 5 chiffres et matricules généalogiques `AA-MMMMM-PPPPP-NN[S]`
 * - Incrémente le compteur annuel de la mère (sans jamais réutiliser un numéro)
 * - Crée toutes les fiches agneaux (vivants en stock, mort-nés en historique décédé sans rappels)
 * - Enregistre P0 datée de la date réelle de naissance (pour les vivants à poids connu)
 * - Met à jour la mère et clôture sa gestation une seule fois
 * Si une erreur survient, la totalité de la transaction est annulée.
 */
export const registerMultipleBirthAtomic = async (
  input: MultipleBirthInput
): Promise<MultipleBirthResult> => {
  const today = getTodayLocalYmd();
  const cleanDate = input.dateNaissance?.trim().slice(0, 10);
  if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Veuillez saisir une date réelle de naissance valide.');
  }
  if (cleanDate > today) {
    throw new Error('La date de naissance ne peut pas être dans le futur.');
  }
  if (!input.lambs || input.lambs.length < 1 || input.lambs.length > 10) {
    throw new Error("Le nombre d'agneaux doit être compris entre 1 et 10.");
  }

  const cleanMotherId =
    input.motherId && input.motherId !== 'Inconnue' && input.motherId !== '__INCONNUE__'
      ? input.motherId.trim()
      : undefined;
  const cleanFatherId =
    input.fatherId && input.fatherId !== 'Inconnu' && input.fatherId !== '__INCONNU__'
      ? input.fatherId.trim()
      : undefined;

  if (!cleanMotherId && !cleanFatherId && !input.justificationParentsInconnus?.trim()) {
    throw new Error(
      'Cas exceptionnel des deux parents inconnus : une justification obligatoire doit être renseignée.'
    );
  }

  for (let i = 0; i < input.lambs.length; i++) {
    const l = input.lambs[i];
    if (l.sexe !== 'male' && l.sexe !== 'femelle') {
      throw new Error(`Veuillez sélectionner le sexe de l'agneau #${i + 1}.`);
    }
    if (l.poidsType !== 'inconnu') {
      if (l.poidsKg === undefined || !Number.isFinite(l.poidsKg) || l.poidsKg <= 0) {
        throw new Error(
          `Le poids de l'agneau #${i + 1} doit être strictement supérieur à 0 kg (ou sélectionnez « Poids inconnu »).`
        );
      }
    }
  }

  const miseBasId =
    input.miseBasId ||
    `mb-${cleanDate}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const nowIso = new Date().toISOString();
  const birthYearTwoDigits = cleanDate.slice(2, 4);

  return db.transaction(
    'rw',
    [db.animals, db.pesees, db.mises_bas, db.compteurs_naissances, db.gestations],
    async () => {
      // Protection anti double-clic / soumission concurrente
      const existingMb = await db.mises_bas.get(miseBasId);
      if (existingMb) {
        const existingLambs = await db.animals
          .where('id')
          .anyOf(existingMb.agneau_ids)
          .toArray();
        return {
          miseBas: existingMb,
          createdLambs: existingLambs,
          livingCount: existingMb.nombre_vivants,
          stillbornCount: existingMb.nombre_mort_nes,
          alreadySubmitted: true
        };
      }

      const allAnimals = await db.animals.toArray();
      const mother = cleanMotherId ? allAnimals.find(a => a.id === cleanMotherId) : undefined;
      const father = cleanFatherId ? allAnimals.find(a => a.id === cleanFatherId) : undefined;

      if (cleanMotherId && !mother) {
        throw new Error(`Mère introuvable dans la base (${cleanMotherId}).`);
      }
      if (cleanFatherId && !father) {
        throw new Error(`Père introuvable dans la base (${cleanFatherId}).`);
      }

      // Contrôle de cohérence chronologique et d'absence de filiation circulaire
      validateGenealogyLinks({
        childBirthDate: cleanDate,
        motherId: cleanMotherId,
        fatherId: cleanFatherId,
        allAnimals
      });

      const motherCode = mother ? getParentShortCode(mother) : UNKNOWN_PARENT_CODE;
      const fatherCode = father ? getParentShortCode(father) : UNKNOWN_PARENT_CODE;

      // Lecture & incrémentation atomique du compteur annuel individuel de la mère
      const counterMotherKey = cleanMotherId || UNKNOWN_MOTHER_COUNTER_KEY;
      const counterId = `${counterMotherKey}:${birthYearTwoDigits}`;
      const existingCounter = await db.compteurs_naissances.get(counterId);
      let highestSeq = existingCounter?.dernier_numero ?? 0;

      const prefix = `${birthYearTwoDigits}-${motherCode}-`;
      for (const a of allAnimals) {
        const mat = a.matricule_genealogique || a.id;
        if (mat.startsWith(prefix)) {
          const m = mat.match(/-(\d{2})[A-Z0-9]*$/);
          if (m) {
            const seq = parseInt(m[1], 10);
            if (!isNaN(seq) && seq > highestSeq) highestSeq = seq;
          }
        }
      }

      const litterSize = input.lambs.length;
      if (highestSeq + litterSize > 99) {
        throw new Error(
          `Capacité du compteur annuel dépassée (${highestSeq + litterSize} > 99) pour l'année 20${birthYearTwoDigits}.`
        );
      }

      const shortNumbers = allocateNextShortNumbers(allAnimals, litterSize);
      const existingIds = new Set(allAnimals.map(a => a.id));

      const createdLambs: Animal[] = [];
      let livingCount = 0;
      let stillbornCount = 0;

      const birthIso = input.heureNaissance
        ? `${cleanDate}T${input.heureNaissance}:00`
        : `${cleanDate}T08:00:00`;

      for (let i = 0; i < litterSize; i++) {
        const l = input.lambs[i];
        const seqNum = highestSeq + i + 1;
        const matricule = formatGenealogicalMatricule({
          birthYearTwoDigits,
          motherShortCode: motherCode,
          fatherShortCode: fatherCode,
          sequenceNumber: seqNum,
          litterSize
        });

        if (existingIds.has(matricule)) {
          throw new Error(`Collision détectée sur le matricule généalogique ${matricule}.`);
        }
        existingIds.add(matricule);

        const isStillborn = l.etatNaissance === 'mort_ne';
        if (isStillborn) stillbornCount++;
        else livingCount++;

        const lambRecord: Animal = {
          id: matricule,
          numero_court: shortNumbers[i],
          matricule_genealogique: matricule,
          origine: 'naissance',
          origine_entree: input.origineEntree || 'naissance_exploitation',
          id_mere: cleanMotherId || 'Inconnue',
          id_pere: cleanFatherId || undefined,
          justification_parents_inconnus:
            !cleanMotherId && !cleanFatherId
              ? input.justificationParentsInconnus?.trim()
              : undefined,
          race: l.race?.trim() || mother?.race || 'Né sur place',
          sexe: l.sexe,
          poids_initial: l.poidsType === 'inconnu' ? 0 : l.poidsKg || 0,
          poids_naissance_type: l.poidsType,
          date_naissance: birthIso,
          heure_naissance: input.heureNaissance || undefined,
          date_arrivee: birthIso,
          date_enregistrement: nowIso,
          mise_bas_id: miseBasId,
          etat_naissance: l.etatNaissance,
          est_mort_ne: isStillborn,
          mode_allaitement: isStillborn ? undefined : 'naturel_mere',
          brix_mere: input.brixMere,
          signes: l.observations?.trim() || undefined,
          statut: isStillborn ? 'decede' : 'stock',
          date_deces: isStillborn ? cleanDate : undefined,
          cause_deces: isStillborn ? 'Mort-né' : undefined,
          etat_sante: 'sain',
          date_creation: nowIso
        };

        await db.animals.add(lambRecord);
        createdLambs.push(lambRecord);

        // Pesée P0 uniquement pour les agneaux vivants avec un poids renseigné
        if (!isStillborn && l.poidsType !== 'inconnu' && l.poidsKg && l.poidsKg > 0) {
          await db.pesees.add({
            animal_id: matricule,
            date_pesee: birthIso,
            poids: l.poidsKg,
            type_pesee: 'P0'
          });
        }
      }

      // Mettre à jour le compteur annuel
      await db.compteurs_naissances.put({
        id: counterId,
        mere_id: counterMotherKey,
        annee: birthYearTwoDigits,
        dernier_numero: highestSeq + litterSize,
        updated_at: nowIso
      });

      // Trouver et clôturer la gestation active de la mère (une seule fois pour toute la portée)
      let closedGestationId: number | undefined;
      if (mother) {
        const motherPatch: Partial<Animal> = {};
        if (input.brixMere !== undefined) {
          motherPatch.brix_mere = input.brixMere;
        }
        if (mother.est_gestante && input.closeMotherGestation !== false) {
          motherPatch.est_gestante = false;
          motherPatch.gestation_mode = undefined;
          motherPatch.date_saillie = undefined;
          motherPatch.id_belier_saillie = undefined;
          motherPatch.mois_gestation = undefined;
          motherPatch.jours_gestation_sup = undefined;
          motherPatch.date_constat_gestation = undefined;
          motherPatch.date_agnelage_prevue = undefined;
          motherPatch.gestation_legacy_180j = false;
        }
        if (Object.keys(motherPatch).length > 0) {
          await db.animals.update(mother.id, motherPatch);
        }

        const openGestations = await db.gestations
          .where('animal_id')
          .equals(mother.id)
          .filter(g => g.statut === 'en_cours')
          .toArray();
        const gestStatut: GestationStatut =
          stillbornCount === 0
            ? 'mise_bas'
            : livingCount === 0
            ? 'mort_ne'
            : 'naissance_mixte';

        if (openGestations.length > 0 && openGestations[0].id !== undefined) {
          closedGestationId = openGestations[0].id;
          await db.gestations.update(closedGestationId, {
            statut: gestStatut,
            date_cloture: cleanDate
          });
        } else {
          closedGestationId = (await db.gestations.add({
            animal_id: mother.id,
            mode: mother.gestation_mode || 'duree_inconnue',
            date_saillie: mother.date_saillie,
            id_belier: cleanFatherId || mother.id_belier_saillie,
            date_constat: mother.date_constat_gestation || cleanDate,
            date_agnelage_prevue: mother.date_agnelage_prevue,
            statut: gestStatut,
            date_cloture: cleanDate,
            date_creation: nowIso
          })) as number;
        }
      }

      const miseBas: MiseBasRecord = {
        id: miseBasId,
        mere_id: cleanMotherId || 'Inconnue',
        pere_id: cleanFatherId,
        gestation_id: closedGestationId,
        date_mise_bas: cleanDate,
        heure_mise_bas: input.heureNaissance || undefined,
        date_enregistrement: nowIso,
        nombre_agneaux: litterSize,
        nombre_vivants: livingCount,
        nombre_mort_nes: stillbornCount,
        deroulement: input.deroulement || 'normale',
        intervention_vet: Boolean(input.interventionVet),
        observations: input.observationsGenerales?.trim() || undefined,
        brix_mere: input.brixMere,
        agneau_ids: createdLambs.map(l => l.id)
      };

      await db.mises_bas.add(miseBas);

      return {
        miseBas,
        createdLambs,
        livingCount,
        stillbornCount
      };
    }
  );
};
