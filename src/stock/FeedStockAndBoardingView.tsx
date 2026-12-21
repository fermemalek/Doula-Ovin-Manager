import { uiText } from '../utils/uiText';
import { useLanguage } from '../context/LanguageContext';
import { groupLots } from '../quarantine';
// src/stock/FeedStockAndBoardingView.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  db,
  type Animal,
  type AnimalStayRecord,
  type BillingAgreement,
  type BoardingAllocationRecord,
  type FeedProductCategory,
  type FeedProductRecord,
  type FeedStockBatchRecord,
  type FeedStockMovementRecord,
  type FeedUnit,
  type Lot,
  type OwnerSettlementRecord
} from '../db';
import {
  computeFeedAutonomy,
  deleteUnusedFeedBatchAtomic,
  ensureDefaultAndIngredientFeedProducts,
  markFeedLoanReturnedAtomic,
  reactivateReplacedBatchAtomic,
  recordFeedEntryAtomic,
  recordFeedOutflowAtomic,
  reverseFeedOutflowAtomic,
  saveFeedProductAtomic,
  suggestArabicFeedName,
  updateFeedBatchAtomic,
  updateFeedOutflowAtomic
} from './feedStockEngine';
import { computeDailyMealGroups } from './dailyMealProgram';
import {
  computeOwnerAccountStatement,
  recordOwnerSettlementAtomic,
  registerNewHostedAnimalAndStayAtomic,
  restituteAnimalStayAtomic,
  type OwnerAccountStatement
} from './boardingEngine';
import { getTodayLocalYmd } from '../utils/gestation';
import { getAnimalDisplayTag } from '../utils/earTag';
import { AnimalEditModal } from '../components/AnimalEditModal';

interface FeedStockAndBoardingViewProps {
  onBack: () => void;
  initialTab?: 'stocks' | 'sorties' | 'pensions';
}

const CATEGORY_LABELS: Record<FeedProductCategory, string> = {
  fourrage: 'Fourrage (paille, foin, luzerne…)',
  paille: 'Paille (التبن)',
  foin: 'Foin',
  luzerne_seche: 'Luzerne sèche',
  concentre: 'Concentré (orge, maïs, son…)',
  melange_pret: 'Mélange prêt',
  autre: 'Autre aliment'
};

const FORM_CATEGORIES: FeedProductCategory[] = ['fourrage', 'concentre', 'melange_pret', 'autre'];

const formatProductTitle = (p: Pick<FeedProductRecord, 'nom' | 'nom_ar'>): string =>
  p.nom_ar && !p.nom.includes(p.nom_ar) ? `${p.nom} (${p.nom_ar})` : p.nom;

