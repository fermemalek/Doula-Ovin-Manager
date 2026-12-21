// src/stock/feedStockEngine.ts
import {
  db,
  type BoardingAllocationRecord,
  type FeedBatchConsumptionSlice,
  type FeedProductRecord,
  type FeedStockBatchRecord,
  type FeedStockMovementRecord,
  type FeedUnit
} from '../db';
import { addDaysYmd, diffDaysYmd, getTodayLocalYmd } from '../utils/gestation';

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const normalizeFeedName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const ARABIC_FEED_MAP: Array<[string, string]> = [
  ['son de ble', 'النخالة'],
  ['melange pret', 'خلطة جاهزة'],
  ['luzerne seche', 'الفصة الجافة'],
  ['luzerne', 'الفصة'],
  ['paille', 'التبن'],
  ['foin', 'القرط'],
  ['orge', 'الشعير'],
  ['mais', 'الذرة'],
  ['soja', 'الصويا'],
  ['ble', 'القمح'],
  ['son', 'النخالة'],
  ['avoine', 'الشوفان'],
  ['tchicha', 'الدشيشة'],
  ['dchicha', 'الدشيشة'],
  ['feverole', 'الفول'],
  ['feve', 'الفول'],
  ['tourteau', 'كسبة'],
  ['bicarbonate', 'بيكربونات الصوديوم'],
  ['calcaire', 'الكلس'],
  ['cmv', 'مكمل معدني وفيتامينات'],
  ['sel', 'الملح'],
  ['levure', 'الخميرة'],
  ['mycotoxine', 'مضاد السموم الفطرية'],
  ['acide organique', 'حمض عضوي']
];

/**
 * Suggère automatiquement le nom arabe d'un aliment courant à partir de son nom français.
 */
export const suggestArabicFeedName = (nom: string): string => {
  const norm = normalizeFeedName(nom);
  if (!norm) return '';
  for (const [key, ar] of ARABIC_FEED_MAP) {
    if (norm === key || norm.includes(key)) return ar;
  }
  return '';
};

const CORE_FEED_PRODUCTS: Array<
  Omit<FeedProductRecord, 'date_creation' | 'date_modification'>
> = [
  {
    id: 'FEED-BASE-PAILLE',
    nom: 'Paille',
    nom_ar: 'التبن',
    categorie: 'fourrage',
    unite_base: 'botte',
    composition_connue: 'inconnue',
    seuil_alerte_jours: 7
  },
  {
    id: 'FEED-BASE-FOIN',
    nom: 'Foin',
    nom_ar: 'القرط',
    categorie: 'fourrage',
    unite_base: 'botte',
    composition_connue: 'inconnue',
    seuil_alerte_jours: 7
  },
  {
    id: 'FEED-BASE-LUZERNE',
    nom: 'Luzerne sèche',
    nom_ar: 'الفصة الجافة',
    categorie: 'fourrage',
    unite_base: 'botte',
    composition_connue: 'inconnue',
    seuil_alerte_jours: 7
  },
  {
    id: 'FEED-BASE-MELANGE-PRET',
    nom: 'Mélange prêt',
    nom_ar: 'خلطة جاهزة',
    categorie: 'melange_pret',
    unite_base: 'kg',
    composition_connue: 'inconnue',
    seuil_alerte_jours: 7
  }
];

/**
 * Synchronise automatiquement dans `feed_products` (sans doublon et sans écraser les fiches existantes) :
 * 1. Les 4 aliments de base (Paille, Foin, Luzerne sèche, Mélange prêt) avec leur nom arabe.
 * 2. Toutes les matières premières de la Bibliothèque d'ingrédients (`db.ingredients`), avec nom arabe automatique.
 * Ne modifie jamais `db.ingredients` ni `db.formulas`, et n'invente aucune composition pour `tchicha` / `Mélange prêt`.
 */
export const ensureDefaultAndIngredientFeedProducts = async (): Promise<void> => {
  const [existingProducts, ingredients] = await Promise.all([
    db.feed_products.toArray(),
    db.ingredients.toArray()
  ]);

  const existingNames = new Set(existingProducts.map(p => normalizeFeedName(p.nom)));
  const nowIso = new Date().toISOString();
  const toAdd: FeedProductRecord[] = [];

  for (const base of CORE_FEED_PRODUCTS) {
    const norm = normalizeFeedName(base.nom);
    if (!existingNames.has(norm)) {
      existingNames.add(norm);
      toAdd.push({
        ...base,
        date_creation: nowIso,
        date_modification: nowIso
      });
    }
  }

  for (const ing of ingredients) {
    const rawName = (ing.nom || '').trim();
    if (!rawName) continue;
    const norm = normalizeFeedName(rawName);
    if (existingNames.has(norm)) continue;
    existingNames.add(norm);

    const isMineralOrAdditive =
      norm.includes('calcaire') ||
      norm.includes('bicarbonate') ||
      norm.includes('cmv') ||
      norm === 'sel' ||
      norm.includes('levure') ||
      norm.includes('mycotoxine') ||
      norm.includes('acide');
    const isForage =
      norm.includes('paille') || norm.includes('foin') || norm.includes('luzerne');
    const isTchicha = norm.includes('tchicha') || norm.includes('dchicha');

    const slug = norm.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase().slice(0, 20);
    toAdd.push({
      id: `FEED-ING-${ing.id ?? slug}-${slug}`.slice(0, 40),
      nom: rawName,
      nom_ar: suggestArabicFeedName(rawName) || undefined,
      categorie: isForage ? 'fourrage' : isMineralOrAdditive ? 'autre' : 'concentre',
      unite_base: isForage ? 'botte' : 'kg',
      composition_connue: isTchicha ? 'inconnue' : 'partielle',
      seuil_alerte_jours: 7,
      date_creation: nowIso,
      date_modification: nowIso
    });
  }

  if (toAdd.length > 0) {
    await db.feed_products.bulkPut(toAdd);
  }
};

