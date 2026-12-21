// src/stock/dailyMealProgram.ts
import type {
  Animal,
  AnimalStayRecord,
  FeedProductRecord,
  FeedStockBatchRecord,
  FeedUnit
} from '../db';
import { diffDaysYmd } from '../utils/gestation';
import { getAnimalDisplayTag } from '../utils/earTag';

export type DailyMealPeriod = 'matin' | 'soir';
export type DailyMealFeedKind = 'fourrage' | 'concentre';
export type DailyMealGroupKind = 'sans_allaitement' | 'allaitantes' | 'tout_troupeau' | 'lot';
export type DailyMealQtyMode = 'fixe' | 'g_par_tete';

export interface DailyMealSlotConfig {
  id: string;
  periode: DailyMealPeriod;
  feedKind: DailyMealFeedKind;
  groupKind: DailyMealGroupKind;
  lotId?: number;
  titre?: string;
  isCustom?: boolean;
  heure: string; // HH:MM
  productHint: 'paille' | 'luzerne' | 'concentre';
  productId?: string; // Choix explicite de l'utilisateur
  qtyMode: DailyMealQtyMode;
  qtyValue: number; // Si 'fixe': en qtyUnit ; si 'g_par_tete': grammes par tête (ex: 400)
  qtyUnit: FeedUnit; // Unité de saisie quand qtyMode === 'fixe'
  actif: boolean;
}

const STORAGE_KEY = 'doula_daily_meal_program_v1';

export const DEFAULT_DAILY_MEAL_SLOTS: DailyMealSlotConfig[] = [
  // MATIN (4 repas : 1. Fourrage puis 2. Concentré 30 min après)
  {
    id: 'matin-autres-fourrage',
    periode: 'matin',
    feedKind: 'fourrage',
    groupKind: 'sans_allaitement',
    heure: '07:30',
    productHint: 'paille',
    qtyMode: 'fixe',
    qtyValue: 0.333,
    qtyUnit: 'botte',
    actif: true
  },
  {
    id: 'matin-allaitantes-fourrage',
    periode: 'matin',
    feedKind: 'fourrage',
    groupKind: 'allaitantes',
    heure: '07:30',
    productHint: 'luzerne',
    qtyMode: 'fixe',
    qtyValue: 0.167,
    qtyUnit: 'botte',
    actif: true
  },
  {
    id: 'matin-autres-concentre',
    periode: 'matin',
    feedKind: 'concentre',
    groupKind: 'sans_allaitement',
    heure: '08:00',
    productHint: 'concentre',
    qtyMode: 'g_par_tete',
    qtyValue: 400,
    qtyUnit: 'kg',
    actif: true
  },
  {
    id: 'matin-allaitantes-concentre',
    periode: 'matin',
    feedKind: 'concentre',
    groupKind: 'allaitantes',
    heure: '08:00',
    productHint: 'concentre',
    qtyMode: 'g_par_tete',
    qtyValue: 400,
    qtyUnit: 'kg',
    actif: true
  },
  // APRÈS-MIDI / SOIR (4 repas : 1. Fourrage puis 2. Concentré 30 min après)
  {
    id: 'soir-autres-fourrage',
    periode: 'soir',
    feedKind: 'fourrage',
    groupKind: 'sans_allaitement',
    heure: '16:30',
    productHint: 'paille',
    qtyMode: 'fixe',
    qtyValue: 0.333,
    qtyUnit: 'botte',
    actif: true
  },
  {
    id: 'soir-allaitantes-fourrage',
    periode: 'soir',
    feedKind: 'fourrage',
    groupKind: 'allaitantes',
    heure: '16:30',
    productHint: 'luzerne',
    qtyMode: 'fixe',
    qtyValue: 0.167,
    qtyUnit: 'botte',
    actif: true
  },
  {
    id: 'soir-autres-concentre',
    periode: 'soir',
    feedKind: 'concentre',
    groupKind: 'sans_allaitement',
    heure: '17:00',
    productHint: 'concentre',
    qtyMode: 'g_par_tete',
    qtyValue: 400,
    qtyUnit: 'kg',
    actif: true
  },
  {
    id: 'soir-allaitantes-concentre',
    periode: 'soir',
    feedKind: 'concentre',
    groupKind: 'allaitantes',
    heure: '17:00',
    productHint: 'concentre',
    qtyMode: 'g_par_tete',
    qtyValue: 400,
    qtyUnit: 'kg',
    actif: true
  }
];

