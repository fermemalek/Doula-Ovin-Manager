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
  dateRappel?: string; // Optionnel : jamais inventée
  delaiViandeJours?: number;
  delaiViandeStatut?: 'documente' | 'inconnu' | 'non_applicable';
  delaiLaitJours?: number;
  delaiLaitStatut?: 'documente' | 'inconnu' | 'non_applicable';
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
      delai_viande_statut:
        input.delaiViandeStatut || (delaiViande !== undefined ? 'documente' : 'inconnu'),
      delai_lait_jours: delaiLait,
      delai_lait_statut:
        input.delaiLaitStatut || (delaiLait !== undefined ? 'documente' : 'inconnu'),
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
  meatStatus: 'ok' | 'delai_en_cours' | 'delai_inconnu' | 'non_applicable';
  milkStatus: 'ok' | 'delai_en_cours' | 'delai_inconnu' | 'non_applicable';
  meatAlerts: string[];
  milkAlerts: string[];
  alerts: string[];
}

/**
 * Contrôle obligatoire avant vente / abattage / consommation lait (OV-ORDRE-006 Point 4) :
 * - Contrôle SÉPARÉMENT viande et lait, y compris pour les vaccins.
 * - Distingue 0 documenté (`delai === 0`), inconnu (`undefined` / `'inconnu'`), et `non_applicable`.
 * - Un acte réalisé avec durée connue (> 0) et date réelle inconnue NE retourne JAMAIS 'ok' (fin indéterminable).
 * - Gère plusieurs traitements simultanés en agrégeant toutes les alertes.
 */
export const checkWithdrawalBeforeSale = (
  animalId: string,
  interventions: VetInterventionRecord[],
  todayYmd: string = getTodayLocalYmd()
): WithdrawalCheckResult => {
  const meatAlerts: string[] = [];
  const milkAlerts: string[] = [];
  let meatActive = false;
  let meatUnknown = false;
  let milkActive = false;
  let milkUnknown = false;
  let anyApplicableMeat = false;
  let anyApplicableMilk = false;

  for (const iv of interventions) {
    if (iv.statut_acte !== 'realise') continue;
    if (!iv.animal_ids.includes(animalId)) continue;
    if (iv.type_acte === 'consultation' || iv.type_acte === 'examen') continue;

    // --- 1. Contrôle VIANDE ---
    const meatFlag =
      iv.delai_viande_statut || (iv.delai_viande_jours !== undefined ? 'documente' : 'inconnu');
    if (meatFlag !== 'non_applicable') {
      anyApplicableMeat = true;
      if (meatFlag === 'inconnu' || iv.delai_viande_jours === undefined) {
        meatUnknown = true;
        meatAlerts.push(
          `[Viande] Délai INCONNU pour « ${iv.produit_nom} » (date : ${iv.date_reelle || 'inconnue'}).`
        );
      } else if (iv.delai_viande_jours === 0) {
        // 0 jour documenté : conforme
      } else if (!iv.date_reelle) {
        // Durée connue > 0 mais date réelle inconnue => fin indéterminable, JAMAIS ok !
        meatUnknown = true;
        meatAlerts.push(
          `[Viande] Fin de délai INDÉTERMINABLE pour « ${iv.produit_nom} » (délai ${iv.delai_viande_jours} j, date réelle inconnue).`
        );
      } else {
        const endMeat = iv.fin_delai_viande || addDaysYmd(iv.date_reelle, iv.delai_viande_jours);
        if (endMeat > todayYmd) {
          meatActive = true;
          meatAlerts.push(
            `[Viande] Délai en cours pour « ${iv.produit_nom} » jusqu'au ${endMeat} (${iv.source_delais || 'source N/C'}).`
          );
        }
      }
    }

    // --- 2. Contrôle LAIT (y compris vaccins !) ---
    const milkFlag =
      iv.delai_lait_statut || (iv.delai_lait_jours !== undefined ? 'documente' : 'inconnu');
    if (milkFlag !== 'non_applicable') {
      anyApplicableMilk = true;
      if (milkFlag === 'inconnu' || iv.delai_lait_jours === undefined) {
        milkUnknown = true;
        milkAlerts.push(
          `[Lait] Délai INCONNU pour « ${iv.produit_nom} » (date : ${iv.date_reelle || 'inconnue'}).`
        );
      } else if (iv.delai_lait_jours === 0) {
        // 0 jour documenté : conforme
      } else if (!iv.date_reelle) {
        milkUnknown = true;
        milkAlerts.push(
          `[Lait] Fin de délai INDÉTERMINABLE pour « ${iv.produit_nom} » (délai ${iv.delai_lait_jours} j, date réelle inconnue).`
        );
      } else {
        const endMilk = iv.fin_delai_lait || addDaysYmd(iv.date_reelle, iv.delai_lait_jours);
        if (endMilk > todayYmd) {
          milkActive = true;
          milkAlerts.push(
            `[Lait] Délai en cours pour « ${iv.produit_nom} » jusqu'au ${endMilk} (${iv.source_delais || 'source N/C'}).`
          );
        }
      }
    }
  }

  const meatStatus: WithdrawalCheckResult['meatStatus'] = !anyApplicableMeat
    ? 'non_applicable'
    : meatActive
    ? 'delai_en_cours'
    : meatUnknown
    ? 'delai_inconnu'
    : 'ok';

  const milkStatus: WithdrawalCheckResult['milkStatus'] = !anyApplicableMilk
    ? 'non_applicable'
    : milkActive
    ? 'delai_en_cours'
    : milkUnknown
    ? 'delai_inconnu'
    : 'ok';

  const alerts = [...meatAlerts, ...milkAlerts];
  const hasActive = meatActive || milkActive;
  const hasUnknown = meatUnknown || milkUnknown;

  return {
    hasAlert: hasActive || hasUnknown,
    status: hasActive ? 'delai_en_cours' : hasUnknown ? 'delai_inconnu' : 'ok',
    meatStatus,
    milkStatus,
    meatAlerts,
    milkAlerts,
    alerts
  };
};