export const saveFeedProductAtomic = async (
  product: Omit<FeedProductRecord, 'date_creation' | 'date_modification'> & {
    date_creation?: string;
    date_modification?: string;
  }
): Promise<FeedProductRecord> => {
  if (!product.id.trim() || !product.nom.trim()) {
    throw new Error('Identifiant et nom du produit alimentaire obligatoires.');
  }
  const nowIso = new Date().toISOString();
  const existing = await db.feed_products.get(product.id.trim().toUpperCase());
  const rec: FeedProductRecord = {
    ...product,
    id: product.id.trim().toUpperCase(),
    seuil_alerte_jours: product.seuil_alerte_jours ?? 7,
    date_creation: existing?.date_creation || product.date_creation || nowIso,
    date_modification: nowIso
  };
  await db.feed_products.put(rec);
  return rec;
};

export interface RecordFeedEntryInput {
  batchId?: string;
  productId: string;
  typeEntree: 'achat' | 'emprunt' | 'inventaire_initial' | 'correction';
  dateEntree: string; // YYYY-MM-DD
  fournisseur?: string;
  quantite: number; // Fractions de botte acceptées (ex: 2.5)
  poidsParBotteKg?: number;
  poidsBotteEstime?: boolean;
  prixUnitaireDzd?: number; // Par kg ou par botte (undefined = à renseigner)
  prixTotalDzd?: number; // Alternatif : calcule prixUnitaireDzd automatiquement
  justificatif?: string;
  motifCorrection?: string;
  remplacerLotsAnterieursParInventaire?: boolean; // Évite de cumuler solde physique + achats déjà inclus
  auteur?: string;
}

/**
 * Enregistre un achat, un inventaire initial daté ou une correction motivée dans une transaction atomique.
 * - Conserve le prix payé par lot séparément du prix de remplacement actuel.
 * - Évite de cumuler un solde physique d'inventaire et les achats déjà inclus dans ce solde.
 */