export const loadDailyMealProgram = (): DailyMealSlotConfig[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULT_DAILY_MEAL_SLOTS.map(s => ({ ...s }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return DEFAULT_DAILY_MEAL_SLOTS.map(s => ({ ...s }));
    }
    return parsed.filter(
      (item): item is DailyMealSlotConfig => Boolean(item && typeof item.id === 'string')
    );
  } catch {
    return DEFAULT_DAILY_MEAL_SLOTS.map(s => ({ ...s }));
  }
};

export const resetDailyMealProgram = (): DailyMealSlotConfig[] => {
  const defaults = DEFAULT_DAILY_MEAL_SLOTS.map(s => ({ ...s }));
  saveDailyMealProgram(defaults);
  return defaults;
};

export const inferFeedKindFromProduct = (
  product?: FeedProductRecord
): DailyMealFeedKind => {
  if (!product) return 'fourrage';
  if (
    product.categorie === 'fourrage' ||
    product.categorie === 'paille' ||
    product.categorie === 'foin' ||
    product.categorie === 'luzerne_seche' ||
    product.unite_base === 'botte'
  ) {
    return 'fourrage';
  }
  return 'concentre';
};

export const saveDailyMealProgram = (slots: DailyMealSlotConfig[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // ignore storage quota errors
  }
};

export interface DailyMealFlockGroups {
  eligiblePresent: Animal[];
  allAdultOrOlder: Animal[];
  youngLambsUnder30: Animal[];
  lactatingEwes: Animal[];
  nonLactatingFlock: Animal[];
  isLactatingEwe: (a: Animal) => boolean;
  isUnder30DaysLamb: (a: Animal) => boolean;
}

/**
 * Classe le troupeau présent à `dateYmd` pour les distributions quotidiennes :
 * - Exclut décédés, mort-nés, vendus, restitués, et animaux en quarantaine.
 * - Exclut du calcul les agneaux nés à la ferme de moins de 30 jours (allaitement uniquement).
 *   (Un animal acheté ou en prêt/pension n'est jamais considéré comme nourrisson < 30j.)
 * - Détecte automatiquement les brebis allaitantes ayant au moins 1 agneau VIVANT non sevré (<= 120 j).
 *   Si l'agneau décède ou est sevré, la brebis bascule automatiquement dans `nonLactatingFlock`.
 */
export const computeDailyMealGroups = (
  animals: Animal[],
  stays: AnimalStayRecord[],
  dateYmd: string
): DailyMealFlockGroups => {
  const living = animals.filter(
    a => a.statut !== 'decede' && !a.est_mort_ne && a.statut !== 'vendu'
  );

  const eligiblePresent = living.filter(a => {
    const visits = stays.filter(s => s.animal_id === a.id);
    if (visits.length > 0) {
      return visits.some(
        s => s.date_entree <= dateYmd && (!s.date_restitution || dateYmd < s.date_restitution)
      );
    }
    return a.statut !== 'restitue';
  });

  const isUnder30DaysLamb = (a: Animal): boolean => {
    if (a.origine !== 'naissance') return false;
    const birthRef = a.date_naissance || a.date_arrivee;
    if (!birthRef) return false;
    const age = diffDaysYmd(birthRef.slice(0, 10), dateYmd);
    return Number.isFinite(age) && age >= 0 && age < 30;
  };

  const lactatingMotherKeys = new Set<string>();
  for (const lamb of living) {
    if (lamb.statut === 'restitue') continue;
    if (lamb.origine !== 'naissance' && !lamb.id_mere && !lamb.id_mere_adoptive) continue;
    if (lamb.date_sevrage && lamb.date_sevrage.slice(0, 10) <= dateYmd) continue;
    const bRef = lamb.date_naissance || (lamb.origine === 'naissance' ? lamb.date_arrivee : undefined);
    if (!bRef) continue;
    const ageDays = diffDaysYmd(bRef.slice(0, 10), dateYmd);
    if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays > 120) continue;
    if (lamb.mode_allaitement === 'artificiel') continue;
    if (lamb.mode_allaitement === 'naturel_adoptive') {
      if (lamb.id_mere_adoptive) lactatingMotherKeys.add(lamb.id_mere_adoptive);
    } else if (lamb.id_mere) {
      lactatingMotherKeys.add(lamb.id_mere);
    }
  }

  const isLactatingEwe = (a: Animal): boolean =>
    a.sexe === 'femelle' &&
    (lactatingMotherKeys.has(a.id) || lactatingMotherKeys.has(getAnimalDisplayTag(a)));

  const nonQuarantine = eligiblePresent.filter(a => a.etat_sante !== 'quarantaine');
  const youngLambsUnder30 = nonQuarantine.filter(isUnder30DaysLamb);
  const allAdultOrOlder = nonQuarantine.filter(a => !isUnder30DaysLamb(a));
  const lactatingEwes = allAdultOrOlder.filter(isLactatingEwe);
  const nonLactatingFlock = allAdultOrOlder.filter(a => !isLactatingEwe(a));

  return {
    eligiblePresent,
    allAdultOrOlder,
    youngLambsUnder30,
    lactatingEwes,
    nonLactatingFlock,
    isLactatingEwe,
    isUnder30DaysLamb
  };
};

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const getProductStockBalance = (
  productId: string,
  batches: FeedStockBatchRecord[]
): number =>
  Math.round(
    batches
      .filter(b => b.product_id === productId && b.statut === 'actif' && b.quantite_restante > 0)
      .reduce((s, b) => s + b.quantite_restante, 0) * 1000
  ) / 1000;

