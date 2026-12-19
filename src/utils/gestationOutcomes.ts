// src/utils/gestationOutcomes.ts
import {
  db,
  type Animal,
  type GestationStatut,
  type IssueGestationRecord,
  type IssueGestationType
} from '../db';
import { getTodayLocalYmd, getElapsedGestationDays } from './gestation';

export interface DeclareGestationOutcomeInput {
  animalId: string;
  typeIssue: IssueGestationType;
  statutConfirmation?: 'confirme' | 'suspecte';
  dateEvenement: string; // YYYY-MM-DD
  stadeEstimeJours?: number;
  nombreFoetusPerdus?: number;
  symptomes?: string;
  causeStatut?: 'inconnue' | 'suspectee' | 'confirmee';
  causeDetail?: string;
  origineDiagnostic?: string;
  veterinaire?: string;
  analysesDemandees?: string;
  resultats?: string;
  traitements?: string;
  medicaments?: string;
  coutDzd?: number;
  prochainControle?: string;
  observations?: string;
}

export interface DeclareGestationOutcomeResult {
  issueId: number;
  gestationClosed: boolean;
  healthRecordId?: number;
}

const mapIssueToGestationStatut = (type: IssueGestationType): GestationStatut => {
  switch (type) {
    case 'mise_bas_normale':
      return 'mise_bas';
    case 'avortement':
      return 'avortement';
    case 'perte_embryonnaire':
      return 'perte_embryonnaire';
    case 'mort_ne':
      return 'mort_ne';
    case 'naissance_mixte':
      return 'naissance_mixte';
    case 'diagnostic_errone':
      return 'diagnostic_errone';
    case 'deces_mere':
      return 'deces_mere';
    case 'vente_mere':
      return 'vente_mere';
    case 'suspicion_perte':
      return 'suspicion_perte';
    default:
      return 'issue_inconnue';
  }
};

/**
 * Déclare une issue de gestation (avortement, perte embryonnaire, diagnostic erroné,
 * suspicion de perte, décès/vente de la mère gestante, etc.) dans une transaction atomique.
 *
 * Règle impérative :
 * - Une simple suspicion (`suspicion_perte` ou `statutConfirmation === 'suspecte'`)
 *   NE clôture JAMAIS automatiquement la gestation.
 * - Une perte confirmée clôture la gestation, annule les notifications futures (via clear de
 *   `date_agnelage_prevue`), crée un lien avec le dossier vétérinaire et n'ajoute aucune tête au cheptel.
 */