export const FeedStockAndBoardingView: React.FC<FeedStockAndBoardingViewProps> = ({
  onBack,
  initialTab = 'stocks'
}) => {
  const isAr = useLanguage().language === 'ar';
  const [tab, setTab] = useState<'stocks' | 'sorties' | 'pensions'>(initialTab);
  const [products, setProducts] = useState<FeedProductRecord[]>([]);
  const [batches, setBatches] = useState<FeedStockBatchRecord[]>([]);
  const [movements, setMovements] = useState<FeedStockMovementRecord[]>([]);
  const [stays, setStays] = useState<AnimalStayRecord[]>([]);
  const [allocations, setAllocations] = useState<BoardingAllocationRecord[]>([]);
  const [settlements, setSettlements] = useState<OwnerSettlementRecord[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Formulaire nouveau / modifier produit
  const [showProductForm, setShowProductForm] = useState(false);
  const [showProductManager, setShowProductManager] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodNom, setProdNom] = useState('');
  const [prodNomAr, setProdNomAr] = useState('');
  const [prodCat, setProdCat] = useState<FeedProductCategory>('fourrage');
  const [prodUnite, setProdUnite] = useState<FeedUnit>('kg');
  const [prodCompoStatut, setProdCompoStatut] = useState<'inconnue' | 'partielle' | 'complete'>('inconnue');
  const [prodCompoTexte, setProdCompoTexte] = useState('');
  const [prodConsoRef, setProdConsoRef] = useState('');
  const [prodSeuilJours, setProdSeuilJours] = useState('7');

  // Formulaire entrée stock (achat / emprunt voisin)
  const [entryProductId, setEntryProductId] = useState('');
  const [entryType, setEntryType] = useState<'achat' | 'emprunt'>('achat');
  const [entryDate, setEntryDate] = useState(getTodayLocalYmd());
  const [entrySupplier, setEntrySupplier] = useState('');
  const [entryQty, setEntryQty] = useState('');
  const [entryPurchaseUnit, setEntryPurchaseUnit] = useState<FeedUnit>('kg');
  const [entryBaleKg, setEntryBaleKg] = useState('');
  const [entryBaleEst, setEntryBaleEst] = useState(true);
  const [entryPriceMode, setEntryPriceMode] = useState<'unit' | 'total' | 'inconnu'>('unit');
  const [entryPriceVal, setEntryPriceVal] = useState('');
  const [entryMotif, setEntryMotif] = useState('');

  // Modification d'un achat / emprunt existant
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [editBatchProductId, setEditBatchProductId] = useState('');
  const [editBatchType, setEditBatchType] = useState<'achat' | 'emprunt'>('achat');
  const [editBatchDate, setEditBatchDate] = useState('');
  const [editBatchQty, setEditBatchQty] = useState('');
  const [editBatchUnit, setEditBatchUnit] = useState<FeedUnit>('kg');
  const [editBatchSupplier, setEditBatchSupplier] = useState('');
  const [editBatchPriceMode, setEditBatchPriceMode] = useState<'unit' | 'total' | 'inconnu'>('unit');
  const [editBatchPrice, setEditBatchPrice] = useState('');
  const [editBatchBaleKg, setEditBatchBaleKg] = useState('');
  const [editBatchBaleEst, setEditBatchBaleEst] = useState(true);
  const [editBatchNotes, setEditBatchNotes] = useState('');
  const [editBatchError, setEditBatchError] = useState<string | null>(null);

  // Formulaire sortie stock / Distribution du jour
  const [outProductId, setOutProductId] = useState('');
  const [outMealSlot, setOutMealSlot] = useState<'matin' | 'soir'>(() => (new Date().getHours() < 13 ? 'matin' : 'soir'));
  const [outDate, setOutDate] = useState(getTodayLocalYmd());
  const [outTime, setOutTime] = useState(() => (new Date().getHours() < 13 ? '07:30' : '16:30'));
  const [outQty, setOutQty] = useState('');
  const [outQtyUnit, setOutQtyUnit] = useState<FeedUnit>('kg');
  const [outLotId, setOutLotId] = useState('');
  const [outAnimalIds, setOutAnimalIds] = useState<string[]>([]);
  const [outNotes, setOutNotes] = useState('');
  const [outSubmitKey, setOutSubmitKey] = useState(() => `out-${Date.now().toString(36)}`);

  // Modification d'une sortie / repas déjà enregistré
  const [editingOutId, setEditingOutId] = useState<string | null>(null);
  const [editOutProductId, setEditOutProductId] = useState('');
  const [editOutMealSlot, setEditOutMealSlot] = useState<'matin' | 'soir'>('matin');
  const [editOutDate, setEditOutDate] = useState('');
  const [editOutTime, setEditOutTime] = useState('07:30');
  const [editOutQty, setEditOutQty] = useState('');
  const [editOutUnit, setEditOutUnit] = useState<FeedUnit>('kg');
  const [editOutNotes, setEditOutNotes] = useState('');

  // Formulaire pension / prêt (caché derrière le bouton +)
  const [showStayForm, setShowStayForm] = useState(false);
  const [selectedHostedAnimal, setSelectedHostedAnimal] = useState<Animal | null>(null);
  const [stayNewTag, setStayNewTag] = useState('');
  const [stayNewSexe, setStayNewSexe] = useState<'femelle' | 'male'>('femelle');
  const [stayNewPoids, setStayNewPoids] = useState('');
  const [stayNewRace, setStayNewRace] = useState('Ouled Djellal');
  const [stayType, setStayType] = useState<'heberge_pension' | 'pret_reproduction'>('heberge_pension');
  const [stayOwner, setStayOwner] = useState('');
  const [stayStartDate, setStayStartDate] = useState(getTodayLocalYmd());
  const [stayBilling, setStayBilling] = useState<BillingAgreement>('facturable_pension');
  const [stayNotes, setStayNotes] = useState('');

  // Formulaire règlement / compte propriétaire
  const [settleOwner, setSettleOwner] = useState('');
  const [settleDate, setSettleDate] = useState(getTodayLocalYmd());
  const [settleType, setSettleType] = useState<OwnerSettlementRecord['type_operation']>('reglement_argent');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDesc, setSettleDesc] = useState('');
  const [selectedStatementOwner, setSelectedStatementOwner] = useState('');
  const [statementFrom, setStatementFrom] = useState('');
  const [statementTo, setStatementTo] = useState('');
  const [statement, setStatement] = useState<OwnerAccountStatement | null>(null);

  const loadAll = useCallback(async () => {
    await ensureDefaultAndIngredientFeedProducts();
    const [p, b, m, s, al, st, an, l] = await Promise.all([
      db.feed_products.toArray(),
      db.feed_stock_batches.toArray(),
      db.feed_stock_movements.toArray(),
      db.animal_stays.toArray(),
      db.boarding_allocations.toArray(),
      db.owner_settlements.toArray(),
      db.animals.toArray(),
      groupLots()
    ]);
    setProducts(p.filter(x => !x.archive));
    setBatches(b);
    setMovements(m.sort((a, c) => c.date_creation.localeCompare(a.date_creation)));
    setStays(s.sort((a, c) => c.date_entree.localeCompare(a.date_entree)));
    setAllocations(al);
    setSettlements(st.sort((a, c) => c.date_reglement.localeCompare(a.date_reglement)));
    setAnimals(an.filter(a => a.statut !== 'decede' && !a.est_mort_ne));
    setLots(l);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [tab]);

  useEffect(() => {
    if (!selectedStatementOwner) {
      setStatement(null);
      return;
    }
    setStatement(
      computeOwnerAccountStatement({
        proprietaireNom: selectedStatementOwner,
        stays,
        allocations,
        settlements,
        periodStart: statementFrom || undefined,
        periodEnd: statementTo || undefined
      })
    );
  }, [selectedStatementOwner, statementFrom, statementTo, stays, allocations, settlements]);

  const ownerNames = Array.from(
    new Set([...stays.map(s => s.proprietaire_nom), ...settlements.map(s => s.proprietaire_nom)])
  ).sort();

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodNom.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const id =
        editingProductId ||
        `FEED-${prodNom
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '-')
          .slice(0, 18)}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
      await saveFeedProductAtomic({
        id,
        nom: prodNom.trim(),
        nom_ar: prodNomAr.trim() || undefined,
        categorie: prodCat,
        unite_base: prodUnite,
        composition_connue: prodCompoStatut,
        composition_notes: prodCompoTexte.trim() || undefined,
        conso_reference_manuelle_kg_jour: prodConsoRef.trim() ? Number(prodConsoRef.replace(',', '.')) : undefined,
        seuil_alerte_jours: prodSeuilJours ? Math.max(1, Number(prodSeuilJours)) : 7
      });
      const wasEdit = Boolean(editingProductId);
      setEditingProductId(null);
      setProdNom('');
      setProdNomAr('');
      setProdCompoTexte('');
      setProdConsoRef('');
      setShowProductForm(false);
      setBanner({ type: 'ok', text: wasEdit ? 'Produit alimentaire modifié.' : 'Produit alimentaire enregistré.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || "Erreur lors de l'enregistrement du produit." });
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveOrDeleteProduct = async (p: FeedProductRecord) => {
    const hasHistory =
      batches.some(b => b.product_id === p.id) || movements.some(m => m.product_id === p.id);
    const msg = hasHistory
      ? `Archiver « ${formatProductTitle(p)} » ? (L'historique des achats/sorties sera conservé, mais le produit n'apparaîtra plus dans les listes.)`
      : `Supprimer définitivement le produit « ${formatProductTitle(p)} » ?`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    setBanner(null);
    try {
      if (hasHistory) {
        await db.feed_products.update(p.id, {
          archive: true,
          date_modification: new Date().toISOString()
        });
      } else {
        await db.feed_products.delete(p.id);
      }
      if (editingProductId === p.id) {
        setEditingProductId(null);
        setShowProductForm(false);
      }
      setBanner({
        type: 'ok',
        text: hasHistory ? `Produit « ${p.nom} » archivé.` : `Produit « ${p.nom} » supprimé.`
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de la suppression.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryProductId || !entryQty) return;
    setBusy(true);
    setBanner(null);
    try {
      const rawQty = Number(entryQty.replace(',', '.'));
      const rawPrice = entryPriceVal ? Number(entryPriceVal.replace(',', '.')) : undefined;
      const baseUnit = selectedEntryProduct?.unite_base || 'kg';
      let qty = rawQty;
      let unitPriceToStore = entryPriceMode === 'unit' ? rawPrice : undefined;
      const totalPriceToStore = entryPriceMode === 'total' ? rawPrice : undefined;
      if (baseUnit === 'kg' && entryPurchaseUnit === 'quintal') {
        qty = Math.round(rawQty * 100 * 1000) / 1000;
        if (unitPriceToStore !== undefined) {
          unitPriceToStore = Math.round((unitPriceToStore / 100) * 10000) / 10000;
        }
      } else if (baseUnit === 'quintal' && entryPurchaseUnit === 'kg') {
        qty = Math.round((rawQty / 100) * 1000) / 1000;
        if (unitPriceToStore !== undefined) {
          unitPriceToStore = Math.round(unitPriceToStore * 100 * 100) / 100;
        }
      }
      await recordFeedEntryAtomic({
        productId: entryProductId,
        typeEntree: entryType,
        dateEntree: entryDate,
        fournisseur: entrySupplier.trim() || undefined,
        quantite: qty,
        poidsParBotteKg: entryBaleKg ? Number(entryBaleKg.replace(',', '.')) : undefined,
        poidsBotteEstime: entryBaleKg ? entryBaleEst : undefined,
        prixUnitaireDzd: unitPriceToStore,
        prixTotalDzd: totalPriceToStore,
        justificatif: entryMotif.trim() || undefined
      });
      setEntryProductId('');
      setEntryType('achat');
      setEntryDate(getTodayLocalYmd());
      setEntrySupplier('');
      setEntryQty('');
      setEntryPurchaseUnit('kg');
      setEntryBaleKg('');
      setEntryBaleEst(true);
      setEntryPriceMode('unit');
      setEntryPriceVal('');
      setEntryMotif('');
      setBanner({
        type: 'ok',
        text:
          entryType === 'emprunt'
            ? 'Emprunt enregistré et ajouté au stock (suivi dans « Emprunts à rendre »).'
            : 'Achat enregistré et ajouté au stock.'
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || "Erreur lors de l'entrée de stock." });
    } finally {
      setBusy(false);
    }
  };

  const eligible = animals.filter(a => {
    if (a.statut === 'vendu') return false;
    const visits = stays.filter(s => s.animal_id === a.id);
    return visits.length ? visits.some(s => s.date_entree <= outDate &&
      (!s.date_restitution || outDate < s.date_restitution)) : a.statut !== 'restitue';
  });
  const handleRecordOutflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outProductId || !outQty || busy) return;
    setBusy(true);
    setBanner(null);
    try {
      const rawOutQty = Number(outQty.replace(',', '.'));
      const outProd = products.find(p => p.id === outProductId);
      const baseOutUnit = outProd?.unite_base || 'kg';
      let qty = rawOutQty;
      if (baseOutUnit === 'quintal' && outQtyUnit === 'kg') {
        qty = Math.round((rawOutQty / 100) * 10000) / 10000;
      } else if (baseOutUnit === 'kg' && outQtyUnit === 'quintal') {
        qty = Math.round(rawOutQty * 100 * 1000) / 1000;
      }
      const selectedLot = lots.find(l => String(l.id) === outLotId);
      if (outLotId && (!selectedLot || !outAnimalIds.length)) throw new Error('Sélectionner les bénéficiaires du lot.');
      if (outAnimalIds.some(id => !eligible.some(a => a.id === id))) throw new Error('Vérifier la présence des animaux à la date du repas.');
      const mealLabel = outMealSlot === 'matin' ? 'Matin' : 'Après-midi / Soir';
      const timeLabel = outTime.trim() ? `à ${outTime.trim()}` : '';
      const combinedMotif = [mealLabel, timeLabel, outNotes.trim()].filter(Boolean).join(' · ');
      const res = await recordFeedOutflowAtomic({
        productId: outProductId,
        dateMouvement: outDate,
        quantite: qty,
        lotId: selectedLot?.id,
        groupeLabel:
          selectedLot?.nom ||
          (outAnimalIds.length > 0
            ? `${mealLabel}${timeLabel ? ` ${timeLabel}` : ''} (${outAnimalIds.length} têtes)`
            : `${mealLabel}${timeLabel ? ` ${timeLabel}` : ''}`),
        beneficiaireAnimalIds: outAnimalIds,
        movementId: outSubmitKey,
        motif: combinedMotif || undefined
      });
      setOutQty('');
      setOutNotes('');
      // Conserver les bénéficiaires affichés pour la prochaine distribution.
      setOutSubmitKey(`out-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`);
      setBanner({
        type: 'ok',
        text: res.alreadyExists
          ? 'Sortie déjà enregistrée (double clic ignoré).'
          : `Sortie enregistrée (${res.movement.quantite} ${res.movement.unite}${
              res.movement.cout_total_dzd !== undefined
                ? ` · coût ${res.movement.cout_total_dzd.toFixed(2)} DA`
                : ''
            }).`
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de la sortie de stock.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditedOutflow = async (e: React.FormEvent, orig: FeedStockMovementRecord) => {
    e.preventDefault();
    if (!editOutProductId || !editOutQty || busy) return;
    setBusy(true);
    setBanner(null);
    try {
      const rawQty = Number(editOutQty.replace(',', '.'));
      const prod = products.find(p => p.id === editOutProductId);
      const baseUnit = prod?.unite_base || orig.unite;
      let qty = rawQty;
      if (baseUnit === 'quintal' && editOutUnit === 'kg') {
        qty = Math.round((rawQty / 100) * 10000) / 10000;
      } else if (baseUnit === 'kg' && editOutUnit === 'quintal') {
        qty = Math.round(rawQty * 100 * 1000) / 1000;
      }
      const mealLabel = editOutMealSlot === 'matin' ? 'Matin' : 'Après-midi / Soir';
      const timeLabel = editOutTime.trim() ? `à ${editOutTime.trim()}` : '';
      const nTetes = orig.beneficiaire_animal_ids?.length || 0;
      const combinedMotif = [mealLabel, timeLabel, editOutNotes.trim()].filter(Boolean).join(' · ');
      await updateFeedOutflowAtomic({
        movementId: orig.id,
        productId: editOutProductId,
        dateMouvement: editOutDate || orig.date_mouvement,
        quantite: qty,
        groupeLabel:
          nTetes > 0
            ? `${mealLabel}${timeLabel ? ` ${timeLabel}` : ''} (${nTetes} têtes)`
            : `${mealLabel}${timeLabel ? ` ${timeLabel}` : ''}`,
        motif: combinedMotif
      });
      setEditingOutId(null);
      setBanner({ type: 'ok', text: 'Repas modifié et stock FIFO recalculé.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de la modification du repas.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReverseOutflow = async (movementId: string) => {
    const motif = window.prompt(uiText('Motif obligatoire de l’annulation (mouvement inverse traçable) :'));
    if (!motif || !motif.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      await reverseFeedOutflowAtomic(movementId, motif.trim());
      setBanner({ type: 'ok', text: 'Mouvement inverse enregistré et stock restauré.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de l’annulation.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterStay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stayOwner.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      await registerNewHostedAnimalAndStayAtomic({
        numeroBoucle: stayNewTag.trim() || undefined,
        sexe: stayNewSexe,
        race: stayNewRace.trim() || undefined,
        poidsKg: stayNewPoids.trim() ? Number(stayNewPoids.replace(',', '.')) : undefined,
        proprietaireNom: stayOwner.trim(),
        typePropriete: stayType,
        accordFacturation: stayBilling,
        dateEntree: stayStartDate,
        notes: stayNotes.trim() || undefined
      });
      setStayNewTag('');
      setStayNewPoids('');
      setStayNotes('');
      setShowStayForm(false);
      setBanner({
        type: 'ok',
        text:
          stayType === 'pret_reproduction'
            ? 'Animal en prêt enregistré (gratuit par défaut).'
            : 'Animal en pension enregistré.'
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de l’enregistrement du séjour.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRestituteStay = async (stayId: string) => {
    const dateFin = window.prompt('Date de restitution — premier jour sans facturation (AAAA-MM-JJ) :', getTodayLocalYmd());
    if (!dateFin) return;
    setBusy(true);
    setBanner(null);
    try {
      await restituteAnimalStayAtomic(stayId, dateFin.trim());
      setOutAnimalIds([]);
      setOutLotId('');
      setBanner({ type: 'ok', text: 'Animal restitué (historique conservé, imputations futures arrêtées).' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de la restitution.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleOwner.trim() || !settleAmount || !settleDesc.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      await recordOwnerSettlementAtomic({
        proprietaireNom: settleOwner.trim(),
        dateReglement: settleDate,
        typeOperation: settleType,
        montantDzd: Number(settleAmount.replace(',', '.')),
        description: settleDesc.trim()
      });
      setSettleAmount('');
      setSettleDesc('');
      setBanner({ type: 'ok', text: 'Opération enregistrée dans le compte propriétaire.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || "Erreur lors de l'enregistrement du règlement." });
    } finally {
      setBusy(false);
    }
  };

  const selectedEntryProduct = products.find(p => p.id === entryProductId);
  const animalMap = new Map(animals.map(a => [a.id, a]));

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <header className="bg-[#2C5E43] text-white p-4 sticky top-0 z-20 shadow-md flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition-colors"
          aria-label={uiText("Retour")}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div>
          <h1 className="text-lg font-extrabold leading-tight">{isAr ? "مخزون الأعلاف وإيواء الحيوانات" : "Stocks Aliments & Pensions"}</h1>
          <p className="text-xs text-green-100">{isAr ? "الأقدم أولًا · تنبيه قبل النفاد بسبعة أيام · الحيوانات المستضافة" : "Achats FIFO · Autonomie 7j · Animaux hébergés"}</p>
        </div>
      </header>

      <div className="bg-white border-b border-gray-200 px-3 py-2 flex gap-2 sticky top-[68px] z-10">
        {([
          ['stocks', isAr ? "المخزون والمشتريات" : "Stocks & Achats"],
          ['sorties', isAr ? "الصرف والمدة المتبقية" : "Sorties & Autonomie"],
          ['pensions', isAr ? "الإيواء والحسابات" : "Pensions & Comptes"]
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex-1 py-2 px-2 rounded-xl text-xs font-extrabold transition-colors ${
              tab === key ? 'bg-[#2C5E43] text-white shadow-sm' : 'bg-gray-100 text-gray-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="p-4 space-y-4 max-w-2xl mx-auto">
        {banner && (
          <div
            className={`p-3 rounded-xl text-xs font-bold border ${
              banner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-rose-50 border-rose-300 text-rose-800'
            }`}
          >
            {banner.text}
          </div>
        )}

        {tab === 'stocks' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h2 className="text-sm font-extrabold text-gray-800">
                {isAr ? "تسجيل شراء أو مخزون" : "Achats & Entrées de stock"}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowProductManager(v => !v)}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold px-2.5 py-1.5 rounded-lg"
                >
                  {showProductManager
                    ? uiText('Fermer')
                    : isAr
                    ? `إدارة المنتجات (${products.length})`
                    : `Gérer les produits (${products.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showProductForm) {
                      setShowProductForm(false);
                      setEditingProductId(null);
                    } else {
                      setEditingProductId(null);
                      setProdNom('');
                      setProdNomAr('');
                      setProdCat('fourrage');
                      setProdUnite('kg');
                      setProdCompoStatut('inconnue');
                      setProdCompoTexte('');
                      setProdConsoRef('');
                      setProdSeuilJours('7');
                      setShowProductForm(true);
                    }
                  }}
                  className="bg-[#2C5E43] text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                >
                  {showProductForm ? uiText('Fermer') : isAr ? '+ منتج جديد' : '+ Nouveau produit'}
                </button>
              </div>
            </div>

            {showProductManager && (
              <div className="bg-white rounded-2xl p-3 border border-slate-200 space-y-2 shadow-sm">
                <h3 className="text-xs font-extrabold text-slate-700 uppercase">
                  {isAr ? `قائمة المنتجات الغذائية (${products.length})` : `Catalogue des produits (${products.length})`}
                </h3>
                <div className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
                  {products.map(p => (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-extrabold text-gray-800 truncate">{formatProductTitle(p)}</p>
                        <p className="text-[11px] text-gray-500">
                          {uiText(CATEGORY_LABELS[p.categorie])} · {p.unite_base}
                          {p.conso_reference_manuelle_kg_jour ? ` · Conso réf : ${p.conso_reference_manuelle_kg_jour}/${p.unite_base}/j` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProductId(p.id);
                            setProdNom(p.nom);
                            setProdNomAr(p.nom_ar || '');
                            setProdCat(FORM_CATEGORIES.includes(p.categorie) ? p.categorie : 'fourrage');
                            setProdUnite(p.unite_base);
                            setProdCompoStatut(p.composition_connue || 'inconnue');
                            setProdCompoTexte(p.composition_notes || '');
                            setProdConsoRef(
                              p.conso_reference_manuelle_kg_jour !== undefined
                                ? String(p.conso_reference_manuelle_kg_jour)
                                : ''
                            );
                            setProdSeuilJours(String(p.seuil_alerte_jours ?? 7));
                            setShowProductForm(true);
                          }}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold px-2 py-1 rounded-lg"
                        >
                          {isAr ? 'تعديل' : 'Modifier'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleArchiveOrDeleteProduct(p)}
                          className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[11px] font-bold px-2 py-1 rounded-lg"
                        >
                          {isAr ? 'حذف' : 'Supprimer'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showProductForm && (
              <form onSubmit={handleCreateProduct} className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 shadow-sm">
                <h3 className="text-xs font-extrabold text-gray-800 uppercase">
                  {editingProductId
                    ? isAr ? 'تعديل منتج غذائي' : 'Modifier le produit alimentaire'
                    : uiText("Nouveau produit alimentaire")}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      {isAr ? "اسم العلف *" : "Nom de l'aliment *"}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isAr ? "مثال: تبن، قرط، شعير، خلطة جاهزة" : "Ex : Paille, Foin, Orge, Mélange prêt"}
                      value={prodNom}
                      onChange={e => {
                        const val = e.target.value;
                        setProdNom(val);
                        const suggested = suggestArabicFeedName(val);
                        if (suggested) setProdNomAr(suggested);
                      }}
                      className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      {isAr ? "الاسم بالعربية (اختياري)" : "Nom en arabe (facultatif)"}
                    </label>
                    <input
                      type="text"
                      placeholder={isAr ? "مثال: التبن" : "Ex : التبن"}
                      value={prodNomAr}
                      onChange={e => setProdNomAr(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      {isAr ? "عائلة العلف" : "Famille d'aliment"}
                    </label>
                    <select
                      value={prodCat}
                      onChange={e => setProdCat(e.target.value as FeedProductCategory)}
                      className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                    >
                      {FORM_CATEGORIES.map(k => (
                        <option key={k} value={k}>{uiText(CATEGORY_LABELS[k])}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      {isAr ? "وحدة القياس" : "Unité de mesure"}
                    </label>
                    <select
                      value={prodUnite}
                      onChange={e => setProdUnite(e.target.value as FeedUnit)}
                      className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                    >
                      <option value="kg">{isAr ? "كيلوغرام (kg)" : "Kilo (kg)"}</option>
                      <option value="botte">{isAr ? "بالة (botte)" : "Botte"}</option>
                      <option value="quintal">{isAr ? "قنطار (100 كغ)" : "Quintal (100 kg)"}</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      {isAr ? "هل تعرف مكونات هذا العلف؟" : "Connaissez-vous la composition ?"}
                    </label>
                    <select
                      value={prodCompoStatut}
                      onChange={e => setProdCompoStatut(e.target.value as 'inconnue' | 'partielle' | 'complete')}
                      className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                    >
                      <option value="inconnue">{isAr ? "غير معروفة" : "Je ne la connais pas"}</option>
                      <option value="partielle">{isAr ? "معروفة جزئياً" : "En partie seulement"}</option>
                      <option value="complete">{isAr ? "معروفة بالكامل" : "Oui, composition connue"}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      {isAr ? "تنبيه قبل النفاد (بالأيام)" : "Alerte stock bas (jours d'avance)"}
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={prodSeuilJours}
                      onChange={e => setProdSeuilJours(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                    />
                    <p className="text-[10px] text-gray-500 mt-0.5">
                      {isAr ? "مثال: 7 = تنبيه قبل انتهاء المخزون بـ 7 أيام" : "Ex : 7 = alerte 7 jours avant la fin du stock"}
                    </p>
                  </div>
                </div>

                {prodCompoStatut !== 'inconnue' && (
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      {isAr ? "تفاصيل المكونات (اختياري)" : "Détails de la composition (facultatif)"}
                    </label>
                    <input
                      type="text"
                      placeholder={isAr ? "مثال: 50% شعير، 30% ذرة، 20% نخالة" : "Ex : 50 % orge, 30 % maïs, 20 % son"}
                      value={prodCompoTexte}
                      onChange={e => setProdCompoTexte(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg p-2 text-xs"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    {isAr
                      ? `الاستهلاك اليومي المعتاد (${prodUnite === 'botte' ? 'بالة/يوم' : 'كغ/يوم'} — اختياري)`
                      : `Consommation habituelle par jour (${prodUnite === 'botte' ? 'bottes/jour' : 'kg/jour'} — facultatif)`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={
                      prodUnite === 'botte'
                        ? 'Ex : 0,67 botte/jour (2 portions)'
                        : 'Ex : 12,4 kg/jour'
                    }
                    value={prodConsoRef}
                    onChange={e => setProdConsoRef(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs"
                  />
                  <p className="text-[10px] text-gray-500 mt-0.5">
                    {isAr
                      ? "تُستخدم لحساب الأيام المتبقية قبل تسجيل أولى عمليات الصرف."
                      : "Sert à estimer vos jours de stock restants dès le début, avant vos premières sorties."}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full bg-[#2C5E43] text-white font-bold py-2 rounded-xl text-xs"
                >
                  {isAr ? "حفظ المنتج" : "Enregistrer le produit"}
                </button>
              </form>
            )}

            <form onSubmit={handleRecordEntry} className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 shadow-sm">
              <h3 className="text-xs font-extrabold text-gray-700 uppercase">
                {isAr ? "تسجيل شراء أو قرض (سلف من جار)" : "Enregistrer un achat ou un emprunt"}
              </h3>
              <select
                required
                value={entryProductId}
                onChange={e => {
                  const id = e.target.value;
                  setEntryProductId(id);
                  const prod = products.find(p => p.id === id);
                  if (prod) {
                    setEntryPurchaseUnit(prod.unite_base);
                  }
                  if (prod?.unite_base === 'botte') {
                    const txt = `${prod.nom} ${prod.nom_ar || ''}`.toLowerCase();
                    if (prod.categorie === 'luzerne_seche' || txt.includes('luzerne') || txt.includes('فصة')) {
                      setEntryBaleKg('16');
                      setEntryBaleEst(true);
                    } else if (prod.categorie === 'foin' || txt.includes('foin') || txt.includes('قرط')) {
                      setEntryBaleKg('11');
                      setEntryBaleEst(true);
                    }
                  }
                }}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
              >
                <option value="">{uiText("-- Choisir un produit --")}</option>
                {products.map(p => (
                    <option key={p.id} value={p.id}>
                      {formatProductTitle(p)} — {p.unite_base}
                    </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={entryType}
                  onChange={e => setEntryType(e.target.value as 'achat' | 'emprunt')}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                >
                  <option value="achat">{isAr ? "شراء" : "Achat"}</option>
                  <option value="emprunt">{isAr ? "قرض / سلف من جار" : "Emprunt (chez un voisin)"}</option>
                </select>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={e => setEntryDate(e.target.value)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder={`Quantité (${entryPurchaseUnit})`}
                  value={entryQty}
                  onChange={e => setEntryQty(e.target.value)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                />
                <select
                  value={entryPurchaseUnit}
                  onChange={e => setEntryPurchaseUnit(e.target.value as FeedUnit)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                >
                  {selectedEntryProduct?.unite_base === 'botte' ? (
                    <option value="botte">{isAr ? 'الوحدة : بالة (botte)' : 'Unité : Botte'}</option>
                  ) : (
                    <>
                      <option value="kg">{isAr ? 'الوحدة : كيلوغرام (kg)' : 'Unité : Kilo (kg)'}</option>
                      <option value="quintal">{isAr ? 'الوحدة : قنطار (100 كغ)' : 'Unité : Quintal (100 kg)'}</option>
                    </>
                  )}
                </select>
              </div>
              <input
                type="text"
                required={entryType === 'emprunt'}
                placeholder={
                  entryType === 'emprunt'
                    ? isAr
                      ? 'عند من؟ (اسم الجار) *'
                      : 'Emprunté chez qui ? (voisin) *'
                    : uiText('Fournisseur (optionnel)')
                }
                value={entrySupplier}
                onChange={e => setEntrySupplier(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
              />
              {selectedEntryProduct?.unite_base === 'botte' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-gray-700">
                    {isAr ? "وزن البالة الواحدة (كغ)" : "Poids par botte (kg)"}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      placeholder={isAr ? "مثال: 11 (قرط) أو 16 (فصة)" : "Ex : 11 (foin) ou 16 (luzerne)"}
                      value={entryBaleKg}
                      onChange={e => setEntryBaleKg(e.target.value)}
                      className="flex-1 border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                    />
                    <label className="flex items-center gap-1 text-xs font-semibold text-gray-700">
                      <input
                        type="checkbox"
                        checked={entryBaleEst}
                        onChange={e => setEntryBaleEst(e.target.checked)}
                      />
                      {uiText("Estimé")}
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setEntryBaleKg('11'); setEntryBaleEst(true); }}
                      className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-800 font-bold"
                    >
                      {isAr ? "قرط ≈ 11 كغ" : "Foin ~11 kg"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setEntryBaleKg('16'); setEntryBaleEst(true); }}
                      className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold"
                    >
                      {isAr ? "فصة ≈ 16 كغ" : "Luzerne ~16 kg"}
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={entryPriceMode}
                    onChange={e => setEntryPriceMode(e.target.value as 'unit' | 'total' | 'inconnu')}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  >
                    <option value="unit">{uiText("Prix unitaire (DA)")}</option>
                    <option value="total">{uiText("Prix total (DA)")}</option>
                    <option value="inconnu">{uiText("Prix à renseigner")}</option>
                  </select>
                  {entryPriceMode !== 'inconnu' && (
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={entryPriceMode === 'unit' ? 'DA / unité' : 'Total DA'}
                      value={entryPriceVal}
                      onChange={e => setEntryPriceVal(e.target.value)}
                      className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                    />
                  )}
                </div>
                {(() => {
                  const q = Number(entryQty.replace(',', '.'));
                  const p = Number(entryPriceVal.replace(',', '.'));
                  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p <= 0 || entryPriceMode === 'inconnu') {
                    return null;
                  }
                  const computedTotal = entryPriceMode === 'unit' ? Math.round(q * p * 100) / 100 : Math.round(p * 100) / 100;
                  const computedUnit = entryPriceMode === 'total' ? Math.round((p / q) * 100) / 100 : Math.round(p * 100) / 100;
                  const baseUnit = selectedEntryProduct?.unite_base || 'kg';
                  const convNote =
                    baseUnit === 'kg' && entryPurchaseUnit === 'quintal'
                      ? ` (= ${Math.round(q * 100 * 100) / 100} kg · ${Math.round((computedUnit / 100) * 100) / 100} DA/kg)`
                      : '';
                  return (
                    <p className="text-[11px] font-extrabold text-[#2C5E43] px-1">
                      {isAr
                        ? `المجموع : ${computedTotal.toLocaleString('fr-FR')} دج (${computedUnit.toLocaleString('fr-FR')} دج/${entryPurchaseUnit})${convNote}`
                        : `Total : ${computedTotal.toLocaleString('fr-FR')} DA (${computedUnit.toLocaleString('fr-FR')} DA / ${entryPurchaseUnit})${convNote}`}
                    </p>
                  );
                })()}
              </div>
              <input
                type="text"
                placeholder={isAr ? 'ملاحظة (اختياري)' : 'Remarque (optionnel)'}
                value={entryMotif}
                onChange={e => setEntryMotif(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full bg-[#2C5E43] text-white font-bold py-2.5 rounded-xl text-xs"
              >
                {isAr ? "تسجيل الكمية الواردة" : "Enregistrer l'entrée"}
              </button>
            </form>

            {(() => {
              const stocked = products
                .map(p => ({ p, auto: computeFeedAutonomy({ product: p, batches, movements }) }))
                .filter(({ auto }) => auto.soldeActuel > 0 || auto.alerteRupture || Boolean(auto.niveau));
              if (stocked.length === 0) return null;
              return (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold text-gray-700 uppercase">
                    {isAr ? `المخزون المتوفر حالياً (${stocked.length})` : `Stock disponible (${stocked.length})`}
                  </h3>
                  {stocked.map(({ p, auto }) => (
                    <div
                      key={p.id}
                      className={`bg-white rounded-2xl p-3 border shadow-sm ${
                        auto.niveau === 'critique'
                          ? 'border-red-600 bg-red-100'
                          : auto.alerteRupture
                          ? 'border-rose-400 bg-rose-50/40'
                          : auto.niveau === 'anticipation'
                          ? 'border-amber-400 bg-amber-50'
                          : 'border-gray-200'
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <p className="font-extrabold text-sm text-gray-800">
                            {formatProductTitle(p)}
                          </p>
                          <p className="text-[11px] text-gray-500">
                            {uiText(CATEGORY_LABELS[p.categorie])}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-sm font-black text-[#2C5E43] block">
                            {auto.soldeActuel} {p.unite_base}
                          </span>
                          {(() => {
                            const activeForProd = batches.filter(
                              b => b.product_id === p.id && b.statut === 'actif' && b.quantite_restante > 0
                            );
                            const priced = activeForProd.filter(b => b.prix_unitaire_dzd !== undefined);
                            if (priced.length === 0) return null;
                            const totalVal =
                              Math.round(
                                priced.reduce((s, b) => s + b.quantite_restante * (b.prix_unitaire_dzd ?? 0), 0) * 100
                              ) / 100;
                            return (
                              <span className="text-[11px] font-extrabold text-slate-700 block">
                                {isAr ? 'المجموع' : 'Total'} : {totalVal.toLocaleString('fr-FR')} DA
                              </span>
                            );
                          })()}
                          {auto.soldeActuel > 0 && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                const raw = window.prompt(
                                  `Stock réel restant aujourd'hui pour « ${formatProductTitle(p)} » (en ${p.unite_base}) ?\nActuellement affiché : ${auto.soldeActuel} ${p.unite_base}\n(Tapez 0 si tout est consommé)`,
                                  String(auto.soldeActuel)
                                );
                                if (raw === null) return;
                                const target = Number(raw.replace(',', '.'));
                                if (!Number.isFinite(target) || target < 0) {
                                  setBanner({ type: 'err', text: 'Quantité restante invalide.' });
                                  return;
                                }
                                if (target >= auto.soldeActuel - 1e-6) {
                                  setBanner({
                                    type: 'err',
                                    text: `Le stock restant (${target}) doit être inférieur au stock actuel (${auto.soldeActuel} ${p.unite_base}).`
                                  });
                                  return;
                                }
                                const diff = Math.round((auto.soldeActuel - target) * 1000) / 1000;
                                setBusy(true);
                                setBanner(null);
                                try {
                                  await recordFeedOutflowAtomic({
                                    productId: p.id,
                                    dateMouvement: getTodayLocalYmd(),
                                    quantite: diff,
                                    beneficiaireAnimalIds: [],
                                    motif: `Régularisation stock réel avant démarrage (${auto.soldeActuel} → ${target} ${p.unite_base})`
                                  });
                                  setBanner({
                                    type: 'ok',
                                    text: `Stock « ${p.nom} » ajusté à ${target} ${p.unite_base} (−${diff} ${p.unite_base} sortis en FIFO).`
                                  });
                                  await loadAll();
                                } catch (err: any) {
                                  setBanner({ type: 'err', text: err?.message || "Erreur lors de l'ajustement." });
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900"
                            >
                              {isAr ? 'ضبط المخزون الحقيقي' : 'Ajuster stock réel'}
                            </button>
                          )}
                        </div>
                      </div>
                      <p className={`text-xs mt-1.5 font-semibold ${auto.alerteRupture ? 'text-rose-700' : 'text-gray-600'}`}>
                        {auto.message}
                      </p>
                      {(() => {
                        const prodBatches = batches
                          .filter(b => b.product_id === p.id && b.statut === 'actif' && b.quantite_restante > 0)
                          .sort((a, b) => a.date_entree.localeCompare(b.date_entree));
                        if (prodBatches.length === 0) return null;
                        return (
                          <div className="mt-2 pt-2 border-t border-gray-100 space-y-1">
                            {prodBatches.map(b => (
                              <div key={b.id} className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-[11px] text-gray-600">
                                  <span>
                                    {b.date_entree} ·{' '}
                                    {b.type_entree === 'emprunt'
                                      ? isAr
                                        ? 'قرض'
                                        : 'Emprunt'
                                      : b.type_entree === 'achat'
                                      ? isAr
                                        ? 'شراء'
                                        : 'Achat'
                                      : b.type_entree === 'inventaire_initial'
                                      ? isAr
                                        ? 'جرد'
                                        : 'Inventaire'
                                      : isAr
                                      ? 'تصحيح'
                                      : 'Correction'}
                                    {b.fournisseur ? ` (${b.fournisseur})` : ''}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-gray-800 text-right">
                                      {b.quantite_restante} {b.unite}
                                      {b.prix_unitaire_dzd !== undefined
                                        ? ` · ${b.prix_unitaire_dzd.toLocaleString('fr-FR')} DA · Total : ${(
                                            Math.round(b.quantite_restante * b.prix_unitaire_dzd * 100) / 100
                                          ).toLocaleString('fr-FR')} DA`
                                        : ''}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (editingBatchId === b.id) {
                                          setEditingBatchId(null);
                                          setEditBatchError(null);
                                        } else {
                                          setEditingBatchId(b.id);
                                          setEditBatchError(null);
                                          setEditBatchProductId(b.product_id);
                                          setEditBatchType(b.type_entree === 'emprunt' ? 'emprunt' : 'achat');
                                          setEditBatchDate(b.date_entree);
                                          setEditBatchQty(String(b.quantite_initiale));
                                          setEditBatchUnit(b.unite);
                                          setEditBatchSupplier(b.fournisseur || '');
                                          setEditBatchPriceMode(b.prix_unitaire_dzd !== undefined ? 'unit' : 'inconnu');
                                          setEditBatchPrice(b.prix_unitaire_dzd !== undefined ? String(b.prix_unitaire_dzd) : '');
                                          setEditBatchBaleKg(b.poids_par_botte_kg !== undefined ? String(b.poids_par_botte_kg) : '');
                                          setEditBatchBaleEst(b.poids_botte_estime !== false);
                                          setEditBatchNotes(b.justificatif || '');
                                        }
                                      }}
                                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                                    >
                                      {editingBatchId === b.id ? (isAr ? 'إغلاق' : 'Fermer') : (isAr ? 'تعديل' : 'Modifier')}
                                    </button>
                                  </div>
                                </div>
                                {editingBatchId === b.id && (() => {
                                  const editProd = products.find(pr => pr.id === editBatchProductId) || p;
                                  const isUntouched = Math.abs(b.quantite_initiale - b.quantite_restante) < 1e-6;
                                  return (
                                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2 text-xs">
                                    {editBatchError && (
                                      <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-lg p-2 text-[11px] font-bold">
                                        {editBatchError}
                                      </div>
                                    )}
                                    <div>
                                      <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                        {isAr ? 'المنتج' : 'Produit acheté'}
                                      </label>
                                      <select
                                        disabled={!isUntouched}
                                        value={editBatchProductId}
                                        onChange={e => {
                                          const nextId = e.target.value;
                                          setEditBatchProductId(nextId);
                                          const np = products.find(pr => pr.id === nextId);
                                          if (np) setEditBatchUnit(np.unite_base);
                                        }}
                                        className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold disabled:bg-gray-100"
                                      >
                                        {products.map(pr => (
                                          <option key={pr.id} value={pr.id}>
                                            {pr.nom}{pr.nom_ar ? ` (${pr.nom_ar})` : ''} — {pr.unite_base}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                      <div>
                                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                          {isAr ? 'النوع' : 'Type'}
                                        </label>
                                        <select
                                          value={editBatchType}
                                          onChange={e => setEditBatchType(e.target.value as 'achat' | 'emprunt')}
                                          className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                                        >
                                          <option value="achat">{isAr ? 'شراء' : 'Achat'}</option>
                                          <option value="emprunt">{isAr ? 'قرض / سلف' : 'Emprunt (voisin)'}</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                          {isAr ? 'التاريخ' : 'Date'}
                                        </label>
                                        <input
                                          type="date"
                                          value={editBatchDate}
                                          onChange={e => setEditBatchDate(e.target.value)}
                                          className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                                        />
                                      </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                      <div>
                                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                          {isAr ? `الكمية (${editBatchUnit})` : `Quantité (${editBatchUnit})`}
                                        </label>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0.01"
                                          value={editBatchQty}
                                          onChange={e => setEditBatchQty(e.target.value)}
                                          className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                          {isAr ? 'الوحدة' : 'Unité'}
                                        </label>
                                        <select
                                          value={editBatchUnit}
                                          onChange={e => setEditBatchUnit(e.target.value as FeedUnit)}
                                          className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                                        >
                                          {editProd.unite_base === 'botte' ? (
                                            <option value="botte">{isAr ? 'بالة (botte)' : 'Botte'}</option>
                                          ) : (
                                            <>
                                              <option value="kg">{isAr ? 'كيلوغرام (kg)' : 'Kilo (kg)'}</option>
                                              <option value="quintal">{isAr ? 'قنطار (100 كغ)' : 'Quintal (100 kg)'}</option>
                                            </>
                                          )}
                                        </select>
                                      </div>
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                        {editBatchType === 'emprunt'
                                          ? isAr ? 'اسم الجار *' : 'Emprunté chez qui ? (voisin) *'
                                          : isAr ? 'المورد (اختياري)' : 'Fournisseur (optionnel)'}
                                      </label>
                                      <input
                                        type="text"
                                        value={editBatchSupplier}
                                        onChange={e => setEditBatchSupplier(e.target.value)}
                                        className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                                      />
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                      <div>
                                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                          {isAr ? 'طريقة التسعير' : 'Mode de prix'}
                                        </label>
                                        <select
                                          value={editBatchPriceMode}
                                          onChange={e => setEditBatchPriceMode(e.target.value as 'unit' | 'total' | 'inconnu')}
                                          className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                                        >
                                          <option value="unit">{uiText('Prix unitaire (DA)')}</option>
                                          <option value="total">{uiText('Prix total (DA)')}</option>
                                          <option value="inconnu">{uiText('Prix à renseigner')}</option>
                                        </select>
                                      </div>
                                      {editBatchPriceMode !== 'inconnu' && (
                                        <div>
                                          <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                            {editBatchPriceMode === 'unit'
                                              ? isAr ? `السعر (دج/${editBatchUnit})` : `Prix (DA/${editBatchUnit})`
                                              : isAr ? 'المبلغ الإجمالي (دج)' : 'Prix total (DA)'}
                                          </label>
                                          <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={editBatchPrice}
                                            onChange={e => setEditBatchPrice(e.target.value)}
                                            className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                                          />
                                        </div>
                                      )}
                                    </div>
                                    {editProd.unite_base === 'botte' && (
                                      <div className="flex items-center gap-2">
                                        <div className="flex-1">
                                          <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                            {isAr ? 'وزن البالة (كغ)' : 'Poids / botte (kg)'}
                                          </label>
                                          <input
                                            type="number"
                                            step="0.1"
                                            min="0.1"
                                            value={editBatchBaleKg}
                                            onChange={e => setEditBatchBaleKg(e.target.value)}
                                            className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white"
                                          />
                                        </div>
                                        <label className="flex items-center gap-1 text-[11px] font-semibold text-gray-700 pt-4">
                                          <input
                                            type="checkbox"
                                            checked={editBatchBaleEst}
                                            onChange={e => setEditBatchBaleEst(e.target.checked)}
                                          />
                                          {uiText('Estimé')}
                                        </label>
                                      </div>
                                    )}
                                    <div>
                                      <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                        {isAr ? 'ملاحظة (اختياري)' : 'Remarque (optionnel)'}
                                      </label>
                                      <input
                                        type="text"
                                        value={editBatchNotes}
                                        onChange={e => setEditBatchNotes(e.target.value)}
                                        className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white"
                                      />
                                    </div>
                                    {(() => {
                                      const eq = Number(editBatchQty.replace(',', '.'));
                                      const ep = Number(editBatchPrice.replace(',', '.'));
                                      if (!Number.isFinite(eq) || eq <= 0 || !Number.isFinite(ep) || ep <= 0 || editBatchPriceMode === 'inconnu') return null;
                                      const eTot = editBatchPriceMode === 'unit' ? Math.round(eq * ep * 100) / 100 : Math.round(ep * 100) / 100;
                                      return (
                                        <p className="text-[11px] font-extrabold text-[#2C5E43]">
                                          {isAr ? 'المجموع' : 'Total'} : {eTot.toLocaleString('fr-FR')} DA
                                        </p>
                                      );
                                    })()}
                                    <div className="flex items-center justify-between gap-2 pt-1">
                                      <div className="flex gap-1.5">
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={async () => {
                                            setBusy(true);
                                            setBanner(null);
                                            setEditBatchError(null);
                                            try {
                                              const rawQ = Number(editBatchQty.replace(',', '.'));
                                              const rawP = editBatchPrice.trim() !== '' ? Number(editBatchPrice.replace(',', '.')) : undefined;
                                              let finalQty = rawQ;
                                              let finalUnitP = editBatchPriceMode === 'unit' ? rawP : undefined;
                                              const finalTotalP = editBatchPriceMode === 'total' ? rawP : undefined;
                                              if (editProd.unite_base === 'kg' && editBatchUnit === 'quintal') {
                                                finalQty = Math.round(rawQ * 100 * 1000) / 1000;
                                                if (finalUnitP !== undefined) finalUnitP = Math.round((finalUnitP / 100) * 10000) / 10000;
                                              } else if (editProd.unite_base === 'quintal' && editBatchUnit === 'kg') {
                                                finalQty = Math.round((rawQ / 100) * 1000) / 1000;
                                                if (finalUnitP !== undefined) finalUnitP = Math.round(finalUnitP * 100 * 100) / 100;
                                              }
                                              await updateFeedBatchAtomic(b.id, {
                                                productId: editBatchProductId,
                                                typeEntree: editBatchType,
                                                dateEntree: editBatchDate,
                                                quantiteInitiale: finalQty,
                                                fournisseur: editBatchSupplier,
                                                prixUnitaireDzd: finalUnitP,
                                                prixTotalDzd: finalTotalP,
                                                clearPrice: editBatchPriceMode === 'inconnu',
                                                poidsParBotteKg:
                                                  editBatchBaleKg.trim() !== ''
                                                    ? Number(editBatchBaleKg.replace(',', '.'))
                                                    : undefined,
                                                poidsBotteEstime: editBatchBaleEst,
                                                justificatif: editBatchNotes
                                              });
                                              setEditingBatchId(null);
                                              setBanner({ type: 'ok', text: 'Achat / emprunt modifié avec succès.' });
                                              await loadAll();
                                            } catch (err: any) {
                                              setEditBatchError(err?.message || 'Erreur lors de la modification.');
                                            } finally {
                                              setBusy(false);
                                            }
                                          }}
                                          className="bg-[#2C5E43] text-white text-[11px] font-bold px-3 py-1.5 rounded-lg"
                                        >
                                          {isAr ? 'حفظ' : 'Enregistrer'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => { setEditingBatchId(null); setEditBatchError(null); }}
                                          className="bg-gray-200 text-gray-700 text-[11px] font-bold px-2.5 py-1.5 rounded-lg"
                                        >
                                          {isAr ? 'إلغاء' : 'Annuler'}
                                        </button>
                                      </div>
                                      {isUntouched && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={async () => {
                                            if (!window.confirm('Supprimer cet achat erroné ?')) return;
                                            setBusy(true);
                                            setBanner(null);
                                            try {
                                              await deleteUnusedFeedBatchAtomic(b.id);
                                              setEditingBatchId(null);
                                              setBanner({ type: 'ok', text: 'Achat supprimé du stock.' });
                                              await loadAll();
                                            } catch (err: any) {
                                              setEditBatchError(err?.message || 'Erreur lors de la suppression.');
                                            } finally {
                                              setBusy(false);
                                            }
                                          }}
                                          className="bg-rose-100 text-rose-700 text-[11px] font-bold px-2.5 py-1.5 rounded-lg"
                                        >
                                          {isAr ? 'حذف' : 'Supprimer'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  );
                                })()}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              );
            })()}

            {(() => {
              const openLoans = batches
                .filter(b => b.type_entree === 'emprunt' && !b.emprunt_rendu)
                .sort((a, b) => a.date_entree.localeCompare(b.date_entree));
              if (openLoans.length === 0) return null;
              return (
                <div className="bg-sky-50 border border-sky-300 rounded-2xl p-3 space-y-2">
                  <h3 className="text-xs font-extrabold text-sky-900 uppercase">
                    {isAr
                      ? `سلف / قروض أعلاف واجبة الإرجاع (${openLoans.length})`
                      : `Emprunts à rendre aux voisins (${openLoans.length})`}
                  </h3>
                  <div className="space-y-1.5">
                    {openLoans.map(b => {
                      const prod = products.find(p => p.id === b.product_id);
                      return (
                        <div
                          key={b.id}
                          className="bg-white rounded-xl p-2.5 border border-sky-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-extrabold text-gray-800">
                              {b.fournisseur || (isAr ? 'جار' : 'Voisin')} ·{' '}
                              {prod ? `${prod.nom}${prod.nom_ar ? ` (${prod.nom_ar})` : ''}` : b.product_id}
                            </p>
                            <p className="text-[11px] text-sky-800 font-bold">
                              {isAr ? 'الكمية الواجب إرجاعها' : 'À rendre'} : {b.quantite_initiale} {b.unite}
                              {b.prix_unitaire_dzd !== undefined
                                ? ` · Équiv. ${(
                                    Math.round(b.quantite_initiale * b.prix_unitaire_dzd * 100) / 100
                                  ).toLocaleString('fr-FR')} DA`
                                : ''}
                              {' · '}
                              <span className="text-gray-500 font-normal">{b.date_entree}</span>
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setBanner(null);
                              try {
                                await markFeedLoanReturnedAtomic(b.id);
                                setBanner({
                                  type: 'ok',
                                  text: `Emprunt auprès de ${b.fournisseur || 'voisin'} marqué comme rendu.`
                                });
                                await loadAll();
                              } catch (err: any) {
                                setBanner({ type: 'err', text: err?.message || 'Erreur.' });
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="bg-sky-700 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex-shrink-0"
                          >
                            {isAr ? "تم الإرجاع" : "Marquer rendu"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {(() => {
              const hiddenBatches = batches
                .filter(b => b.statut === 'inclus_inventaire')
                .sort((a, b) => b.date_entree.localeCompare(a.date_entree));
              if (hiddenBatches.length === 0) return null;
              return (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3 space-y-2">
                  <h3 className="text-xs font-extrabold text-amber-900 uppercase">
                    {isAr
                      ? `مشتريات سابقة مخفية بسبب الجرد الأولي (${hiddenBatches.length})`
                      : `Entrées antérieures remplacées par un inventaire (${hiddenBatches.length})`}
                  </h3>
                  <p className="text-[11px] text-amber-800">
                    {isAr
                      ? "يمكنك استرجاع أي كمية سابقة بنقرة واحدة لإضافتها مجدداً إلى المخزون."
                      : "Vos quantités précédentes ne sont pas perdues : cliquez sur « Réactiver » pour les cumuler à nouveau dans votre stock."}
                  </p>
                  <div className="space-y-1.5">
                    {hiddenBatches.map(b => {
                      const prod = products.find(p => p.id === b.product_id);
                      return (
                        <div
                          key={b.id}
                          className="bg-white rounded-xl p-2.5 border border-amber-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-extrabold text-gray-800">
                              {prod ? `${prod.nom}${prod.nom_ar ? ` (${prod.nom_ar})` : ''}` : b.product_id} —{' '}
                              <span className="text-[#2C5E43]">{b.quantite_initiale} {b.unite}</span>
                            </p>
                            <p className="text-[11px] text-gray-500">
                              {b.date_entree}
                              {b.fournisseur ? ` · ${b.fournisseur}` : ''}
                              {b.prix_unitaire_dzd !== undefined ? ` · ${b.prix_unitaire_dzd} DA` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setBanner(null);
                              try {
                                await reactivateReplacedBatchAtomic(b.id);
                                setBanner({
                                  type: 'ok',
                                  text: `Lot réactivé (+${b.quantite_initiale} ${b.unite} ajoutés au stock).`
                                });
                                await loadAll();
                              } catch (err: any) {
                                setBanner({ type: 'err', text: err?.message || 'Erreur de réactivation.' });
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="bg-[#2C5E43] text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex-shrink-0"
                          >
                            {isAr ? "استرجاع" : "Réactiver"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {tab === 'sorties' && (() => {
          const stockedProductsForOut = products
            .map(p => ({
              p,
              solde:
                Math.round(
                  batches
                    .filter(b => b.product_id === p.id && b.statut === 'actif' && b.quantite_restante > 0)
                    .reduce((s, b) => s + b.quantite_restante, 0) * 1000
                ) / 1000
            }))
            .filter(item => item.solde > 0);
          const selectedOutProd = products.find(p => p.id === outProductId);
          const mealGroups = computeDailyMealGroups(animals, stays, outDate);
          const {
            allAdultOrOlder: allNonQuarantineOlder,
            youngLambsUnder30,
            lactatingEwes: lactatingEwesList,
            nonLactatingFlock: nonLactatingList,
            isLactatingEwe,
            isUnder30DaysLamb: isUnder30Days
          } = mealGroups;
          const baseSelectable = eligible.filter(a => !outLotId || a.etat_sante !== 'quarantaine');
          const selectableAdultsAndOlder = baseSelectable.filter(a => !isUnder30Days(a));
          const nSelected = outAnimalIds.length;
          return (
          <div className="space-y-4">
            <form onSubmit={handleRecordOutflow} className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-gray-800 uppercase">
                  {isAr ? "توزيع العلف اليومي" : "Distribution du jour / Sortie stock"}
                </h3>
                <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setOutMealSlot('matin');
                      setOutTime('07:30');
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold ${
                      outMealSlot === 'matin' ? 'bg-[#2C5E43] text-white' : 'text-slate-600'
                    }`}
                  >
                    {isAr ? 'الصباح' : 'Matin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOutMealSlot('soir');
                      setOutTime('16:30');
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold ${
                      outMealSlot === 'soir' ? 'bg-[#2C5E43] text-white' : 'text-slate-600'
                    }`}
                  >
                    {isAr ? 'المساء' : 'Après-midi / Soir'}
                  </button>
                </div>
              </div>

              <select
                required
                value={outProductId}
                onChange={e => {
                  const id = e.target.value;
                  setOutProductId(id);
                  const pr = products.find(x => x.id === id);
                  if (pr) {
                    setOutQtyUnit(pr.unite_base === 'botte' ? 'botte' : 'kg');
                  }
                }}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
              >
                <option value="">
                  {stockedProductsForOut.length === 0
                    ? isAr ? '-- لا يوجد منتج متوفر في المخزون --' : '-- Aucun produit en stock --'
                    : uiText('-- Choisir un produit en stock --')}
                </option>
                {stockedProductsForOut.map(({ p, solde }) => (
                  <option key={p.id} value={p.id}>
                    {formatProductTitle(p)} — {solde} {p.unite_base}
                  </option>
                ))}
              </select>

              <div className="space-y-1.5 border border-gray-200 rounded-xl p-2.5 bg-slate-50/60">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[11px] font-extrabold text-gray-700">
                    {isAr
                      ? `الحيوانات المستفيدة (${nSelected}) — أكبر من 30 يوماً`
                      : `Animaux servis (${nSelected} sélectionné${nSelected > 1 ? 's' : ''}) · ≥ 30 jours`}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setOutLotId('');
                        setOutAnimalIds(allNonQuarantineOlder.map(a => a.id));
                      }}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2C5E43] text-white"
                    >
                      {isAr ? `كل القطيع (${allNonQuarantineOlder.length})` : `Tout le troupeau (${allNonQuarantineOlder.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOutLotId('');
                        setOutAnimalIds(lactatingEwesList.map(a => a.id));
                      }}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300"
                    >
                      {isAr
                        ? `النعاج المرضعات (${lactatingEwesList.length})`
                        : `Brebis allaitantes (${lactatingEwesList.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOutLotId('');
                        setOutAnimalIds(nonLactatingList.map(a => a.id));
                      }}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"
                    >
                      {isAr
                        ? `بدون رضاعة (${nonLactatingList.length})`
                        : `Autres sans allaitement (${nonLactatingList.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOutLotId('');
                        setOutAnimalIds([]);
                      }}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-200 text-gray-700"
                    >
                      {isAr ? 'إلغاء الكل' : 'Tout décocher'}
                    </button>
                  </div>
                </div>
                <select
                  value={outLotId}
                  onChange={e => {
                    setOutLotId(e.target.value);
                    const lot = lots.find(l => String(l.id) === e.target.value);
                    setOutAnimalIds(
                      lot
                        ? lot.animal_ids.filter(id =>
                            eligible.some(a => a.id === id && a.etat_sante !== 'quarantaine' && !isUnder30Days(a))
                          )
                        : []
                    );
                  }}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs font-semibold bg-white"
                >
                  <option value="">{isAr ? "أو اختر مجموعة (اختياري)" : "Ou sélectionner par lot (optionnel)"}</option>
                  {lots.map(l => (
                    <option key={l.id} value={l.id}>{l.nom} ({l.animal_ids.length} {isAr ? "رأس" : "têtes"})</option>
                  ))}
                </select>
                {selectableAdultsAndOlder.length > 0 && (
                  <div className="max-h-32 overflow-y-auto flex flex-wrap gap-1.5 pt-1">
                    {selectableAdultsAndOlder.map(a => {
                      const checked = outAnimalIds.includes(a.id);
                      const tag = getAnimalDisplayTag(a);
                      const badge =
                        a.etat_sante === 'quarantaine'
                          ? isAr ? ' · الحجر الصحي' : ' · Quarantaine'
                          : isLactatingEwe(a)
                          ? isAr ? ' · مرضعة' : ' · Allaitante'
                          : a.origine === 'pret'
                          ? ' · Prêt'
                          : a.origine === 'pension'
                          ? ' · Pension'
                          : a.est_gestante
                          ? ' · Gest.'
                          : '';
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() =>
                            setOutAnimalIds(prev =>
                              checked ? prev.filter(id => id !== a.id) : [...prev, a.id]
                            )
                          }
                          className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                            checked
                              ? 'bg-[#2C5E43] text-white border-[#2C5E43]'
                              : 'bg-white text-gray-700 border-gray-300'
                          }`}
                        >
                          {tag}{badge}
                        </button>
                      );
                    })}
                  </div>
                )}
                {youngLambsUnder30.length > 0 && (
                  <div className="pt-1.5 mt-1 border-t border-gray-200 text-[10px] text-amber-800 bg-amber-50/70 rounded-lg px-2 py-1">
                    <span className="font-extrabold">
                      {isAr
                        ? `حملان أقل من 30 يوماً (رضاعة فقط) : ${youngLambsUnder30.length}`
                        : `Agneaux < 30 jours (allaitement uniquement) : ${youngLambsUnder30.length}`}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                    {isAr ? 'تاريخ الوجبة' : 'Date du repas'}
                  </label>
                  <input
                    type="date"
                    required
                    value={outDate}
                    onChange={e => { setOutDate(e.target.value); setOutLotId(''); setOutAnimalIds([]); }}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                    {isAr ? 'وقت الوجبة' : 'Heure du repas'}
                  </label>
                  <input
                    type="time"
                    required
                    value={outTime}
                    onChange={e => setOutTime(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  placeholder={`Quantité (${outQtyUnit})`}
                  value={outQty}
                  onChange={e => setOutQty(e.target.value)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                />
                <select
                  value={outQtyUnit}
                  onChange={e => setOutQtyUnit(e.target.value as FeedUnit)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                >
                  {selectedOutProd?.unite_base === 'botte' ? (
                    <option value="botte">Botte</option>
                  ) : (
                    <>
                      <option value="kg">kg</option>
                      <option value="quintal">quintal</option>
                    </>
                  )}
                </select>
              </div>

              {selectedOutProd && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedOutProd.unite_base === 'botte' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => { setOutQtyUnit('botte'); setOutQty('0.167'); }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900"
                      >
                        1/6 botte (0,17)
                      </button>
                      <button
                        type="button"
                        onClick={() => { setOutQtyUnit('botte'); setOutQty('0.333'); }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900"
                      >
                        1/3 botte (0,33)
                      </button>
                      <button
                        type="button"
                        onClick={() => { setOutQtyUnit('botte'); setOutQty('0.5'); }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900"
                      >
                        1/2 botte (0,5)
                      </button>
                      <button
                        type="button"
                        onClick={() => { setOutQtyUnit('botte'); setOutQty('1'); }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900"
                      >
                        1 botte
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={nSelected === 0}
                        onClick={() => {
                          setOutQtyUnit('kg');
                          setOutQty(String(Math.round(nSelected * 0.4 * 1000) / 1000));
                        }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-900 disabled:opacity-40"
                      >
                        400 g × {nSelected} tête{nSelected > 1 ? 's' : ''} ({Math.round(nSelected * 0.4 * 100) / 100} kg)
                      </button>
                      <button
                        type="button"
                        disabled={nSelected === 0}
                        onClick={() => {
                          setOutQtyUnit('kg');
                          setOutQty(String(Math.round(nSelected * 0.8 * 1000) / 1000));
                        }}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-900 disabled:opacity-40"
                      >
                        800 g × {nSelected} tête{nSelected > 1 ? 's' : ''} ({Math.round(nSelected * 0.8 * 100) / 100} kg)
                      </button>
                    </>
                  )}
                </div>
              )}

              <input
                type="text"
                placeholder={isAr ? "ملاحظات (مثال: نعاج مرضعات، تغذية مسائية...)" : "Remarque (ex : brebis allaitantes, ration soir...)"}
                value={outNotes}
                onChange={e => setOutNotes(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full bg-[#2C5E43] text-white font-bold py-2.5 rounded-xl text-xs"
              >
                {isAr ? "تأكيد التوزيع (خصم من المخزون)" : "Valider cette distribution (débit FIFO)"}
              </button>
            </form>

            <div className="space-y-2">
              <h3 className="text-xs font-extrabold text-gray-700 uppercase">{uiText("Historique des mouvements (")}{movements.length})</h3>
              {movements.slice(0, 30).map(m => {
                const prod = products.find(p => p.id === m.product_id);
                const isEditingThis = editingOutId === m.id;
                return (
                  <div key={m.id} className="bg-white rounded-xl p-3 border border-gray-200 text-xs space-y-2">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <p className="font-extrabold text-gray-800">
                          {m.type_mouvement.toUpperCase()} · {prod?.nom || m.product_id} —{' '}
                          {m.unite === 'quintal'
                            ? `${Math.round(m.quantite * 100 * 100) / 100} kg (${m.quantite} q)`
                            : `${m.quantite} ${m.unite}`}
                        </p>
                        <p className="text-gray-500">
                          {m.date_mouvement}
                          {m.cout_total_dzd !== undefined ? ` · ${m.cout_total_dzd.toFixed(2)} DA` : ''}
                          {m.groupe_label ? ` · ${m.groupe_label}` : ''}
                        </p>
                        {m.motif && <p className="text-[11px] text-gray-400">{m.motif}</p>}
                        {m.est_annule && <span className="text-rose-700 font-bold">{uiText("Annulé par mouvement inverse")}</span>}
                      </div>
                      {m.type_mouvement === 'sortie' && !m.est_annule && (
                        <div className="flex gap-1 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingThis) {
                                setEditingOutId(null);
                                return;
                              }
                              setEditingOutId(m.id);
                              setEditOutProductId(m.product_id);
                              const txt = `${m.motif || ''} ${m.groupe_label || ''}`;
                              const isSoir = /apr[eè]s-midi|soir/i.test(txt);
                              setEditOutMealSlot(isSoir ? 'soir' : 'matin');
                              setEditOutDate(m.date_mouvement);
                              const timeMatch = txt.match(/\b(\d{2}:\d{2})\b/);
                              setEditOutTime(timeMatch ? timeMatch[1] : isSoir ? '16:30' : '07:30');
                              if (prod?.unite_base === 'quintal') {
                                setEditOutUnit('kg');
                                setEditOutQty(String(Math.round(m.quantite * 100 * 1000) / 1000));
                              } else {
                                setEditOutUnit(m.unite);
                                setEditOutQty(String(m.quantite));
                              }
                              const cleanedNote = (m.motif || '')
                                .replace(/^(Matin|Après-midi \/ Soir)\s*·?\s*/i, '')
                                .replace(/à\s*\d{2}:\d{2}\s*·?\s*/i, '')
                                .trim();
                              setEditOutNotes(cleanedNote);
                            }}
                            className="text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-2 py-1 rounded-lg"
                          >
                            {isEditingThis ? (isAr ? 'إغلاق' : 'Fermer') : (isAr ? 'تعديل' : 'Modifier')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReverseOutflow(m.id)}
                            className="text-[11px] bg-rose-100 text-rose-700 font-bold px-2 py-1 rounded-lg"
                          >
                            {uiText("Annuler")}
                          </button>
                        </div>
                      )}
                    </div>

                    {isEditingThis && (
                      <form
                        onSubmit={e => void handleSaveEditedOutflow(e, m)}
                        className="pt-2 border-t border-gray-200 space-y-2 bg-slate-50 rounded-lg p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-extrabold text-slate-600 uppercase">
                            {isAr ? 'تعديل الوجبة' : 'Modifier ce repas'}
                          </span>
                          <div className="flex gap-1 bg-white p-0.5 rounded-lg border border-gray-200">
                            <button
                              type="button"
                              onClick={() => {
                                setEditOutMealSlot('matin');
                                setEditOutTime('07:30');
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                editOutMealSlot === 'matin' ? 'bg-[#2C5E43] text-white' : 'text-slate-600'
                              }`}
                            >
                              Matin
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditOutMealSlot('soir');
                                setEditOutTime('16:30');
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                editOutMealSlot === 'soir' ? 'bg-[#2C5E43] text-white' : 'text-slate-600'
                              }`}
                            >
                              Après-midi
                            </button>
                          </div>
                        </div>

                        <select
                          value={editOutProductId}
                          onChange={e => {
                            const id = e.target.value;
                            setEditOutProductId(id);
                            const pr = products.find(x => x.id === id);
                            if (pr) setEditOutUnit(pr.unite_base === 'botte' ? 'botte' : 'kg');
                          }}
                          className="w-full border border-gray-300 rounded-lg p-1.5 text-xs font-semibold bg-white"
                        >
                          {products.map(p => (
                            <option key={p.id} value={p.id}>
                              {formatProductTitle(p)} ({p.unite_base})
                            </option>
                          ))}
                        </select>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500">Date</label>
                            <input
                              type="date"
                              required
                              value={editOutDate}
                              onChange={e => setEditOutDate(e.target.value)}
                              className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500">Heure</label>
                            <input
                              type="time"
                              required
                              value={editOutTime}
                              onChange={e => setEditOutTime(e.target.value)}
                              className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            required
                            value={editOutQty}
                            onChange={e => setEditOutQty(e.target.value)}
                            className="border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                          />
                          <select
                            value={editOutUnit}
                            onChange={e => setEditOutUnit(e.target.value as FeedUnit)}
                            className="border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                          >
                            {products.find(p => p.id === editOutProductId)?.unite_base === 'botte' ? (
                              <option value="botte">Botte</option>
                            ) : (
                              <>
                                <option value="kg">kg</option>
                                <option value="quintal">quintal</option>
                              </>
                            )}
                          </select>
                        </div>

                        <input
                          type="text"
                          value={editOutNotes}
                          onChange={e => setEditOutNotes(e.target.value)}
                          placeholder="Remarque (optionnel)"
                          className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white"
                        />

                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={busy}
                            className="flex-1 bg-[#2C5E43] text-white font-bold py-1.5 rounded-lg text-xs"
                          >
                            Enregistrer les modifications
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOutId(null)}
                            className="px-3 bg-gray-200 text-gray-700 font-bold py-1.5 rounded-lg text-xs"
                          >
                            Annuler
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          );
        })()}

        {tab === 'pensions' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-2">
              <h2 className="text-sm font-extrabold text-gray-800">
                {isAr ? `الحيوانات المستضافة (${stays.length})` : `Animaux hébergés (${stays.length})`}
              </h2>
              <button
                type="button"
                onClick={() => setShowStayForm(v => !v)}
                className="bg-[#2C5E43] text-white text-xs font-bold px-3 py-1.5 rounded-lg"
              >
                {showStayForm ? uiText('Fermer') : isAr ? '+ إضافة حيوان مستضاف' : '+ Enregistrer un animal hébergé'}
              </button>
            </div>

            {showStayForm && (
              <form onSubmit={handleRegisterStay} className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 shadow-sm">
                <h3 className="text-xs font-extrabold text-gray-700 uppercase">
                  {isAr ? "تسجيل حيوان مستضاف أو مستعار" : "Enregistrer un animal hébergé (pension / prêt)"}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder={isAr ? 'رقم الحلقة أو اسم تعريفي (اختياري)' : 'Boucle ou repère (optionnel)'}
                    value={stayNewTag}
                    onChange={e => setStayNewTag(e.target.value)}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  />
                  <select
                    value={stayNewSexe}
                    onChange={e => setStayNewSexe(e.target.value as 'femelle' | 'male')}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                  >
                    <option value="femelle">{isAr ? 'أنثى (نعجة)' : 'Femelle (Brebis)'}</option>
                    <option value="male">{isAr ? 'ذكر (كبش)' : 'Mâle (Bélier)'}</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder={isAr ? 'الوزن التقريبي (كغ — اختياري)' : 'Poids (kg — optionnel)'}
                    value={stayNewPoids}
                    onChange={e => setStayNewPoids(e.target.value)}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    placeholder={isAr ? 'السلالة' : 'Race'}
                    value={stayNewRace}
                    onChange={e => setStayNewRace(e.target.value)}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={stayType}
                    onChange={e => {
                      const next = e.target.value as 'heberge_pension' | 'pret_reproduction';
                      setStayType(next);
                      setStayBilling(next === 'pret_reproduction' ? 'gratuit_pret' : 'facturable_pension');
                    }}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                  >
                    <option value="heberge_pension">{isAr ? "إيواء حيوان للغير (بانسيون)" : "Pension (hébergement tiers)"}</option>
                    <option value="pret_reproduction">{uiText("Prêt reproduction (ex: bélier)")}</option>
                  </select>
                  <select
                    value={stayBilling}
                    onChange={e => setStayBilling(e.target.value as BillingAgreement)}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold bg-white"
                  >
                    <option value="facturable_pension">{uiText("Facturable (pension)")}</option>
                    <option value="gratuit_pret">{uiText("Gratuit (prêt)")}</option>
                    <option value="non_facturable_ferme">{uiText("Non facturable")}</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    list="owners-list"
                    placeholder={uiText("Nom du propriétaire")}
                    value={stayOwner}
                    onChange={e => setStayOwner(e.target.value)}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  />
                  <input
                    type="date"
                    required
                    value={stayStartDate}
                    onChange={e => setStayStartDate(e.target.value)}
                    className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                  />
                </div>
                <input
                  type="text"
                  placeholder={uiText("Notes (optionnel)")}
                  value={stayNotes}
                  onChange={e => setStayNotes(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full bg-[#2C5E43] text-white font-bold py-2.5 rounded-xl text-xs"
                >
                  {isAr ? "حفظ فترة الإيواء" : "Enregistrer le séjour"}
                </button>
              </form>
            )}

            <div className="space-y-2">
              {stays.length === 0 ? (
                <p className="text-xs text-gray-500 bg-white rounded-xl p-4 border border-gray-200">
                  {isAr
                    ? "لا يوجد أي حيوان مستضاف حالياً. انقر على (+) أعلاه لإضافة حيوان."
                    : "Aucun animal hébergé pour le moment. Cliquez sur « + Enregistrer un animal hébergé » ci-dessus."}
                </p>
              ) : (
                stays.map(s => {
                  const an = animalMap.get(s.animal_id);
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        if (an) setSelectedHostedAnimal(an);
                      }}
                      className={`bg-white rounded-xl p-3 border border-gray-200 text-xs flex justify-between items-center gap-2 transition-colors ${
                        an ? 'cursor-pointer hover:border-[#2C5E43] active:bg-slate-50' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-extrabold text-gray-800">
                          {an ? getAnimalDisplayTag(an) : s.animal_id} · {s.proprietaire_nom}
                        </p>
                        <p className="text-gray-500">
                          {s.type_propriete === 'pret_reproduction'
                            ? isAr ? 'قرض للتكاثر' : 'Prêt reproduction'
                            : isAr ? 'إيواء (بانسيون)' : 'Pension'}{' '}
                          ·{' '}
                          {s.accord_facturation === 'gratuit_pret'
                            ? isAr ? 'مجاني' : 'Gratuit'
                            : s.accord_facturation === 'facturable_pension'
                            ? isAr ? 'قابل للفوترة' : 'Facturable'
                            : isAr ? 'غير مفوتر' : 'Non facturable'}{' '}
                          {uiText("· Depuis")} {s.date_entree}
                          {s.date_restitution ? ` → Restitué le ${s.date_restitution}` : ' (Présent)'}
                        </p>
                        {an && (
                          <p className="text-[10px] text-[#2C5E43] font-bold mt-0.5">
                            {isAr ? 'اضغط لفتح بطاقة الحيوان' : 'Cliquer pour ouvrir la fiche de l’animal'}
                          </p>
                        )}
                      </div>
                      {s.statut_sejour === 'present' && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            void handleRestituteStay(s.id);
                          }}
                          className="bg-amber-100 text-amber-800 font-bold px-2.5 py-1 rounded-lg text-[11px] flex-shrink-0"
                        >
                          {isAr ? "إرجاع الحيوان" : "Restituer"}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <datalist id="owners-list">
              {ownerNames.map(n => (
                <option key={n} value={n} />
              ))}
            </datalist>

            <form onSubmit={handleRecordSettlement} className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 shadow-sm">
              <h3 className="text-xs font-extrabold text-gray-700 uppercase">{isAr ? "تسجيل الرسوم المتفق عليها أو التسديد" : "Enregistrer frais convenus / règlement"}</h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  list="owners-list"
                  placeholder={isAr ? "المالك" : "Propriétaire"}
                  value={settleOwner}
                  onChange={e => setSettleOwner(e.target.value)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                />
                <input
                  type="date"
                  required
                  value={settleDate}
                  onChange={e => setSettleDate(e.target.value)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={settleType}
                  onChange={e => setSettleType(e.target.value as OwnerSettlementRecord['type_operation'])}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                >
                  <option value="reglement_argent">{uiText("Paiement espèces")}</option>
                  <option value="reglement_nature">{uiText("Règlement en nature")}</option>
                  <option value="frais_convenus">{uiText("Frais convenus")}</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder={uiText("Montant (DA)")}
                  value={settleAmount}
                  onChange={e => setSettleAmount(e.target.value)}
                  className="border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                />
              </div>
              <input
                type="text"
                required
                placeholder={uiText("Description (ex: Avance espèces, 10 bottes foin...)")}
                value={settleDesc}
                onChange={e => setSettleDesc(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full bg-[#2C5E43] text-white font-bold py-2 rounded-xl text-xs"
              >
                {isAr ? "تسجيل العملية" : "Enregistrer l'opération"}
              </button>
            </form>

            {ownerNames.length > 0 && (
              <div className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 shadow-sm">
                <h3 className="text-xs font-extrabold text-gray-700 uppercase">{uiText("Relevé de compte propriétaire")}</h3>
                <select
                  value={selectedStatementOwner}
                  onChange={e => setSelectedStatementOwner(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2 text-xs font-semibold"
                >
                  <option value="">{uiText("-- Sélectionner un propriétaire --")}</option>
                  {ownerNames.map(n => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={statementFrom}
                    onChange={e => setStatementFrom(e.target.value)}
                    className="border border-gray-300 rounded-lg p-2 text-xs"
                  />
                  <input
                    type="date"
                    value={statementTo}
                    onChange={e => setStatementTo(e.target.value)}
                    className="border border-gray-300 rounded-lg p-2 text-xs"
                  />
                </div>
                {statement && (
                  <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
                    <p className="font-extrabold text-gray-800">
                      {statement.proprietaireNom} — {statement.activeStaysCount} {uiText("séjour(s) présent(s) ·")} {statement.restitutedStaysCount} {uiText("restitué(s)")}
                    </p>
                    <p>{uiText("Aliments imputés (")}{statement.totalFeedQuantityKg} {uiText("kg) :")} <strong>{statement.totalFeedCostDzd.toFixed(2)} {uiText("DA")}</strong></p>
                    <p>{uiText("Frais convenus :")} <strong>{statement.totalAgreedFeesDzd.toFixed(2)} {uiText("DA")}</strong></p>
                    <p>{uiText("Règlements reçus :")} <strong>{statement.totalPaidDzd.toFixed(2)} {uiText("DA")}</strong> {uiText("(espèces :")} {statement.totalPaidCashDzd.toFixed(2)} {uiText("DA · nature :")} {statement.totalPaidInKindDzd.toFixed(2)} {uiText("DA)")}</p>
                    <p className="text-sm font-black text-[#2C5E43]">
                      {uiText("Solde dû :")} {statement.soldeDuDzd.toFixed(2)} {uiText("DA")}
                    </p>
                    {statement.hasUnknownFeedCost && (
                      <p className="text-amber-700 font-semibold">
                        {uiText("⚠️ Certaines imputations n'ont pas encore de prix unitaire renseigné.")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {selectedHostedAnimal && (
        <AnimalEditModal
          animal={selectedHostedAnimal}
          onClose={() => setSelectedHostedAnimal(null)}
          onSaved={() => {
            setSelectedHostedAnimal(null);
            void loadAll();
          }}
        />
      )}
    </div>
  );
};