export const recordFeedEntryAtomic = async (
  input: RecordFeedEntryInput
): Promise<{ batch: FeedStockBatchRecord; movement: FeedStockMovementRecord }> => {
  if (!Number.isFinite(input.quantite) || input.quantite <= 0) {
    throw new Error('La quantité doit être strictement positive.');
  }
  if (input.typeEntree === 'correction' && !input.motifCorrection?.trim()) {
    throw new Error('Une correction de stock nécessite un motif obligatoire.');
  }
  if (input.typeEntree === 'emprunt' && !input.fournisseur?.trim()) {
    throw new Error('Indiquez chez qui vous avez emprunté (nom du voisin / prêteur).');
  }

  const batchId =
    input.batchId ||
    `fbatch-${input.dateEntree}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [db.feed_products, db.feed_stock_batches, db.feed_stock_movements],
    async () => {
      const product = await db.feed_products.get(input.productId);
      if (!product) throw new Error('Produit alimentaire introuvable.');

      let unitPrice = input.prixUnitaireDzd;
      let totalPrice = input.prixTotalDzd;
      if (unitPrice !== undefined && totalPrice === undefined) {
        totalPrice = round2(unitPrice * input.quantite);
      } else if (totalPrice !== undefined && unitPrice === undefined) {
        unitPrice = round2(totalPrice / input.quantite);
      }

      // Si inventaire initial physique : marquer les lots antérieurs comme déjà inclus dans ce solde (0 double comptage)
      if (
        input.typeEntree === 'inventaire_initial' &&
        input.remplacerLotsAnterieursParInventaire !== false
      ) {
        const priorBatches = await db.feed_stock_batches
          .where('product_id')
          .equals(product.id)
          .filter(b => b.statut === 'actif' && b.date_entree <= input.dateEntree)
          .toArray();
        for (const pb of priorBatches) {
          await db.feed_stock_batches.update(pb.id, {
            quantite_restante: 0,
            statut: 'inclus_inventaire',
            inclus_dans_inventaire_id: batchId
          });
        }
      }

      const batch: FeedStockBatchRecord = {
        id: batchId,
        product_id: product.id,
        type_entree: input.typeEntree,
        date_entree: input.dateEntree,
        fournisseur: input.fournisseur?.trim() || undefined,
        quantite_initiale: round3(input.quantite),
        quantite_restante: round3(input.quantite),
        unite: product.unite_base,
        poids_par_botte_kg: input.poidsParBotteKg,
        poids_botte_estime: input.poidsBotteEstime,
        prix_unitaire_dzd: unitPrice,
        prix_total_dzd: totalPrice,
        justificatif: input.justificatif?.trim() || undefined,
        motif_correction: input.motifCorrection?.trim() || undefined,
        emprunt_rendu: input.typeEntree === 'emprunt' ? false : undefined,
        statut: 'actif',
        date_creation: nowIso
      };

      const movement: FeedStockMovementRecord = {
        id: `mov-in-${batchId}`,
        product_id: product.id,
        type_mouvement:
          input.typeEntree === 'inventaire_initial'
            ? 'inventaire'
            : input.typeEntree === 'correction'
            ? 'correction'
            : 'entree',
        date_mouvement: input.dateEntree,
        quantite: round3(input.quantite),
        quantite_kg_equiv:
          product.unite_base === 'kg'
            ? round3(input.quantite)
            : product.unite_base === 'quintal'
            ? round3(input.quantite * 100)
            : input.poidsParBotteKg
            ? round3(input.quantite * input.poidsParBotteKg)
            : undefined,
        unite: product.unite_base,
        cout_total_dzd: totalPrice,
        cout_inconnu: totalPrice === undefined,
        auteur: input.auteur?.trim() || undefined,
        motif: input.motifCorrection?.trim() || input.fournisseur?.trim() || undefined,
        date_creation: nowIso
      };

      await db.feed_stock_batches.add(batch);
      await db.feed_stock_movements.add(movement);

      return { batch, movement };
    }
  );
};

/**
 * Modifie un achat ou un emprunt existant de manière atomique et sécurisée :
 * - Recalcule la quantité restante sans jamais passer sous la quantité déjà consommée.
 * - Met à jour le mouvement d'entrée associé (`mov-in-${batchId}`).
 */
export const updateFeedBatchAtomic = async (
  batchId: string,
  patch: {
    productId?: string;
    typeEntree?: 'achat' | 'emprunt';
    dateEntree?: string;
    quantiteInitiale?: number;
    fournisseur?: string;
    poidsParBotteKg?: number;
    poidsBotteEstime?: boolean;
    prixUnitaireDzd?: number;
    prixTotalDzd?: number;
    clearPrice?: boolean;
    justificatif?: string;
  }
): Promise<FeedStockBatchRecord> => {
  return db.transaction(
    'rw',
    [db.feed_products, db.feed_stock_batches, db.feed_stock_movements],
    async () => {
      const existing = await db.feed_stock_batches.get(batchId);
      if (!existing) throw new Error('Achat / lot introuvable.');

      const consumed = round3(Math.max(0, existing.quantite_initiale - existing.quantite_restante));
      let nextProductId = existing.product_id;
      let nextUnite = existing.unite;
      if (patch.productId && patch.productId !== existing.product_id) {
        if (consumed > 1e-6) {
          throw new Error(
            'Impossible de changer le produit : une partie de ce lot a déjà été consommée.'
          );
        }
        const nextProd = await db.feed_products.get(patch.productId);
        if (!nextProd) throw new Error('Nouveau produit alimentaire introuvable.');
        nextProductId = nextProd.id;
        nextUnite = nextProd.unite_base;
      }

      const nextType = patch.typeEntree ?? existing.type_entree;
      const nextDate = patch.dateEntree?.trim() || existing.date_entree;
      const nextSupplier =
        patch.fournisseur !== undefined ? patch.fournisseur.trim() || undefined : existing.fournisseur;
      if (nextType === 'emprunt' && !nextSupplier) {
        throw new Error('Indiquez le nom du voisin pour un emprunt.');
      }

      const nextInit =
        patch.quantiteInitiale !== undefined ? round3(patch.quantiteInitiale) : existing.quantite_initiale;
      if (!Number.isFinite(nextInit) || nextInit <= 0) {
        throw new Error('La quantité doit être strictement positive.');
      }
      if (nextInit + 1e-6 < consumed) {
        throw new Error(
          `Impossible de descendre sous ${consumed} ${nextUnite} (quantité déjà sortie de ce lot).`
        );
      }
      const nextRemaining = round3(Math.max(0, nextInit - consumed));

      let nextUnitPrice: number | undefined;
      let nextTotalPrice: number | undefined;
      if (patch.clearPrice) {
        nextUnitPrice = undefined;
        nextTotalPrice = undefined;
      } else {
        nextUnitPrice =
          patch.prixUnitaireDzd !== undefined
            ? patch.prixUnitaireDzd
            : existing.prix_unitaire_dzd;
        nextTotalPrice =
          patch.prixTotalDzd !== undefined
            ? patch.prixTotalDzd
            : undefined;
        if (patch.prixUnitaireDzd !== undefined && patch.prixTotalDzd === undefined) {
          nextTotalPrice = round2(patch.prixUnitaireDzd * nextInit);
        } else if (patch.prixTotalDzd !== undefined && patch.prixUnitaireDzd === undefined) {
          nextUnitPrice = round2(patch.prixTotalDzd / nextInit);
        } else if (nextUnitPrice !== undefined) {
          nextTotalPrice = round2(nextUnitPrice * nextInit);
        }
      }

      const nextBaleKg =
        nextUnite !== 'botte'
          ? undefined
          : patch.poidsParBotteKg !== undefined
          ? patch.poidsParBotteKg
          : existing.poids_par_botte_kg;
      const nextBaleEst =
        nextUnite !== 'botte'
          ? undefined
          : patch.poidsBotteEstime !== undefined
          ? patch.poidsBotteEstime
          : existing.poids_botte_estime;
      const nextJustif =
        patch.justificatif !== undefined
          ? patch.justificatif.trim() || undefined
          : existing.justificatif;

      const updated: FeedStockBatchRecord = {
        ...existing,
        product_id: nextProductId,
        unite: nextUnite,
        type_entree: nextType,
        date_entree: nextDate,
        fournisseur: nextSupplier,
        quantite_initiale: nextInit,
        quantite_restante: nextRemaining,
        poids_par_botte_kg: nextBaleKg,
        poids_botte_estime: nextBaleEst,
        prix_unitaire_dzd: nextUnitPrice,
        prix_total_dzd: nextTotalPrice,
        justificatif: nextJustif,
        emprunt_rendu: nextType === 'emprunt' ? Boolean(existing.emprunt_rendu) : undefined,
        statut: nextRemaining <= 0 ? 'epuise' : 'actif'
      };

      await db.feed_stock_batches.put(updated);

      const linkedMov = await db.feed_stock_movements.get(`mov-in-${batchId}`);
      if (linkedMov) {
        await db.feed_stock_movements.update(linkedMov.id, {
          product_id: nextProductId,
          unite: nextUnite,
          date_mouvement: nextDate,
          quantite: nextInit,
          quantite_kg_equiv:
            nextUnite === 'kg'
              ? nextInit
              : nextUnite === 'quintal'
              ? round3(nextInit * 100)
              : nextBaleKg
              ? round3(nextInit * nextBaleKg)
              : undefined,
          cout_total_dzd: nextTotalPrice,
          cout_inconnu: nextTotalPrice === undefined,
          motif: nextJustif || nextSupplier || undefined
        });
      }

      return updated;
    }
  );
};

/**
 * Supprime un achat/lot uniquement s'il n'a pas encore été consommé par une sortie.
 */
export const deleteUnusedFeedBatchAtomic = async (batchId: string): Promise<void> => {
  await db.transaction('rw', [db.feed_stock_batches, db.feed_stock_movements], async () => {
    const existing = await db.feed_stock_batches.get(batchId);
    if (!existing) throw new Error('Achat / lot introuvable.');
    const consumed = round3(Math.max(0, existing.quantite_initiale - existing.quantite_restante));
    if (consumed > 1e-6) {
      throw new Error(
        `Impossible de supprimer ce lot : ${consumed} ${existing.unite} ont déjà été consommés.`
      );
    }
    await db.feed_stock_batches.delete(batchId);
    await db.feed_stock_movements.delete(`mov-in-${batchId}`);
  });
};

/**
 * Marque un emprunt alimentaire chez un voisin comme rendu (sans effacer l'historique).
 */
export const markFeedLoanReturnedAtomic = async (
  batchId: string,
  dateRendu: string = getTodayLocalYmd()
): Promise<FeedStockBatchRecord> => {
  return db.transaction('rw', [db.feed_stock_batches], async () => {
    const batch = await db.feed_stock_batches.get(batchId);
    if (!batch) throw new Error('Emprunt introuvable.');
    await db.feed_stock_batches.update(batchId, {
      emprunt_rendu: true,
      date_remboursement_emprunt: dateRendu
    });
    return {
      ...batch,
      emprunt_rendu: true,
      date_remboursement_emprunt: dateRendu
    };
  });
};

/**
 * Réactive un lot précédemment masqué par un « Inventaire initial » (`statut === 'inclus_inventaire'`)
 * afin qu'il se cumule à nouveau dans le stock disponible.
 */
export const reactivateReplacedBatchAtomic = async (
  batchId: string
): Promise<FeedStockBatchRecord> => {
  return db.transaction('rw', [db.feed_stock_batches], async () => {
    const batch = await db.feed_stock_batches.get(batchId);
    if (!batch) throw new Error('Lot introuvable.');
    if (batch.statut !== 'inclus_inventaire') {
      return batch;
    }
    const restoredQty = round3(batch.quantite_initiale);
    await db.feed_stock_batches.update(batchId, {
      statut: 'actif',
      quantite_restante: restoredQty,
      inclus_dans_inventaire_id: undefined
    });
    return {
      ...batch,
      statut: 'actif',
      quantite_restante: restoredQty,
      inclus_dans_inventaire_id: undefined
    };
  });
};

export interface IndividualShareInput {
  animalId: string;
  quantite: number;
}

export interface RecordFeedOutflowInput {
  movementId?: string; // Clé d'idempotence anti double-clic / hors ligne
  productId: string;
  dateMouvement: string; // YYYY-MM-DD
  quantite: number;
  groupeLabel?: string;
  lotId?: number;
  beneficiaireAnimalIds: string[]; // Animaux effectivement servis
  individualShares?: IndividualShareInput[]; // Si renseigné => mode 'mesuree', sinon ration égale ('estimee')
  auteur?: string;
  motif?: string;
}

/**
 * Confirmation unique de sortie manuelle d'aliment :
 * - Débite le stock réel en FIFO dans UNE SEULE transaction Dexie
 * - Bloque doublons (idempotence) et stock insuffisant
 * - Inscrit les parts figées des animaux en pension facturable dans la MÊME transaction
 * - Ne facture JAMAIS un prêt gratuit ni un animal déjà restitué
 */
export const recordFeedOutflowAtomic = async (
  input: RecordFeedOutflowInput
): Promise<{
  movement: FeedStockMovementRecord;
  allocationsCreated: BoardingAllocationRecord[];
  remainingStock: number;
  alreadyExists: boolean;
}> => {
  if (!Number.isFinite(input.quantite) || input.quantite <= 0) {
    throw new Error('La quantité distribuée doit être strictement positive.');
  }
  const uniqueBeneficiaries = Array.from(new Set((input.beneficiaireAnimalIds || []).filter(Boolean)));
  const movementId =
    input.movementId ||
    `mov-out-${input.dateMouvement}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [
      db.feed_products,
      db.feed_stock_batches,
      db.feed_stock_movements,
      db.animals,
      db.animal_stays,
      db.boarding_allocations
    ],
    async () => {
      const existing = await db.feed_stock_movements.get(movementId);
      if (existing) {
        const activeBatches = await db.feed_stock_batches
          .where('product_id')
          .equals(input.productId)
          .filter(b => b.statut === 'actif')
          .toArray();
        const rem = round3(activeBatches.reduce((s, b) => s + b.quantite_restante, 0));
        return {
          movement: existing,
          allocationsCreated: [],
          remainingStock: rem,
          alreadyExists: true
        };
      }


      if (input.lotId != null && !uniqueBeneficiaries.length) throw new Error('Lot sans bénéficiaires.');
      if (input.lotId != null || uniqueBeneficiaries.length > 1) {
        const members = await db.animals.bulkGet(uniqueBeneficiaries);
        if (members.some(a => !a || a.etat_sante === 'quarantaine'))
          throw Error('Quarantaine ou animal absent. Distribuer séparément, sans lot.');
      }
      const allStays = await db.animal_stays.toArray();
      const present = allStays.filter(s => s.date_entree <= input.dateMouvement &&
        (!s.date_restitution || input.dateMouvement < s.date_restitution));
      for (const id of uniqueBeneficiaries) {
        if (allStays.some(s => s.animal_id === id) && !present.some(s => s.animal_id === id))
          throw new Error('Animal absent à la date de distribution.');
      }
      const product = await db.feed_products.get(input.productId);
      if (!product) throw new Error('Produit alimentaire introuvable.');

      const activeBatches = (
        await db.feed_stock_batches
          .where('product_id')
          .equals(product.id)
          .filter(b => b.statut === 'actif' && b.quantite_restante > 0)
          .toArray()
      ).sort((a, b) => {
        const d = a.date_entree.localeCompare(b.date_entree);
        return d !== 0 ? d : a.date_creation.localeCompare(b.date_creation);
      });

      const available = round3(activeBatches.reduce((s, b) => s + b.quantite_restante, 0));
      if (available + 1e-6 < input.quantite) {
        throw new Error(
          `Stock insuffisant pour « ${product.nom} » : disponible ${available} ${product.unite_base}, demandé ${input.quantite} ${product.unite_base}.`
        );
      }

      // Débit FIFO sur les lots actifs
      let toDebit = round3(input.quantite);
      const slices: FeedBatchConsumptionSlice[] = [];
      let totalCost = 0;
      let costUnknown = false;
      let totalKgEquiv = 0;
      let hasKgEquiv = product.unite_base === 'kg' || product.unite_base === 'quintal';

      for (const batch of activeBatches) {
        if (toDebit <= 0) break;
        const take = round3(Math.min(batch.quantite_restante, toDebit));
        const nextRemaining = round3(batch.quantite_restante - take);
        toDebit = round3(toDebit - take);

        let sliceCost: number | undefined;
        if (batch.prix_unitaire_dzd !== undefined) {
          sliceCost = round2(take * batch.prix_unitaire_dzd);
          totalCost = round2(totalCost + sliceCost);
        } else {
          costUnknown = true;
        }

        if (product.unite_base === 'kg') {
          totalKgEquiv = round3(totalKgEquiv + take);
        } else if (product.unite_base === 'quintal') {
          totalKgEquiv = round3(totalKgEquiv + take * 100);
        } else if (batch.poids_par_botte_kg) {
          hasKgEquiv = true;
          totalKgEquiv = round3(totalKgEquiv + take * batch.poids_par_botte_kg);
        }

        slices.push({
          batch_id: batch.id,
          quantite: take,
          prix_unitaire_dzd: batch.prix_unitaire_dzd,
          cout_dzd: sliceCost
        });

        await db.feed_stock_batches.update(batch.id, {
          quantite_restante: nextRemaining,
          statut: nextRemaining <= 0 ? 'epuise' : 'actif'
        });
      }

      const movement: FeedStockMovementRecord = {
        id: movementId,
        product_id: product.id,
        type_mouvement: 'sortie',
        date_mouvement: input.dateMouvement,
        quantite: round3(input.quantite),
        quantite_kg_equiv: hasKgEquiv ? totalKgEquiv : undefined,
        unite: product.unite_base,
        groupe_label: input.groupeLabel?.trim() || undefined,
        lot_id: input.lotId,
        beneficiaire_animal_ids: uniqueBeneficiaries,
        batch_slices: slices,
        cout_total_dzd: costUnknown ? undefined : round2(totalCost),
        cout_inconnu: costUnknown,
        auteur: input.auteur?.trim() || undefined,
        motif: input.motif?.trim() || undefined,
        date_creation: nowIso
      };

      await db.feed_stock_movements.add(movement);

      // Répartition figée des parts pour les animaux hébergés en pension facturable (dans la MÊME transaction !)
      const allocationsCreated: BoardingAllocationRecord[] = [];
      if (uniqueBeneficiaries.length > 0) {
        const activeStayByAnimal = new Map(present.map(s => [s.animal_id, s]));
        const effectiveUnitPrice =
          !costUnknown && input.quantite > 0 ? round2(totalCost / input.quantite) : undefined;
        const shareMap = new Map(
          (input.individualShares || []).map(sh => [sh.animalId, sh.quantite])
        );
        const isMeasured = Boolean(input.individualShares && input.individualShares.length > 0);
        const equalShare = round3(input.quantite / uniqueBeneficiaries.length);

        for (const aid of uniqueBeneficiaries) {
          const stay = activeStayByAnimal.get(aid);
          // Ne facturer UNIQUEMENT que les pensions facturables (jamais un prêt gratuit ni un animal restitué)
          if (!stay || stay.accord_facturation !== 'facturable_pension') continue;

          const qte = isMeasured ? round3(shareMap.get(aid) ?? 0) : equalShare;
          if (qte <= 0) continue;

          const alloc: BoardingAllocationRecord = {
            id: `alloc-${movementId}-${aid}`,
            movement_id: movementId,
            product_id: product.id,
            product_nom: product.nom,
            date_imputation: input.dateMouvement,
            proprietaire_nom: stay.proprietaire_nom,
            animal_id: aid,
            quantite: qte,
            unite: product.unite_base,
            quantite_kg_equiv:
              product.unite_base === 'kg'
                ? qte
                : product.unite_base === 'quintal'
                ? round3(qte * 100)
                : undefined,
            mode_mesure: isMeasured ? 'mesuree' : 'estimee',
            prix_unitaire_fige_dzd: effectiveUnitPrice,
            cout_fige_dzd:
              effectiveUnitPrice !== undefined ? round2(qte * effectiveUnitPrice) : undefined,
            est_annulee: false,
            date_creation: nowIso
          };
          await db.boarding_allocations.add(alloc);
          allocationsCreated.push(alloc);
        }
      }

      const remainingStock = round3(available - input.quantite);
      return { movement, allocationsCreated, remainingStock, alreadyExists: false };
    }
  );
};