/**
 * Trouve le produit en stock correspondant à un créneau du programme des 8 repas.
 */
export const resolveProductForMealSlot = (
  slot: DailyMealSlotConfig,
  products: FeedProductRecord[],
  batches: FeedStockBatchRecord[]
): FeedProductRecord | undefined => {
  if (slot.productId) {
    const explicit = products.find(p => p.id === slot.productId && !p.archive);
    if (explicit) return explicit;
  }

  const active = products.filter(p => !p.archive);
  const stocked = active.filter(p => getProductStockBalance(p.id, batches) > 0);
  const pool = stocked.length > 0 ? stocked : active;

  if (slot.productHint === 'paille') {
    return (
      pool.find(p => norm(p.nom).includes('paille')) ||
      active.find(p => norm(p.nom).includes('paille'))
    );
  }
  if (slot.productHint === 'luzerne') {
    return (
      pool.find(p => norm(p.nom).includes('luzerne')) ||
      active.find(p => norm(p.nom).includes('luzerne'))
    );
  }
  // Concentré : priorité au mélange semi-prêt / mélange prêt en stock, sinon concentré en stock
  return (
    pool.find(p => norm(p.nom).includes('semi')) ||
    pool.find(p => p.categorie === 'melange_pret') ||
    pool.find(p => p.categorie === 'concentre') ||
    active.find(p => p.categorie === 'melange_pret' || p.categorie === 'concentre')
  );
};

/**
 * Calcule la quantité à débiter (dans l'unité de base du produit) et un libellé lisible.
 */
export const computeSlotPlannedQuantity = (
  slot: DailyMealSlotConfig,
  headcount: number,
  product?: FeedProductRecord
): { qtyInBaseUnit: number; displayText: string } => {
  const baseUnit = product?.unite_base || slot.qtyUnit;

  if (slot.qtyMode === 'g_par_tete') {
    const totalKg = Math.round(((slot.qtyValue * headcount) / 1000) * 1000) / 1000;
    const qtyInBaseUnit =
      baseUnit === 'quintal' ? Math.round((totalKg / 100) * 10000) / 10000 : totalKg;
    return {
      qtyInBaseUnit,
      displayText: `${totalKg} kg (${slot.qtyValue} g × ${headcount} tête${headcount > 1 ? 's' : ''})`
    };
  }

  // Mode quantité fixe
  let qtyInBaseUnit = slot.qtyValue;
  if (baseUnit === 'quintal' && slot.qtyUnit === 'kg') {
    qtyInBaseUnit = Math.round((slot.qtyValue / 100) * 10000) / 10000;
  } else if (baseUnit === 'kg' && slot.qtyUnit === 'quintal') {
    qtyInBaseUnit = Math.round(slot.qtyValue * 100 * 1000) / 1000;
  }
  const displayQty =
    slot.qtyUnit === 'botte' && Math.abs(slot.qtyValue - 0.333) < 0.005
      ? '1/3 botte (0,33)'
      : slot.qtyUnit === 'botte' && Math.abs(slot.qtyValue - 0.167) < 0.005
      ? '1/6 botte (0,17)'
      : `${slot.qtyValue} ${slot.qtyUnit}`;
  return {
    qtyInBaseUnit: Math.round(qtyInBaseUnit * 10000) / 10000,
    displayText: displayQty
  };
};

export const getMealMovementIdForDate = (dateYmd: string, slotId: string): string =>
  `meal-${dateYmd}-${slotId}`;