export const declareGestationOutcomeAtomic = async (
  input: DeclareGestationOutcomeInput
): Promise<DeclareGestationOutcomeResult> => {
  const today = getTodayLocalYmd();
  const cleanDate = input.dateEvenement?.trim().slice(0, 10);
  if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error("Veuillez saisir une date d'événement valide.");
  }
  if (cleanDate > today) {
    throw new Error("La date de l'événement ne peut pas être dans le futur.");
  }

  const isSuspicion =
    input.typeIssue === 'suspicion_perte' || input.statutConfirmation === 'suspecte';
  const confirmation: 'confirme' | 'suspecte' = isSuspicion ? 'suspecte' : 'confirme';
  const shouldCloseGestation = !isSuspicion;
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [db.animals, db.lots, db.gestations, db.issues_gestation, db.health_records],
    async () => {
      const ewe = await db.animals.get(input.animalId);
      if (!ewe) throw new Error('Brebis introuvable.');
      if (ewe.sexe !== 'femelle') {
        throw new Error('Une issue de gestation ne peut concerner qu’une femelle.');
      }

      const openGestations = await db.gestations
        .where('animal_id')
        .equals(ewe.id)
        .filter(g => g.statut === 'en_cours')
        .toArray();

      let gestationId = openGestations[0]?.id;
      const gestStatut = mapIssueToGestationStatut(input.typeIssue);

      if (shouldCloseGestation) {
        if (gestationId !== undefined) {
          await db.gestations.update(gestationId, {
            statut: gestStatut,
            date_cloture: cleanDate,
            observations: input.observations?.trim() || openGestations[0].observations
          });
        } else {
          gestationId = (await db.gestations.add({
            animal_id: ewe.id,
            mode: ewe.gestation_mode || 'duree_inconnue',
            date_saillie: ewe.date_saillie,
            id_belier: ewe.id_belier_saillie,
            date_constat: ewe.date_constat_gestation || cleanDate,
            mois_estimes: ewe.mois_gestation,
            date_agnelage_prevue: ewe.date_agnelage_prevue,
            statut: gestStatut,
            date_cloture: cleanDate,
            observations: input.observations?.trim() || undefined,
            date_creation: nowIso
          })) as number;
        }

        const animalPatch: Partial<Animal> = {
          est_gestante: false,
          gestation_mode: undefined,
          date_saillie: undefined,
          id_belier_saillie: undefined,
          mois_gestation: undefined,
          jours_gestation_sup: undefined,
          date_constat_gestation: undefined,
          date_agnelage_prevue: undefined,
          gestation_legacy_180j: false
        };

        if (input.typeIssue === 'deces_mere') {
          animalPatch.statut = 'decede';
          animalPatch.date_deces = cleanDate;
          animalPatch.cause_deces = input.causeDetail?.trim() || 'Décès pendant la gestation';
        } else if (input.typeIssue === 'vente_mere') {
          animalPatch.statut = 'vendu';
          animalPatch.date_vente = cleanDate;
        }

        await db.animals.update(ewe.id, animalPatch);

        // Si décès ou vente de la mère, retirer des lots et recalculer effectif / poids moyen
        if (input.typeIssue === 'deces_mere' || input.typeIssue === 'vente_mere') {
          const lots = await db.lots.toArray();
          for (const lot of lots) {
            if (!lot.id || !lot.animal_ids.includes(ewe.id)) continue;
            const remainingIds = lot.animal_ids.filter(id => id !== ewe.id);
            const members =
              remainingIds.length > 0
                ? await db.animals.where('id').anyOf(remainingIds).toArray()
                : [];
            const living = members.filter(a => a.statut !== 'decede' && a.statut !== 'vendu');
            const totalW = living.reduce((s, a) => s + (a.poids_initial || 0), 0);
            await db.lots.update(lot.id, {
              animal_ids: remainingIds,
              effectif_N: living.length,
              poids_moyen_W: living.length > 0 ? totalW / living.length : 0
            });
          }
        }
      }

      // Lien avec le dossier vétérinaire (si perte, suspicion, soins ou contrôle programmé)
      let healthRecordId: number | undefined;
      if (
        input.typeIssue === 'avortement' ||
        input.typeIssue === 'perte_embryonnaire' ||
        input.typeIssue === 'suspicion_perte' ||
        input.prochainControle ||
        input.traitements ||
        input.medicaments
      ) {
        const labelIssue =
          input.typeIssue === 'avortement'
            ? 'Avortement'
            : input.typeIssue === 'perte_embryonnaire'
            ? 'Perte embryonnaire'
            : input.typeIssue === 'suspicion_perte'
            ? 'Suspicion de perte de gestation'
            : `Issue de gestation (${input.typeIssue})`;

        healthRecordId = (await db.health_records.add({
          animal_id: ewe.id,
          date_intervention: cleanDate,
          type: 'consultation',
          produit: input.medicaments?.trim() || labelIssue,
          symptomes: input.symptomes?.trim() || undefined,
          veterinaire: input.veterinaire?.trim() || undefined,
          cout_dzd: input.coutDzd,
          date_rappel: input.prochainControle || undefined,
          notes: [
            labelIssue,
            input.causeDetail ? `Cause (${input.causeStatut || 'inconnue'}) : ${input.causeDetail}` : '',
            input.traitements ? `Traitements : ${input.traitements}` : '',
            input.observations || ''
          ]
            .filter(Boolean)
            .join(' • ')
        })) as number;
      }

      const elapsed = input.stadeEstimeJours ?? getElapsedGestationDays(ewe, cleanDate) ?? undefined;

      const issueRec: IssueGestationRecord = {
        animal_id: ewe.id,
        gestation_id: gestationId,
        pere_id: ewe.id_belier_saillie,
        type_issue: input.typeIssue,
        statut_confirmation: confirmation,
        date_debut_gestation: ewe.date_saillie,
        date_constat_initial: ewe.date_constat_gestation,
        date_evenement: cleanDate,
        stade_estime_jours: elapsed,
        nombre_foetus_perdus: input.nombreFoetusPerdus,
        symptomes: input.symptomes?.trim() || undefined,
        cause_statut: input.causeStatut || 'inconnue',
        cause_detail: input.causeDetail?.trim() || undefined,
        origine_diagnostic: input.origineDiagnostic?.trim() || undefined,
        veterinaire: input.veterinaire?.trim() || undefined,
        analyses_demandees: input.analysesDemandees?.trim() || undefined,
        resultats: input.resultats?.trim() || undefined,
        traitements: input.traitements?.trim() || undefined,
        medicaments: input.medicaments?.trim() || undefined,
        cout_dzd: input.coutDzd,
        prochain_controle: input.prochainControle || undefined,
        observations: input.observations?.trim() || undefined,
        health_record_id: healthRecordId,
        date_creation: nowIso
      };

      const issueId = (await db.issues_gestation.add(issueRec)) as number;

      return {
        issueId,
        gestationClosed: shouldCloseGestation,
        healthRecordId
      };
    }
  );
};

export interface CollectiveLossVigilance {
  alertActive: boolean;
  confirmedCount: number;
  suspectedCount: number;
  windowDays: number;
  threshold: number;
  message?: string;
}

/**
 * Surveillance collective des pertes de gestation :
 * Alerte de vigilance configurable (sans jamais établir de diagnostic médical automatique).
 */
export const evaluateCollectiveLossVigilance = (
  issues: IssueGestationRecord[],
  threshold = 2,
  windowDays = 30,
  todayYmd: string = getTodayLocalYmd()
): CollectiveLossVigilance => {
  const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
  const cutoffMs = todayMs - windowDays * 24 * 60 * 60 * 1000;

  let confirmedCount = 0;
  let suspectedCount = 0;

  for (const item of issues) {
    if (
      item.type_issue !== 'avortement' &&
      item.type_issue !== 'perte_embryonnaire' &&
      item.type_issue !== 'mort_ne' &&
      item.type_issue !== 'suspicion_perte'
    ) {
      continue;
    }
    const evMs = Date.parse(`${item.date_evenement.slice(0, 10)}T00:00:00Z`);
    if (isNaN(evMs) || evMs < cutoffMs) continue;

    if (item.statut_confirmation === 'confirme' && item.type_issue !== 'suspicion_perte') {
      confirmedCount++;
    } else {
      suspectedCount++;
    }
  }

  const alertActive = confirmedCount >= threshold;
  return {
    alertActive,
    confirmedCount,
    suspectedCount,
    windowDays,
    threshold,
    message: alertActive
      ? `Vigilance troupeau : ${confirmedCount} perte(s) de gestation confirmée(s) sur les ${windowDays} derniers jours. Il est conseillé de contacter votre vétérinaire.`
      : undefined
  };
};