/**
 * Annule une sortie par mouvement inverse traçable (sans jamais effacer l'historique).
 */
export const reverseFeedOutflowAtomic = async (
  movementId: string,
  motif: string,
  auteur?: string
): Promise<FeedStockMovementRecord> => {
  if (!motif.trim()) throw new Error("Le motif d'annulation est obligatoire.");
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [db.feed_stock_batches, db.feed_stock_movements, db.boarding_allocations],
    async () => {
      const orig = await db.feed_stock_movements.get(movementId);
      if (!orig) throw new Error('Mouvement introuvable.');
      if (orig.type_mouvement !== 'sortie') {
        throw new Error('Seule une sortie peut être annulée par mouvement inverse.');
      }
      if (orig.est_annule) {
        throw new Error('Ce mouvement a déjà été annulé.');
      }

      // Restituer exactement les quantités sur les lots d'origine
      for (const slice of orig.batch_slices || []) {
        const batch = await db.feed_stock_batches.get(slice.batch_id);
        if (batch) {
          await db.feed_stock_batches.update(batch.id, {
            quantite_restante: round3(batch.quantite_restante + slice.quantite),
            statut: 'actif'
          });
        }
      }

      await db.feed_stock_movements.update(orig.id, { est_annule: true });

      // Marquer les imputations pension liées comme annulées
      const linkedAllocs = await db.boarding_allocations
        .where('movement_id')
        .equals(orig.id)
        .toArray();
      for (const a of linkedAllocs) {
        await db.boarding_allocations.update(a.id, { est_annulee: true });
      }

      const reversal: FeedStockMovementRecord = {
        id: `mov-rev-${orig.id}`,
        product_id: orig.product_id,
        type_mouvement: 'annulation',
        date_mouvement: getTodayLocalYmd(),
        quantite: orig.quantite,
        quantite_kg_equiv: orig.quantite_kg_equiv,
        unite: orig.unite,
        annule_mouvement_id: orig.id,
        cout_total_dzd: orig.cout_total_dzd,
        auteur: auteur?.trim() || undefined,
        motif: motif.trim(),
        date_creation: nowIso
      };
      await db.feed_stock_movements.add(reversal);
      return reversal;
    }
  );
};

