// src/stock/boardingEngine.ts
import {
  db,
  type AnimalStayRecord,
  type BillingAgreement,
  type BoardingAllocationRecord,
  type OwnerSettlementRecord,
  type OwnershipType
} from '../db';

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export interface RegisterAnimalStayInput {
  stayId?: string;
  animalId: string;
  proprietaireNom: string;
  typePropriete: OwnershipType;
  motifSejour: AnimalStayRecord['motif_sejour'];
  accordFacturation?: BillingAgreement;
  tarifForfaitJourDzd?: number;
  dateEntree: string; // YYYY-MM-DD
  lotNomInitial?: string;
  notes?: string;
}

/**
 * Enregistre l'entrée d'un animal hébergé (pension) ou emprunté (prêt reproduction).
 * RÈGLE IMPÉRATIVE : un prêt (`pret_reproduction`) est par défaut `gratuit_pret` (jamais facturé automatiquement).
 */
export const registerAnimalStayAtomic = async (
  input: RegisterAnimalStayInput
): Promise<AnimalStayRecord> => {
  if (!input.animalId.trim() || !input.proprietaireNom.trim()) {
    throw new Error("L'animal et le nom du propriétaire sont obligatoires.");
  }
  const stayId =
    input.stayId ||
    `stay-${input.animalId}-${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();

  const defaultBilling: BillingAgreement =
    input.typePropriete === 'pret_reproduction'
      ? 'gratuit_pret'
      : input.typePropriete === 'heberge_pension'
      ? 'facturable_pension'
      : 'non_facturable_ferme';

  const rec: AnimalStayRecord = {
    id: stayId,
    animal_id: input.animalId.trim(),
    proprietaire_nom: input.proprietaireNom.trim(),
    type_propriete: input.typePropriete,
    motif_sejour: input.motifSejour,
    accord_facturation: input.accordFacturation || defaultBilling,
    tarif_forfait_jour_dzd:
      (input.accordFacturation || defaultBilling) === 'facturable_pension'
        ? input.tarifForfaitJourDzd
        : undefined,
    statut_sejour: 'present',
    date_entree: input.dateEntree,
    historique_lots: input.lotNomInitial
      ? [{ date: input.dateEntree, lot_nom: input.lotNomInitial }]
      : [],
    notes: input.notes?.trim() || undefined,
    date_creation: nowIso,
    date_modification: nowIso
  };

  await db.animal_stays.put(rec);
  return rec;
};

/**
 * Enregistre la restitution d'un animal hébergé ou emprunté :
 * conserve 100 % de l'historique et stoppe toute nouvelle imputation ultérieure.
 */
export const restituteAnimalStayAtomic = async (
  stayId: string,
  dateRestitution: string,
  note?: string
): Promise<AnimalStayRecord> => {
  const existing = await db.animal_stays.get(stayId);
  if (!existing) throw new Error('Séjour introuvable.');
  if (dateRestitution < existing.date_entree) {
    throw new Error("La date de restitution ne peut pas précéder la date d'entrée.");
  }
  const patch: Partial<AnimalStayRecord> = {
    statut_sejour: 'restitue',
    date_restitution: dateRestitution,
    notes: note ? [existing.notes, note].filter(Boolean).join(' • ') : existing.notes,
    date_modification: new Date().toISOString()
  };
  await db.animal_stays.update(stayId, patch);
  return { ...existing, ...patch };
};

export const recordOwnerSettlementAtomic = async (input: {
  settlementId?: string;
  proprietaireNom: string;
  dateReglement: string;
  typeOperation: OwnerSettlementRecord['type_operation'];
  montantDzd: number;
  description: string;
}): Promise<OwnerSettlementRecord> => {
  if (!input.proprietaireNom.trim()) throw new Error('Nom du propriétaire obligatoire.');
  if (!Number.isFinite(input.montantDzd) || input.montantDzd < 0) {
    throw new Error('Le montant doit être positif ou nul.');
  }
  const rec: OwnerSettlementRecord = {
    id: input.settlementId || `settle-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    proprietaire_nom: input.proprietaireNom.trim(),
    date_reglement: input.dateReglement,
    type_operation: input.typeOperation,
    montant_dzd: round2(input.montantDzd),
    description: input.description.trim(),
    date_creation: new Date().toISOString()
  };
  await db.owner_settlements.put(rec);
  return rec;
};

