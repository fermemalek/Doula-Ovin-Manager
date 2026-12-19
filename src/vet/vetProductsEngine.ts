// src/vet/vetProductsEngine.ts
import { db, type HealthActionType, type VetInterventionRecord, type VetProductRecord } from '../db';
import { addDaysYmd, getTodayLocalYmd } from '../utils/gestation';

export const saveVetProductAtomic = async (
  product: Omit<VetProductRecord, 'date_modification'> & { date_modification?: string }
): Promise<VetProductRecord> => {
  if (!product.id.trim() || !product.nom_commercial.trim()) {
    throw new Error('Identifiant stable et nom commercial obligatoires.');
  }
  const rec: VetProductRecord = {
    ...product,
    id: product.id.trim().toUpperCase(),
    date_modification: new Date().toISOString()
  };
  await db.vet_products.put(rec);
  return rec;
};

export const archiveVetProductAtomic = async (
  productId: string,
  archive: boolean
): Promise<void> => {
  const existing = await db.vet_products.get(productId);
  if (!existing) throw new Error('Produit introuvable.');
  await db.vet_products.update(productId, {
    archive,
    date_modification: new Date().toISOString()
  });
};

export interface RecordVetInterventionInput {
  interventionId?: string; // Idempotence anti double-clic / sync
  casId?: string;
  animalIds: string[];
  statutActe: 'prevu' | 'realise' | 'annule';
  typeActe: VetInterventionRecord['type_acte'];
  produitId?: string;
  produitNom: string;
  doseAdministree?: string;
  prescripteur?: string;
  datePrevue?: string; // Optionnel : si inconnue, aucun rappel arbitraire !
  dateReelle?: string;
  dateRappel?: string; // Optionnel : JAMAIS inventée
  delaiViandeJours?: number;
  delaiLaitJours?: number;
  sourceDelais?: string;
  programmeNom?: string; // ex: "MOUAFKI"
  programmeDateDocumentaire?: string; // ex: "2026-08-06" (séparée de dateReelle !)
  coutDzd?: number;
  notes?: string;
}

const mapActeToHealthType = (t: VetInterventionRecord['type_acte']): HealthActionType => {
  if (t === 'vaccin') return 'vaccin';
  if (t === 'deparasitage') return 'deparasitage';
  if (t === 'consultation' || t === 'examen') return 'consultation';
  if (t === 'traitement') return 'soin';
  return 'autre';
};

/**
 * Enregistre un acte vétérinaire (prévu ou réalisé) pour 1 ou N animaux dédupliqués.
 * - N'invente AUCUNE date de rappel si `dateRappel` n'est pas renseignée.
 * - Calcule `fin_delai_viande` / `fin_delai_lait` UNIQUEMENT si `dateReelle` et le délai sont connus.
 * - Conserve `programmeDateDocumentaire` (ex: MOUAFKI 2026-08-06) séparément de `dateReelle`.
 */