export interface UpdateFeedOutflowInput {
  movementId: string;
  productId?: string;
  dateMouvement?: string;
  quantite?: number;
  groupeLabel?: string;
  motif?: string;
  beneficiaireAnimalIds?: string[];
}

/**
 * Modifie une sortie / repas déjà enregistré dans UNE SEULE transaction atomique :
 * - Restitue d'abord les anciennes tranches FIFO aux lots d'origine
 * - Supprime les anciennes imputations pension liées
 * - Re-débite en FIFO le produit et la quantité corrigés
 * - Met à jour la fiche du mouvement (heure, date, quantité, produit, remarque) sans doublon.
 */
export const updateFeedOutflowAtomic = async (
  input: UpdateFeedOutflowInput
): Promise<FeedStockMovementRecord> => {
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [
      db.feed_products,
      db.feed_stock_batches,
      db.feed_stock_movements,
      db.animal_stays,
      db.boarding_allocations
    ],
    async () => {
      const orig = await db.feed_stock_movements.get(input.movementId);
      if (!orig) throw new Error('Repas / sortie introuvable.');
      if (orig.type_mouvement !== 'sortie') {
        throw new Error('Seule une sortie (repas) peut être modifiée ici.');
      }
      if (orig.est_annule) {
        throw new Error('Impossible de modifier une sortie déjà annulée.');
      }

      const nextProductId = input.productId || orig.product_id;
      const nextDate = input.dateMouvement?.trim() || orig.date_mouvement;
      const nextQty = input.quantite !== undefined ? round3(input.quantite) : orig.quantite;
      if (!Number.isFinite(nextQty) || nextQty <= 0) {
        throw new Error('La quantité distribuée doit être strictement positive.');
      }
      const nextBeneficiaries = Array.from(
        new Set((input.beneficiaireAnimalIds ?? orig.beneficiaire_animal_ids ?? []).filter(Boolean))
      );

      // 1. Restituer les anciennes tranches FIFO
      for (const slice of orig.batch_slices || []) {
        const batch = await db.feed_stock_batches.get(slice.batch_id);
        if (batch) {
          await db.feed_stock_batches.update(batch.id, {
            quantite_restante: round3(batch.quantite_restante + slice.quantite),
            statut: 'actif'
          });
        }
      }

      // 2. Supprimer les anciennes imputations pension de ce mouvement
      const oldAllocs = await db.boarding_allocations
        .where('movement_id')
        .equals(orig.id)
        .toArray();
      if (oldAllocs.length > 0) {
        await db.boarding_allocations.bulkDelete(oldAllocs.map(a => a.id));
      }

      // 3. Re-débiter en FIFO sur le produit cible
      const product = await db.feed_products.get(nextProductId);
      if (!product) throw new Error('Produit alimentaire introuvable.');

      const activeBatches = (
        await db.feed_stock_batches
          .where('product_id')
          .equals(product.id)
          .filter(b => b.statut === 'actif' && b.quantite_restante > 0)
          .toArray()
      ).sort((a, b) => {
        const d = a.date_entree.localeCompare(b.date_entree);
        return d !== 0 ? d : a.date_creation.localeCompare(b.date_creation);
      });

      const available = round3(activeBatches.reduce((s, b) => s + b.quantite_restante, 0));
      if (available + 1e-6 < nextQty) {
        throw new Error(
          `Stock insuffisant pour « ${product.nom} » : disponible ${available} ${product.unite_base}, demandé ${nextQty} ${product.unite_base}.`
        );
      }

      let toDebit = nextQty;
      const slices: FeedBatchConsumptionSlice[] = [];
      let totalCost = 0;
      let costUnknown = false;
      let totalKgEquiv = 0;
      let hasKgEquiv = product.unite_base === 'kg' || product.unite_base === 'quintal';

      for (const batch of activeBatches) {
        if (toDebit <= 0) break;
        const take = round3(Math.min(batch.quantite_restante, toDebit));
        const nextRemaining = round3(batch.quantite_restante - take);
        toDebit = round3(toDebit - take);

        let sliceCost: number | undefined;
        if (batch.prix_unitaire_dzd !== undefined) {
          sliceCost = round2(take * batch.prix_unitaire_dzd);
          totalCost = round2(totalCost + sliceCost);
        } else {
          costUnknown = true;
        }

        if (product.unite_base === 'kg') {
          totalKgEquiv = round3(totalKgEquiv + take);
        } else if (product.unite_base === 'quintal') {
          totalKgEquiv = round3(totalKgEquiv + take * 100);
        } else if (batch.poids_par_botte_kg) {
          hasKgEquiv = true;
          totalKgEquiv = round3(totalKgEquiv + take * batch.poids_par_botte_kg);
        }

        slices.push({
          batch_id: batch.id,
          quantite: take,
          prix_unitaire_dzd: batch.prix_unitaire_dzd,
          cout_dzd: sliceCost
        });

        await db.feed_stock_batches.update(batch.id, {
          quantite_restante: nextRemaining,
          statut: nextRemaining <= 0 ? 'epuise' : 'actif'
        });
      }

      const updated: FeedStockMovementRecord = {
        ...orig,
        product_id: product.id,
        date_mouvement: nextDate,
        quantite: nextQty,
        quantite_kg_equiv: hasKgEquiv ? totalKgEquiv : undefined,
        unite: product.unite_base,
        groupe_label:
          input.groupeLabel !== undefined ? input.groupeLabel.trim() || undefined : orig.groupe_label,
        motif: input.motif !== undefined ? input.motif.trim() || undefined : orig.motif,
        beneficiaire_animal_ids: nextBeneficiaries,
        batch_slices: slices,
        cout_total_dzd: costUnknown ? undefined : round2(totalCost),
        cout_inconnu: costUnknown
      };

      await db.feed_stock_movements.put(updated);

      // 4. Recréer les imputations pension facturables si applicable
      if (nextBeneficiaries.length > 0) {
        const allStays = await db.animal_stays.toArray();
        const present = allStays.filter(
          s =>
            s.date_entree <= nextDate &&
            (!s.date_restitution || nextDate < s.date_restitution)
        );
        const activeStayByAnimal = new Map(present.map(s => [s.animal_id, s]));
        const effectiveUnitPrice =
          !costUnknown && nextQty > 0 ? round2(totalCost / nextQty) : undefined;
        const equalShare = round3(nextQty / nextBeneficiaries.length);

        for (const aid of nextBeneficiaries) {
          const stay = activeStayByAnimal.get(aid);
          if (!stay || stay.accord_facturation !== 'facturable_pension') continue;
          if (equalShare <= 0) continue;

          const alloc: BoardingAllocationRecord = {
            id: `alloc-${orig.id}-${aid}`,
            movement_id: orig.id,
            product_id: product.id,
            product_nom: product.nom,
            date_imputation: nextDate,
            proprietaire_nom: stay.proprietaire_nom,
            animal_id: aid,
            quantite: equalShare,
            unite: product.unite_base,
            quantite_kg_equiv:
              product.unite_base === 'kg'
                ? equalShare
                : product.unite_base === 'quintal'
                ? round3(equalShare * 100)
                : undefined,
            mode_mesure: 'estimee',
            prix_unitaire_fige_dzd: effectiveUnitPrice,
            cout_fige_dzd:
              effectiveUnitPrice !== undefined ? round2(equalShare * effectiveUnitPrice) : undefined,
            est_annulee: false,
            date_creation: nowIso
          };
          await db.boarding_allocations.add(alloc);
        }
      }

      return updated;
    }
  );
};