export interface OwnerAccountStatement {
  proprietaireNom: string;
  periodStart?: string;
  periodEnd?: string;
  activeStaysCount: number;
  restitutedStaysCount: number;
  totalFeedQuantityKg: number;
  totalFeedCostDzd: number;
  hasUnknownFeedCost: boolean;
  totalAgreedFeesDzd: number;
  totalPaidCashDzd: number;
  totalPaidInKindDzd: number;
  totalPaidDzd: number;
  soldeDuDzd: number; // (aliments + frais convenus) - règlements
  allocations: BoardingAllocationRecord[];
  settlements: OwnerSettlementRecord[];
}

export const computeOwnerAccountStatement = (params: {
  proprietaireNom: string;
  stays: AnimalStayRecord[];
  allocations: BoardingAllocationRecord[];
  settlements: OwnerSettlementRecord[];
  periodStart?: string;
  periodEnd?: string;
}): OwnerAccountStatement => {
  const { proprietaireNom, stays, allocations, settlements, periodStart, periodEnd } = params;
  const normOwner = proprietaireNom.trim().toLowerCase();

  const inPeriod = (ymd: string) => {
    const clean = ymd.slice(0, 10);
    if (periodStart && clean < periodStart) return false;
    if (periodEnd && clean > periodEnd) return false;
    return true;
  };

  const ownerStays = stays.filter(s => s.proprietaire_nom.trim().toLowerCase() === normOwner);
  const ownerAllocs = allocations.filter(
    a =>
      !a.est_annulee &&
      a.proprietaire_nom.trim().toLowerCase() === normOwner &&
      inPeriod(a.date_imputation)
  );
  const ownerSettlements = settlements.filter(
    s =>
      s.proprietaire_nom.trim().toLowerCase() === normOwner &&
      inPeriod(s.date_reglement)
  );

  let totalFeedQuantityKg = 0;
  let totalFeedCostDzd = 0;
  let hasUnknownFeedCost = false;

  for (const a of ownerAllocs) {
    totalFeedQuantityKg = round3(totalFeedQuantityKg + (a.quantite_kg_equiv ?? a.quantite));
    if (a.cout_fige_dzd !== undefined) {
      totalFeedCostDzd = round2(totalFeedCostDzd + a.cout_fige_dzd);
    } else {
      hasUnknownFeedCost = true;
    }
  }

  let totalAgreedFeesDzd = 0;
  let totalPaidCashDzd = 0;
  let totalPaidInKindDzd = 0;

  for (const s of ownerSettlements) {
    if (s.type_operation === 'frais_convenus') totalAgreedFeesDzd = round2(totalAgreedFeesDzd + s.montant_dzd);
    else if (s.type_operation === 'reglement_argent') totalPaidCashDzd = round2(totalPaidCashDzd + s.montant_dzd);
    else if (s.type_operation === 'reglement_nature') totalPaidInKindDzd = round2(totalPaidInKindDzd + s.montant_dzd);
  }

  const totalPaidDzd = round2(totalPaidCashDzd + totalPaidInKindDzd);
  const soldeDuDzd = round2(totalFeedCostDzd + totalAgreedFeesDzd - totalPaidDzd);

  return {
    proprietaireNom,
    periodStart,
    periodEnd,
    activeStaysCount: ownerStays.filter(s => s.statut_sejour === 'present').length,
    restitutedStaysCount: ownerStays.filter(s => s.statut_sejour === 'restitue').length,
    totalFeedQuantityKg,
    totalFeedCostDzd,
    hasUnknownFeedCost,
    totalAgreedFeesDzd,
    totalPaidCashDzd,
    totalPaidInKindDzd,
    totalPaidDzd,
    soldeDuDzd,
    allocations: ownerAllocs,
    settlements: ownerSettlements
  };
};