export const recordVetInterventionAtomic = async (
  input: RecordVetInterventionInput
): Promise<{ intervention: VetInterventionRecord; alreadyExists: boolean }> => {
  if (!input.produitNom.trim()) {
    throw new Error('Le nom du produit ou de l’acte est obligatoire.');
  }
  const uniqueAnimalIds = Array.from(new Set(input.animalIds.filter(Boolean)));
  if (uniqueAnimalIds.length === 0) {
    throw new Error('Au moins un animal doit être associé à cette intervention.');
  }

  const interventionId =
    input.interventionId ||
    `int-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();

  return db.transaction('rw', [db.vet_interventions, db.health_records, db.vet_products], async () => {
    const existing = await db.vet_interventions.get(interventionId);
    if (existing) {
      return { intervention: existing, alreadyExists: true };
    }

    const linkedProduct = input.produitId
      ? await db.vet_products.get(input.produitId)
      : undefined;

    const delaiViande = input.delaiViandeJours ?? linkedProduct?.delai_viande_jours;
    const delaiLait = input.delaiLaitJours ?? linkedProduct?.delai_lait_jours;
    const sourceDelais = input.sourceDelais || linkedProduct?.source_delais;

    const finViande =
      input.statutActe === 'realise' && input.dateReelle && delaiViande !== undefined
        ? addDaysYmd(input.dateReelle, delaiViande)
        : undefined;
    const finLait =
      input.statutActe === 'realise' && input.dateReelle && delaiLait !== undefined
        ? addDaysYmd(input.dateReelle, delaiLait)
        : undefined;

    const rec: VetInterventionRecord = {
      id: interventionId,
      cas_id: input.casId,
      animal_ids: uniqueAnimalIds,
      statut_acte: input.statutActe,
      type_acte: input.typeActe,
      produit_id: input.produitId,
      produit_nom: input.produitNom.trim(),
      dose_administree: input.doseAdministree?.trim() || undefined,
      prescripteur: input.prescripteur?.trim() || undefined,
      date_prevue: input.datePrevue?.trim() || undefined,
      date_reelle: input.dateReelle?.trim() || undefined,
      date_rappel: input.dateRappel?.trim() || undefined, // Jamais inventée !
      delai_viande_jours: delaiViande,
      delai_lait_jours: delaiLait,
      fin_delai_viande: finViande,
      fin_delai_lait: finLait,
      source_delais: sourceDelais,
      programme_nom: input.programmeNom?.trim() || undefined,
      programme_date_documentaire: input.programmeDateDocumentaire?.trim() || undefined,
      cout_dzd: input.coutDzd,
      notes: input.notes?.trim() || undefined,
      date_creation: nowIso
    };

    await db.vet_interventions.add(rec);

    // Si acte réalisé avec date réelle connue, refléter dans le carnet individuel `health_records`
    // (sans inventer de date_rappel si absente !)
    if (rec.statut_acte === 'realise' && rec.date_reelle) {
      const coutParTete =
        rec.cout_dzd !== undefined ? Math.round((rec.cout_dzd / uniqueAnimalIds.length) * 100) / 100 : undefined;
      for (const animalId of uniqueAnimalIds) {
        await db.health_records.add({
          animal_id: animalId,
          date_intervention: rec.date_reelle,
          type: mapActeToHealthType(rec.type_acte),
          produit: rec.produit_nom,
          dosage: rec.dose_administree,
          veterinaire: rec.prescripteur,
          cout_dzd: coutParTete,
          date_rappel: rec.date_rappel || undefined,
          notes: [
            rec.programme_nom
              ? `Programme ${rec.programme_nom}${rec.programme_date_documentaire ? ` (doc. ${rec.programme_date_documentaire})` : ''}`
              : '',
            rec.notes || ''
          ]
            .filter(Boolean)
            .join(' • ') || undefined
        });
      }
    }

    return { intervention: rec, alreadyExists: false };
  });
};

export interface WithdrawalCheckResult {
  hasAlert: boolean;
  status: 'ok' | 'delai_en_cours' | 'delai_inconnu';
  alerts: string[];
}

/**
 * Contrôle obligatoire avant vente / abattage / consommation lait :
 * alerte si un délai d'attente viande ou lait est en cours OU inconnu.
 */
export const checkWithdrawalBeforeSale = (
  animalId: string,
  interventions: VetInterventionRecord[],
  todayYmd: string = getTodayLocalYmd()
): WithdrawalCheckResult => {
  const alerts: string[] = [];
  let hasActive = false;
  let hasUnknown = false;

  for (const iv of interventions) {
    if (iv.statut_acte !== 'realise') continue;
    if (!iv.animal_ids.includes(animalId)) continue;
    if (iv.type_acte === 'consultation' || iv.type_acte === 'examen') continue;

    if (iv.fin_delai_viande) {
      if (iv.fin_delai_viande > todayYmd) {
        hasActive = true;
        alerts.push(
          `Délai viande en cours pour « ${iv.produit_nom} » jusqu'au ${iv.fin_delai_viande} (${iv.source_delais || 'source non précisée'}).`
        );
      }
    } else if (iv.delai_viande_jours === undefined) {
      hasUnknown = true;
      alerts.push(
        `Délai viande INCONNU pour « ${iv.produit_nom} » (administré le ${iv.date_reelle || 'date inconnue'}) — vérifier avec le vétérinaire avant vente.`
      );
    }

    if (iv.fin_delai_lait && iv.fin_delai_lait > todayYmd) {
      hasActive = true;
      alerts.push(
        `Délai lait en cours pour « ${iv.produit_nom} » jusqu'au ${iv.fin_delai_lait}.`
      );
    } else if (iv.delai_lait_jours === undefined && iv.type_acte !== 'vaccin') {
      hasUnknown = true;
      alerts.push(`Délai lait INCONNU pour « ${iv.produit_nom} ».`);
    }
  }

  return {
    hasAlert: hasActive || hasUnknown,
    status: hasActive ? 'delai_en_cours' : hasUnknown ? 'delai_inconnu' : 'ok',
    alerts
  };
};