export interface FeedAutonomyEstimate {
  productId: string;
  productName: string;
  unite: FeedUnit;
  soldeActuel: number;
  status: 'disponible' | 'indisponible';
  sourceConso: 'historique' | 'reference_manuelle' | 'aucune';
  periodeLabel?: string;
  consoJour?: number;
  joursAutonomie?: number;
  seuilJours: number;
  seuilQuantite?: number;
  niveau?: 'critique'|'alerte'|'anticipation';
  alerteRupture: boolean;
  dateRupturePrevue?: string;
  message: string;
}

/**
 * Calcule l'autonomie réelle à partir des sorties quotidiennes confirmées (ou référence manuelle).
 * - Affiche « estimation indisponible » si aucune base n'existe.
 * - Déclenche `alerteRupture` dès que le solde est <= seuil (7j) OU que le prochain jour ferait passer sous le seuil.
 */
export const computeFeedAutonomy = (params: {
  product: FeedProductRecord;
  batches: FeedStockBatchRecord[];
  movements: FeedStockMovementRecord[];
  windowDays?: number;
  todayYmd?: string;
}): FeedAutonomyEstimate => {
  const { product, batches, movements, windowDays = 14, todayYmd = getTodayLocalYmd() } = params;
  const seuilJours = product.seuil_alerte_jours ?? 7;

  const soldeActuel = round3(
    batches
      .filter(b => b.product_id === product.id && b.statut === 'actif')
      .reduce((s, b) => s + b.quantite_restante, 0)
  );

  const windowStart = addDaysYmd(todayYmd, -(windowDays - 1));
  const isRegularizationOutflow = (m: FeedStockMovementRecord) =>
    Boolean(m.motif && /^r[eé]gularisation stock r[eé]el/i.test(m.motif.trim()));
  const confirmedOutflows = movements.filter(
    m =>
      m.product_id === product.id &&
      m.type_mouvement === 'sortie' &&
      !m.est_annule &&
      !isRegularizationOutflow(m) &&
      m.date_mouvement >= windowStart &&
      m.date_mouvement <= todayYmd
  );

  let consoJour: number | undefined;
  let sourceConso: FeedAutonomyEstimate['sourceConso'] = 'aucune';
  let periodeLabel: string | undefined;

  if (confirmedOutflows.length > 0) {
    const dates = confirmedOutflows.map(m => m.date_mouvement).sort();
    const spanDays = Math.max(1, diffDaysYmd(dates[0], dates[dates.length - 1]) + 1);
    const totalOut = confirmedOutflows.reduce((s, m) => s + m.quantite, 0);
    consoJour = round3(totalOut / spanDays);
    sourceConso = 'historique';
    periodeLabel =
      spanDays === 1
        ? `Basé sur le ${dates[0]}`
        : `Basé sur ${spanDays} jour(s) (${dates[0]} → ${dates[dates.length - 1]})`;
  } else if (
    product.conso_reference_manuelle_kg_jour !== undefined &&
    product.conso_reference_manuelle_kg_jour > 0
  ) {
    // Pour un produit suivi en quintaux, la consommation de référence est saisie en kg/jour -> conversion / 100
    consoJour =
      product.unite_base === 'quintal'
        ? Math.round((product.conso_reference_manuelle_kg_jour / 100) * 10000) / 10000
        : round3(product.conso_reference_manuelle_kg_jour);
    sourceConso = 'reference_manuelle';
    periodeLabel = 'Consommation manuelle de référence';
  }

  if (!consoJour || consoJour <= 0) {
    return {
      productId: product.id,
      productName: product.nom,
      unite: product.unite_base,
      soldeActuel,
      status: 'indisponible',
      sourceConso: 'aucune',
      seuilJours,
      alerteRupture: false,
      message: 'Estimation indisponible (aucune sortie confirmée ni consommation de référence).'
    };
  }

  const seuilQuantite = round3(consoJour * seuilJours);
  const joursAutonomie = Math.floor(soldeActuel / consoJour);
  // Alerte dès que le solde actuel est <= seuil OU que le prochain jour ferait passer sous le seuil !
  const alerteRupture =
    soldeActuel <= seuilQuantite || round3(soldeActuel - consoJour) < seuilQuantite;
  const dateRupturePrevue = addDaysYmd(todayYmd, joursAutonomie);

  const consoDisplay =
    product.unite_base === 'quintal'
      ? `${round2(consoJour * 100)} kg/j`
      : `${consoJour} ${product.unite_base}/j`;
  const soldeDisplay =
    product.unite_base === 'quintal'
      ? `${soldeActuel} quintal (${round2(soldeActuel * 100)} kg)`
      : `${soldeActuel} ${product.unite_base}`;
  const seuilDisplay =
    product.unite_base === 'quintal'
      ? `${round2(seuilQuantite * 100)} kg`
      : `${seuilQuantite} ${product.unite_base}`;

  return {
    productId: product.id,
    productName: product.nom,
    unite: product.unite_base,
    soldeActuel,
    status: 'disponible',
    sourceConso,
    periodeLabel,
    consoJour,
    joursAutonomie,
    seuilJours,
    seuilQuantite,
    alerteRupture,
    niveau: joursAutonomie <= 3 ? 'critique' : alerteRupture ? 'alerte' : joursAutonomie <= 15 ? 'anticipation' : undefined,
    dateRupturePrevue,
    message: joursAutonomie <= 3 ? `Stock critique · مخزون حرج · ${product.nom} · ${joursAutonomie} j` :
      !alerteRupture && joursAutonomie <= 15 ? `Prévoir le réapprovisionnement · تذكير بالتموين · ${product.nom} · ${joursAutonomie} j` : alerteRupture
      ? `Alerte rupture stock « ${product.nom} » : ${soldeDisplay} restant(s) (seuil ${seuilJours} j = ${seuilDisplay} à ${consoDisplay}).`
      : `Autonomie estimée : ${joursAutonomie} jour(s) (${soldeDisplay} à ${consoDisplay}).`
  };
};
