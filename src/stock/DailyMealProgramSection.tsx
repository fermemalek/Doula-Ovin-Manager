// src/stock/DailyMealProgramSection.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, Edit3, RotateCcw, Sun, Sunset, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import {
  db,
  type Animal,
  type AnimalStayRecord,
  type FeedProductRecord,
  type FeedStockBatchRecord,
  type FeedStockMovementRecord,
  type FeedUnit,
  type Lot
} from '../db';
import { groupLots } from '../quarantine';
import { useLanguage } from '../context/LanguageContext';
import { getTodayLocalYmd } from '../utils/gestation';
import {
  ensureDefaultAndIngredientFeedProducts,
  recordFeedOutflowAtomic,
  reverseFeedOutflowAtomic,
  updateFeedOutflowAtomic
} from './feedStockEngine';
import {
  computeDailyMealGroups,
  computeSlotPlannedQuantity,
  getMealMovementIdForDate,
  getProductStockBalance,
  inferFeedKindFromProduct,
  loadDailyMealProgram,
  resetDailyMealProgram,
  resolveProductForMealSlot,
  saveDailyMealProgram,
  type DailyMealGroupKind,
  type DailyMealPeriod,
  type DailyMealQtyMode,
  type DailyMealSlotConfig
} from './dailyMealProgram';

interface DailyMealProgramSectionProps {
  onOpenManualDistribution?: () => void;
  openAddTrigger?: number;
}

const extractTimeFromText = (text?: string): string => {
  if (!text) return '';
  const m = text.match(/\b(\d{2}:\d{2})\b/);
  return m ? m[1] : '';
};

export const DailyMealProgramSection: React.FC<DailyMealProgramSectionProps> = ({
  onOpenManualDistribution,
  openAddTrigger = 0
}) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const todayYmd = getTodayLocalYmd();

  const [slots, setSlots] = useState<DailyMealSlotConfig[]>(() => loadDailyMealProgram());
  const [products, setProducts] = useState<FeedProductRecord[]>([]);
  const [batches, setBatches] = useState<FeedStockBatchRecord[]>([]);
  const [todayMovements, setTodayMovements] = useState<FeedStockMovementRecord[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [stays, setStays] = useState<AnimalStayRecord[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [expanded, setExpanded] = useState(true);
  const [showDoneMorning, setShowDoneMorning] = useState(false);
  const [showDoneEvening, setShowDoneEvening] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Formulaire d'ajout d'un nouveau menu automatique
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPeriode, setNewPeriode] = useState<DailyMealPeriod>('matin');
  const [newGroupKind, setNewGroupKind] = useState<DailyMealGroupKind>('sans_allaitement');
  const [newLotId, setNewLotId] = useState('');
  const [newProductId, setNewProductId] = useState('');
  const [newHeure, setNewHeure] = useState('07:30');
  const [newQtyMode, setNewQtyMode] = useState<DailyMealQtyMode>('fixe');
  const [newQtyVal, setNewQtyVal] = useState('0.333');
  const [newQtyUnit, setNewQtyUnit] = useState<FeedUnit>('botte');
  const [newTitre, setNewTitre] = useState('');

  // Édition de la règle d'un créneau du programme
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [editSlotProductId, setEditSlotProductId] = useState('');
  const [editSlotHeure, setEditSlotHeure] = useState('07:30');
  const [editSlotQtyMode, setEditSlotQtyMode] = useState<DailyMealQtyMode>('fixe');
  const [editSlotQtyVal, setEditSlotQtyVal] = useState('');
  const [editSlotQtyUnit, setEditSlotQtyUnit] = useState<FeedUnit>('botte');
  const [editSlotActif, setEditSlotActif] = useState(true);

  // Édition d'un repas déjà validé aujourd'hui
  const [editingDoneMovId, setEditingDoneMovId] = useState<string | null>(null);
  const [editDoneProductId, setEditDoneProductId] = useState('');
  const [editDoneTime, setEditDoneTime] = useState('07:30');
  const [editDoneQty, setEditDoneQty] = useState('');
  const [editDoneUnit, setEditDoneUnit] = useState<FeedUnit>('kg');
  const [editDoneNote, setEditDoneNote] = useState('');

  const loadData = useCallback(async () => {
    await ensureDefaultAndIngredientFeedProducts();
    const [p, b, m, a, s, l] = await Promise.all([
      db.feed_products.toArray(),
      db.feed_stock_batches.toArray(),
      db.feed_stock_movements
        .where('date_mouvement')
        .equals(todayYmd)
        .toArray(),
      db.animals.toArray(),
      db.animal_stays.toArray(),
      groupLots()
    ]);
    setProducts(p.filter(x => !x.archive));
    setBatches(b);
    setTodayMovements(m.filter(x => x.type_mouvement === 'sortie' && !x.est_annule));
    setAnimals(a);
    setStays(s);
    setLots(l);
  }, [todayYmd]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (openAddTrigger > 0) {
      setExpanded(true);
      setShowAddForm(true);
    }
  }, [openAddTrigger]);

  const groups = computeDailyMealGroups(animals, stays, todayYmd);
  const movById = new Map(todayMovements.map(m => [m.id, m]));

  const resolveTargetAnimals = (slot: DailyMealSlotConfig): Animal[] => {
    if (slot.groupKind === 'allaitantes') return groups.lactatingEwes;
    if (slot.groupKind === 'tout_troupeau') return groups.allAdultOrOlder;
    if (slot.groupKind === 'lot' && slot.lotId !== undefined) {
      const lot = lots.find(l => l.id === slot.lotId);
      if (!lot) return [];
      const set = new Set(lot.animal_ids);
      return groups.allAdultOrOlder.filter(a => set.has(a.id));
    }
    return groups.nonLactatingFlock;
  };

  const resolveGroupLabel = (slot: DailyMealSlotConfig, count: number): string => {
    if (slot.titre?.trim()) return `${slot.titre.trim()} (${count} tête${count > 1 ? 's' : ''})`;
    if (slot.groupKind === 'allaitantes') {
      return isAr
        ? `النعاج المرضعات (${count})`
        : `Brebis allaitantes (${count} tête${count > 1 ? 's' : ''})`;
    }
    if (slot.groupKind === 'tout_troupeau') {
      return isAr
        ? `كل القطيع (${count})`
        : `Tout le troupeau (${count} tête${count > 1 ? 's' : ''})`;
    }
    if (slot.groupKind === 'lot' && slot.lotId !== undefined) {
      const lot = lots.find(l => l.id === slot.lotId);
      return `${lot?.nom || 'Lot'} (${count} tête${count > 1 ? 's' : ''})`;
    }
    return isAr
      ? `باقي القطيع بدون رضاعة (${count})`
      : `Troupeau sans allaitement (${count} tête${count > 1 ? 's' : ''})`;
  };

  const handleAddCustomSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProductId) {
      setBanner({ type: 'err', text: 'Choisissez un produit en stock.' });
      return;
    }
    const val = Number(newQtyVal.replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) {
      setBanner({ type: 'err', text: 'Indiquez une quantité valide (> 0).' });
      return;
    }
    if (newGroupKind === 'lot' && !newLotId) {
      setBanner({ type: 'err', text: 'Sélectionnez un lot.' });
      return;
    }
    const chosenProd = products.find(p => p.id === newProductId);
    const inferredKind = inferFeedKindFromProduct(chosenProd);
    const created: DailyMealSlotConfig = {
      id: `custom-${Date.now().toString(36)}`,
      periode: newPeriode,
      feedKind: inferredKind,
      groupKind: newGroupKind,
      lotId: newGroupKind === 'lot' ? Number(newLotId) : undefined,
      titre: newTitre.trim() || undefined,
      isCustom: true,
      heure: newHeure || (newPeriode === 'matin' ? '07:30' : '16:30'),
      productHint:
        inferredKind === 'concentre'
          ? 'concentre'
          : newGroupKind === 'allaitantes'
          ? 'luzerne'
          : 'paille',
      productId: newProductId,
      qtyMode: newQtyMode,
      qtyValue: val,
      qtyUnit: newQtyMode === 'g_par_tete' ? 'kg' : newQtyUnit,
      actif: true
    };
    const next = [...slots, created];
    setSlots(next);
    saveDailyMealProgram(next);
    setShowAddForm(false);
    setNewProductId('');
    setNewTitre('');
    setBanner({ type: 'ok', text: 'Nouveau menu automatique ajouté au programme quotidien.' });
  };

  const handleDeleteSlot = (slotId: string) => {
    if (!window.confirm('Supprimer ce menu du programme quotidien ?')) return;
    const next = slots.filter(s => s.id !== slotId);
    setSlots(next);
    saveDailyMealProgram(next);
    setEditingSlotId(null);
    setBanner({ type: 'ok', text: 'Menu supprimé du programme.' });
  };

  const handleReloadDefaultTemplate = () => {
    if (!window.confirm('Recharger le modèle par défaut (8 repas : Paille / Luzerne / Concentré) ?')) return;
    const defaults = resetDailyMealProgram();
    setSlots(defaults);
    setEditingSlotId(null);
    setBanner({ type: 'ok', text: 'Modèle 8 repas rechargé.' });
  };

  // Masque automatiquement les menus "Brebis allaitantes" quand il n'y a aucune brebis allaitante active aujourd'hui
  const isSlotVisibleToday = (slot: DailyMealSlotConfig): boolean => {
    if (
      slot.groupKind === 'allaitantes' &&
      groups.lactatingEwes.length === 0 &&
      !movById.has(getMealMovementIdForDate(todayYmd, slot.id))
    ) {
      return false;
    }
    return true;
  };

  const visibleSlots = slots.filter(isSlotVisibleToday);
  const hiddenLactatingCount = slots.length - visibleSlots.length;
  const activeSlots = visibleSlots.filter(s => s.actif);
  const doneCount = activeSlots.filter(s => movById.has(getMealMovementIdForDate(todayYmd, s.id))).length;

  const stockedProducts = products
    .map(p => ({ p, solde: getProductStockBalance(p.id, batches) }))
    .filter(item => item.solde > 0);

  const handleValidateSlot = async (slot: DailyMealSlotConfig) => {
    const targetAnimals = resolveTargetAnimals(slot);
    if (targetAnimals.length === 0) {
      setBanner({
        type: 'err',
        text:
          slot.groupKind === 'allaitantes'
            ? 'Aucune brebis allaitante active aujourd’hui.'
            : 'Aucun animal éligible dans ce groupe aujourd’hui.'
      });
      return;
    }

    const prod = resolveProductForMealSlot(slot, products, batches);
    if (!prod) {
      setBanner({
        type: 'err',
        text: 'Aucun produit correspondant trouvé. Cliquez sur « Modifier » pour choisir le produit en stock.'
      });
      return;
    }

    const { qtyInBaseUnit, displayText } = computeSlotPlannedQuantity(
      slot,
      targetAnimals.length,
      prod
    );
    if (qtyInBaseUnit <= 0) {
      setBanner({ type: 'err', text: 'Quantité invalide pour ce repas.' });
      return;
    }

    setBusyId(slot.id);
    setBanner(null);
    try {
      const periodLabel = slot.periode === 'matin' ? 'Matin' : 'Après-midi / Soir';
      const groupLabel = resolveGroupLabel(slot, targetAnimals.length);
      const feedLabel = slot.feedKind === 'fourrage' ? 'Fourrage' : 'Concentré';
      const movementId = getMealMovementIdForDate(todayYmd, slot.id);

      const res = await recordFeedOutflowAtomic({
        movementId,
        productId: prod.id,
        dateMouvement: todayYmd,
        quantite: qtyInBaseUnit,
        groupeLabel: `${periodLabel} à ${slot.heure} · ${groupLabel}`,
        beneficiaireAnimalIds: targetAnimals.map(a => a.id),
        motif: `${periodLabel} · à ${slot.heure} · ${feedLabel} (${displayText})`
      });
      setBanner({
        type: 'ok',
        text: res.alreadyExists
          ? 'Repas déjà validé aujourd’hui.'
          : `Repas validé : ${prod.nom} — ${displayText} débités du stock.`
      });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de la validation du repas.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleValidateBatch = async (targetSlots: DailyMealSlotConfig[], label: string) => {
    const pending = targetSlots.filter(
      s => s.actif && !movById.has(getMealMovementIdForDate(todayYmd, s.id))
    );
    if (pending.length === 0) {
      setBanner({ type: 'ok', text: `Tous les repas (${label}) sont déjà validés aujourd’hui.` });
      return;
    }

    setBusyId(`batch-${label}`);
    setBanner(null);
    let okCount = 0;
    const errors: string[] = [];

    try {
      for (const slot of pending) {
        const targetAnimals = resolveTargetAnimals(slot);
        if (targetAnimals.length === 0) {
          errors.push(`${resolveGroupLabel(slot, 0)} : 0 animal`);
          continue;
        }
        const prod = resolveProductForMealSlot(slot, products, batches);
        if (!prod) {
          errors.push(`${slot.feedKind} (${slot.periode}) : produit non défini`);
          continue;
        }
        const { qtyInBaseUnit, displayText } = computeSlotPlannedQuantity(
          slot,
          targetAnimals.length,
          prod
        );
        if (qtyInBaseUnit <= 0) continue;

        try {
          const periodLabel = slot.periode === 'matin' ? 'Matin' : 'Après-midi / Soir';
          const groupLabel = resolveGroupLabel(slot, targetAnimals.length);
          const feedLabel = slot.feedKind === 'fourrage' ? 'Fourrage' : 'Concentré';
          const movementId = getMealMovementIdForDate(todayYmd, slot.id);

          const res = await recordFeedOutflowAtomic({
            movementId,
            productId: prod.id,
            dateMouvement: todayYmd,
            quantite: qtyInBaseUnit,
            groupeLabel: `${periodLabel} à ${slot.heure} · ${groupLabel}`,
            beneficiaireAnimalIds: targetAnimals.map(a => a.id),
            motif: `${periodLabel} · à ${slot.heure} · ${feedLabel} (${displayText})`
          });
          if (!res.alreadyExists) okCount++;
        } catch (err: any) {
          errors.push(`${prod.nom} : ${err?.message || 'erreur'}`);
        }
      }

      if (errors.length === 0) {
        setBanner({
          type: 'ok',
          text: `${okCount} repas validé${okCount > 1 ? 's' : ''} (${label}) et débité${okCount > 1 ? 's' : ''} du stock.`
        });
      } else {
        setBanner({
          type: okCount > 0 ? 'ok' : 'err',
          text: `${okCount} repas validé${okCount > 1 ? 's' : ''}. Ignoré(s) : ${errors.join(' · ')}`
        });
      }
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const openSlotEditor = (slot: DailyMealSlotConfig) => {
    const resolved = resolveProductForMealSlot(slot, products, batches);
    setEditingDoneMovId(null);
    setEditingSlotId(slot.id);
    setEditSlotProductId(slot.productId || resolved?.id || '');
    setEditSlotHeure(slot.heure);
    setEditSlotQtyMode(slot.qtyMode);
    setEditSlotQtyVal(String(slot.qtyValue));
    setEditSlotQtyUnit(slot.qtyUnit);
    setEditSlotActif(slot.actif);
  };

  const saveSlotEditor = (slotId: string) => {
    const val = Number(editSlotQtyVal.replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) {
      setBanner({ type: 'err', text: 'Indiquez une quantité valide (> 0).' });
      return;
    }
    const next = slots.map(s =>
      s.id === slotId
        ? {
            ...s,
            productId: editSlotProductId || undefined,
            heure: editSlotHeure || s.heure,
            qtyMode: editSlotQtyMode,
            qtyValue: val,
            qtyUnit: editSlotQtyMode === 'g_par_tete' ? 'kg' : editSlotQtyUnit,
            actif: editSlotActif
          }
        : s
    );
    setSlots(next);
    saveDailyMealProgram(next);
    setEditingSlotId(null);
    setBanner({ type: 'ok', text: 'Programme du repas mis à jour.' });
  };

  const openDoneMovementEditor = (mov: FeedStockMovementRecord, slot: DailyMealSlotConfig) => {
    setEditingSlotId(null);
    setEditingDoneMovId(mov.id);
    setEditDoneProductId(mov.product_id);
    setEditDoneTime(extractTimeFromText(mov.motif) || extractTimeFromText(mov.groupe_label) || slot.heure);
    const prod = products.find(p => p.id === mov.product_id);
    if (prod?.unite_base === 'quintal') {
      setEditDoneUnit('kg');
      setEditDoneQty(String(Math.round(mov.quantite * 100 * 1000) / 1000));
    } else {
      setEditDoneUnit(mov.unite);
      setEditDoneQty(String(mov.quantite));
    }
    setEditDoneNote(mov.motif || '');
  };

  const saveDoneMovementEditor = async (mov: FeedStockMovementRecord, slot: DailyMealSlotConfig) => {
    const rawQty = Number(editDoneQty.replace(',', '.'));
    if (!Number.isFinite(rawQty) || rawQty <= 0) {
      setBanner({ type: 'err', text: 'Indiquez une quantité valide (> 0).' });
      return;
    }
    const targetProd = products.find(p => p.id === editDoneProductId);
    const baseUnit = targetProd?.unite_base || mov.unite;
    let qtyToStore = rawQty;
    if (baseUnit === 'quintal' && editDoneUnit === 'kg') {
      qtyToStore = Math.round((rawQty / 100) * 10000) / 10000;
    } else if (baseUnit === 'kg' && editDoneUnit === 'quintal') {
      qtyToStore = Math.round(rawQty * 100 * 1000) / 1000;
    }

    setBusyId(slot.id);
    setBanner(null);
    try {
      const periodLabel = slot.periode === 'matin' ? 'Matin' : 'Après-midi / Soir';
      const nTetes = mov.beneficiaire_animal_ids?.length || 0;
      const groupName =
        slot.groupKind === 'allaitantes'
          ? `Brebis allaitantes (${nTetes} têtes)`
          : `Troupeau sans allaitement (${nTetes} têtes)`;
      const timePart = editDoneTime.trim() ? `à ${editDoneTime.trim()}` : '';
      const cleanedNote = editDoneNote.trim();
      const nextMotif = cleanedNote
        ? cleanedNote.replace(/\b\d{2}:\d{2}\b/, editDoneTime.trim() || slot.heure)
        : [periodLabel, timePart].filter(Boolean).join(' · ');

      await updateFeedOutflowAtomic({
        movementId: mov.id,
        productId: editDoneProductId,
        quantite: qtyToStore,
        groupeLabel: `${periodLabel}${timePart ? ` ${timePart}` : ''} · ${groupName}`,
        motif: nextMotif
      });
      setEditingDoneMovId(null);
      setBanner({ type: 'ok', text: 'Repas modifié et stock FIFO recalculé.' });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de la modification du repas.' });
    } finally {
      setBusyId(null);
    }
  };

  const cancelDoneMovement = async (mov: FeedStockMovementRecord, slotId: string) => {
    const motif = window.prompt('Motif de l’annulation du repas (stock restauré) :', 'Erreur de saisie');
    if (!motif || !motif.trim()) return;
    setBusyId(slotId);
    setBanner(null);
    try {
      await reverseFeedOutflowAtomic(mov.id, motif.trim());
      setEditingDoneMovId(null);
      setBanner({ type: 'ok', text: 'Repas annulé et quantité restaurée dans le stock.' });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Erreur lors de l’annulation.' });
    } finally {
      setBusyId(null);
    }
  };

  const renderSlotCard = (slot: DailyMealSlotConfig) => {
    const targetAnimals = resolveTargetAnimals(slot);
    const prod = resolveProductForMealSlot(slot, products, batches);
    const solde = prod ? getProductStockBalance(prod.id, batches) : 0;
    const { displayText } = computeSlotPlannedQuantity(slot, targetAnimals.length, prod);
    const movId = getMealMovementIdForDate(todayYmd, slot.id);
    const doneMov = movById.get(movId);
    const isBusy = busyId === slot.id;
    const isEditingRule = editingSlotId === slot.id;
    const isEditingDone = doneMov && editingDoneMovId === doneMov.id;
    const doneProd = doneMov ? products.find(p => p.id === doneMov.product_id) : undefined;
    const doneTime = doneMov
      ? extractTimeFromText(doneMov.motif) || extractTimeFromText(doneMov.groupe_label) || slot.heure
      : slot.heure;

    const groupTitle = resolveGroupLabel(slot, targetAnimals.length);

    return (
      <div
        key={slot.id}
        className={`rounded-xl border p-3 space-y-2 transition-all ${
          !slot.actif
            ? 'bg-slate-50 border-slate-200 opacity-60'
            : doneMov
            ? 'bg-emerald-50/80 border-emerald-300'
            : slot.groupKind === 'allaitantes'
            ? 'bg-green-50/40 border-green-200'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-black text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                {doneMov ? doneTime : slot.heure}
              </span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                  slot.feedKind === 'fourrage'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-orange-100 text-orange-900'
                }`}
              >
                {slot.feedKind === 'fourrage'
                  ? isAr ? '1. علف خشن' : '1. Fourrage'
                  : isAr ? '2. مركز (بعد 30 د)' : '2. Concentré (+30 min)'}
              </span>
              {doneMov && (
                <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-full flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> {isAr ? 'تمّ' : 'Fait'}
                </span>
              )}
            </div>
            <p className="text-xs font-extrabold text-slate-800 mt-1">{groupTitle}</p>
            {doneMov ? (
              <p className="text-[11px] font-bold text-emerald-800">
                {doneProd?.nom || doneMov.product_id} —{' '}
                {doneMov.unite === 'quintal'
                  ? `${Math.round(doneMov.quantite * 100 * 100) / 100} kg (${doneMov.quantite} q)`
                  : `${doneMov.quantite} ${doneMov.unite}`}
                {doneMov.cout_total_dzd !== undefined ? ` · ${doneMov.cout_total_dzd.toFixed(0)} DA` : ''}
              </p>
            ) : (
              <p className="text-[11px] font-semibold text-slate-600">
                {prod ? (
                  <>
                    <span className="font-extrabold text-[#2C5E43]">{prod.nom}</span> — {displayText}{' '}
                    <span className="text-[10px] text-slate-400">
                      (stock : {solde} {prod.unite_base})
                    </span>
                  </>
                ) : (
                  <span className="text-rose-600">Produit à sélectionner</span>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1 flex-shrink-0 items-end">
            {!doneMov && slot.actif && (
              <button
                type="button"
                disabled={isBusy || targetAnimals.length === 0}
                onClick={() => void handleValidateSlot(slot)}
                className="bg-[#2C5E43] hover:bg-[#234b35] disabled:opacity-40 text-white text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg"
              >
                {isBusy ? '...' : isAr ? 'تأكيد' : 'Valider'}
              </button>
            )}
            <div className="flex gap-1">
              {doneMov ? (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      isEditingDone ? setEditingDoneMovId(null) : openDoneMovementEditor(doneMov, slot)
                    }
                    className="bg-white border border-slate-300 text-slate-700 text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" /> {isAr ? 'تعديل' : 'Modifier'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void cancelDoneMovement(doneMov, slot.id)}
                    className="bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1"
                    title="Annuler et restaurer le stock"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => (isEditingRule ? setEditingSlotId(null) : openSlotEditor(slot))}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" /> {isAr ? 'تعديل' : 'Modifier'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDeleteSlot(slot.id)}
                    className="bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold px-1.5 py-1 rounded-lg"
                    title="Supprimer ce menu du programme"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Formulaire d'édition de la règle du programme */}
        {isEditingRule && (
          <div className="pt-2 border-t border-slate-200 space-y-2 text-xs bg-slate-50 rounded-lg p-2.5">
            <p className="text-[10px] font-extrabold uppercase text-slate-600">
              {isAr ? 'تعديل إعدادات الوجبة اليومية' : 'Modifier ce repas (programme quotidien)'}
            </p>
            <select
              value={editSlotProductId}
              onChange={e => {
                const pid = e.target.value;
                setEditSlotProductId(pid);
                const pr = products.find(x => x.id === pid);
                if (pr && editSlotQtyMode === 'fixe') {
                  setEditSlotQtyUnit(pr.unite_base === 'botte' ? 'botte' : 'kg');
                }
              }}
              className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
            >
              <option value="">-- Produit automatique --</option>
              {(stockedProducts.length > 0 ? stockedProducts : products.map(p => ({ p, solde: 0 }))).map(
                ({ p, solde: s }) => (
                  <option key={p.id} value={p.id}>
                    {p.nom} ({s} {p.unite_base})
                  </option>
                )
              )}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Heure</label>
                <input
                  type="time"
                  value={editSlotHeure}
                  onChange={e => setEditSlotHeure(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Mode de calcul</label>
                <select
                  value={editSlotQtyMode}
                  onChange={e => setEditSlotQtyMode(e.target.value as DailyMealQtyMode)}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                >
                  <option value="fixe">Quantité fixe</option>
                  <option value="g_par_tete">Grammes / tête</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.001"
                min="0.001"
                value={editSlotQtyVal}
                onChange={e => setEditSlotQtyVal(e.target.value)}
                placeholder={editSlotQtyMode === 'g_par_tete' ? 'Ex: 400 (g/tête)' : 'Ex: 0.333'}
                className="border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
              />
              {editSlotQtyMode === 'g_par_tete' ? (
                <div className="flex items-center px-2 text-[11px] font-bold text-slate-600 bg-slate-100 rounded-lg">
                  g / tête
                </div>
              ) : (
                <select
                  value={editSlotQtyUnit}
                  onChange={e => setEditSlotQtyUnit(e.target.value as FeedUnit)}
                  className="border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                >
                  <option value="botte">Botte</option>
                  <option value="kg">kg</option>
                  <option value="quintal">quintal</option>
                </select>
              )}
            </div>
            {editSlotQtyMode === 'fixe' && editSlotQtyUnit === 'botte' && (
              <div className="flex flex-wrap gap-1">
                {[
                  ['1/6 (0,17)', '0.167'],
                  ['1/3 (0,33)', '0.333'],
                  ['1/2 (0,5)', '0.5'],
                  ['1 botte', '1']
                ].map(([lbl, v]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setEditSlotQtyVal(v)}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}
            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={editSlotActif}
                onChange={e => setEditSlotActif(e.target.checked)}
              />
              Repas actif dans le programme quotidien
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => saveSlotEditor(slot.id)}
                className="flex-1 bg-[#2C5E43] text-white font-bold py-1.5 rounded-lg text-xs"
              >
                Enregistrer
              </button>
              <button
                type="button"
                onClick={() => setEditingSlotId(null)}
                className="px-3 bg-slate-200 text-slate-700 font-bold py-1.5 rounded-lg text-xs"
              >
                Fermer
              </button>
            </div>
          </div>
        )}

        {/* Formulaire d'édition d'un repas déjà validé aujourd'hui */}
        {isEditingDone && doneMov && (
          <div className="pt-2 border-t border-emerald-200 space-y-2 text-xs bg-white rounded-lg p-2.5">
            <p className="text-[10px] font-extrabold uppercase text-emerald-800">
              {isAr ? 'تعديل هذه الوجبة المسجلة اليوم' : 'Modifier ce repas validé (recalcul stock FIFO)'}
            </p>
            <select
              value={editDoneProductId}
              onChange={e => {
                const pid = e.target.value;
                setEditDoneProductId(pid);
                const pr = products.find(x => x.id === pid);
                if (pr) setEditDoneUnit(pr.unite_base === 'botte' ? 'botte' : 'kg');
              }}
              className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
            >
              {products.map(p => (
                <option key={p.id} value={p.id}>
                  {p.nom} ({getProductStockBalance(p.id, batches)} {p.unite_base})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Heure</label>
                <input
                  type="time"
                  value={editDoneTime}
                  onChange={e => setEditDoneTime(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Quantité</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={editDoneQty}
                  onChange={e => setEditDoneQty(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500">Unité</label>
                <select
                  value={editDoneUnit}
                  onChange={e => setEditDoneUnit(e.target.value as FeedUnit)}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                >
                  {products.find(p => p.id === editDoneProductId)?.unite_base === 'botte' ? (
                    <option value="botte">Botte</option>
                  ) : (
                    <>
                      <option value="kg">kg</option>
                      <option value="quintal">quintal</option>
                    </>
                  )}
                </select>
              </div>
            </div>
            <input
              type="text"
              value={editDoneNote}
              onChange={e => setEditDoneNote(e.target.value)}
              placeholder="Remarque"
              className="w-full border border-gray-300 rounded-lg p-1.5 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void saveDoneMovementEditor(doneMov, slot)}
                className="flex-1 bg-[#2C5E43] text-white font-bold py-1.5 rounded-lg text-xs"
              >
                Enregistrer les modifications
              </button>
              <button
                type="button"
                onClick={() => setEditingDoneMovId(null)}
                className="px-3 bg-slate-200 text-slate-700 font-bold py-1.5 rounded-lg text-xs"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const morningSlots = visibleSlots.filter(s => s.periode === 'matin');
  const eveningSlots = visibleSlots.filter(s => s.periode === 'soir');
  const allPendingCount = activeSlots.filter(
    s => !movById.has(getMealMovementIdForDate(todayYmd, s.id))
  ).length;
  const morningPendingCount = morningSlots.filter(
    s => s.actif && !movById.has(getMealMovementIdForDate(todayYmd, s.id))
  ).length;
  const eveningPendingCount = eveningSlots.filter(
    s => s.actif && !movById.has(getMealMovementIdForDate(todayYmd, s.id))
  ).length;

  return (
    <div className="bg-white border border-emerald-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="w-full bg-[#2C5E43] text-white px-4 py-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="flex-1 text-left min-w-0"
        >
          <p className="text-sm font-black leading-tight">
            {isAr
              ? `🌾 برنامج الوجبات اليومية (${doneCount}/${activeSlots.length})`
              : `🌾 Programme automatique (${doneCount}/${activeSlots.length} repas)`}
          </p>
          <p className="text-[11px] text-green-100 mt-0.5">
            {isAr
              ? `المرضعات: ${groups.lactatingEwes.length} · الباقي: ${groups.nonLactatingFlock.length}${groups.youngLambsUnder30.length > 0 ? ` · رضاعة فقط (<30 ي): ${groups.youngLambsUnder30.length}` : ''}`
              : `Allaitantes : ${groups.lactatingEwes.length} · Autres : ${groups.nonLactatingFlock.length}${groups.youngLambsUnder30.length > 0 ? ` · Allaitement <30j : ${groups.youngLambsUnder30.length}` : ''}`}
          </p>
        </button>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {allPendingCount > 0 ? (
            <button
              type="button"
              disabled={busyId !== null}
              onClick={e => {
                e.stopPropagation();
                void handleValidateBatch(activeSlots, 'Journée complète');
              }}
              className="bg-white text-[#2C5E43] hover:bg-green-50 disabled:opacity-50 text-[11px] font-black px-2.5 py-1.5 rounded-lg shadow-sm whitespace-nowrap"
            >
              {busyId === 'batch-Journée complète'
                ? '...'
                : isAr
                ? `تأكيد الكل (${allPendingCount})`
                : `Valider les ${allPendingCount} repas`}
            </button>
          ) : (
            <span className="bg-emerald-500/30 border border-emerald-300/40 text-white text-[10px] font-black px-2 py-1 rounded-lg whitespace-nowrap">
              ✓ {isAr ? 'الكل تمّ' : '8/8 faits'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            className="p-1 rounded-lg hover:bg-white/10"
            aria-label={expanded ? 'Réduire' : 'Déplier'}
          >
            {expanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-3 space-y-3">
          {banner && (
            <div
              className={`p-2.5 rounded-xl text-xs font-bold border ${
                banner.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-rose-50 border-rose-300 text-rose-800'
              }`}
            >
              {banner.text}
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleAddCustomSlot}
              className="bg-amber-50/70 border border-amber-300 rounded-xl p-3 space-y-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-amber-900 uppercase">
                  {isAr ? '+ إضافة وجبة تلقائية جديدة' : '+ Nouveau menu automatique'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-[11px] font-bold text-slate-600 px-2 py-0.5 rounded bg-white border border-slate-200"
                >
                  {isAr ? 'إغلاق' : 'Fermer'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Période</label>
                  <select
                    value={newPeriode}
                    onChange={e => {
                      const p = e.target.value as DailyMealPeriod;
                      setNewPeriode(p);
                      setNewHeure(p === 'matin' ? '07:30' : '16:30');
                    }}
                    className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                  >
                    <option value="matin">Matin</option>
                    <option value="soir">Après-midi / Soir</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Heure</label>
                  <input
                    type="time"
                    required
                    value={newHeure}
                    onChange={e => setNewHeure(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  {isAr ? 'المنتج المتوفر في المخزون *' : 'Produit en stock *'}
                </label>
                <select
                  required
                  value={newProductId}
                  onChange={e => {
                    const pid = e.target.value;
                    setNewProductId(pid);
                    const pr = products.find(x => x.id === pid);
                    if (pr) {
                      const kind = inferFeedKindFromProduct(pr);
                      if (kind === 'concentre') {
                        setNewQtyMode('g_par_tete');
                        setNewQtyVal('400');
                        setNewQtyUnit('kg');
                      } else {
                        setNewQtyMode('fixe');
                        setNewQtyVal('0.333');
                        setNewQtyUnit(pr.unite_base === 'botte' ? 'botte' : 'kg');
                      }
                    }
                  }}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                >
                  <option value="">-- Choisir un produit en stock --</option>
                  {(stockedProducts.length > 0 ? stockedProducts : products.map(p => ({ p, solde: 0 }))).map(
                    ({ p, solde }) => (
                      <option key={p.id} value={p.id}>
                        {p.nom} ({solde} {p.unite_base})
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Groupe servi</label>
                <select
                  value={newGroupKind}
                  onChange={e => setNewGroupKind(e.target.value as DailyMealGroupKind)}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                >
                  <option value="sans_allaitement">Troupeau sans allaitement ({groups.nonLactatingFlock.length})</option>
                  <option value="allaitantes">Brebis allaitantes ({groups.lactatingEwes.length})</option>
                  <option value="tout_troupeau">Tout le troupeau ≥ 30j ({groups.allAdultOrOlder.length})</option>
                  <option value="lot">Un lot précis…</option>
                </select>
              </div>

              {newGroupKind === 'lot' && (
                <select
                  required
                  value={newLotId}
                  onChange={e => setNewLotId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                >
                  <option value="">-- Choisir un lot --</option>
                  {lots.map(l => (
                    <option key={l.id} value={l.id}>
                      {l.nom} ({l.animal_ids.length} têtes)
                    </option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Mode</label>
                  <select
                    value={newQtyMode}
                    onChange={e => setNewQtyMode(e.target.value as DailyMealQtyMode)}
                    className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                  >
                    <option value="fixe">Fixe</option>
                    <option value="g_par_tete">g / tête</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Quantité</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={newQtyVal}
                    onChange={e => setNewQtyVal(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Unité</label>
                  {newQtyMode === 'g_par_tete' ? (
                    <div className="p-1.5 text-xs font-bold text-slate-600 bg-slate-100 rounded-lg text-center">
                      g/tête
                    </div>
                  ) : (
                    <select
                      value={newQtyUnit}
                      onChange={e => setNewQtyUnit(e.target.value as FeedUnit)}
                      className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white font-semibold"
                    >
                      <option value="botte">Botte</option>
                      <option value="kg">kg</option>
                      <option value="quintal">quintal</option>
                    </select>
                  )}
                </div>
              </div>

              <input
                type="text"
                value={newTitre}
                onChange={e => setNewTitre(e.target.value)}
                placeholder="Nom personnalisé du groupe (optionnel)"
                className="w-full border border-gray-300 rounded-lg p-1.5 text-xs bg-white"
              />

              <button
                type="submit"
                className="w-full bg-[#2C5E43] text-white font-extrabold py-2 rounded-lg text-xs"
              >
                Ajouter au programme quotidien
              </button>
            </form>
          )}

          {/* MATIN */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-amber-800 uppercase">
                <Sun className="w-4 h-4 text-amber-500" />
                <span>{isAr ? `وجبات الصباح (${morningSlots.length})` : `Matin (${morningSlots.length} repas)`}</span>
              </div>
              {morningPendingCount > 0 ? (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => {
                    setShowDoneMorning(false);
                    void handleValidateBatch(morningSlots, 'Matin');
                  }}
                  className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-lg whitespace-nowrap"
                >
                  {busyId === 'batch-Matin'
                    ? '...'
                    : isAr
                    ? `تأكيد الصباح (${morningPendingCount})`
                    : `Valider les ${morningPendingCount} repas`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDoneMorning(v => !v)}
                  className="text-[10px] font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-full flex items-center gap-1"
                >
                  <span>✓ {isAr ? 'تم الصباح' : `${morningSlots.length}/${morningSlots.length} faits`}</span>
                  <span className="underline">{showDoneMorning ? (isAr ? 'إخفاء' : 'Masquer') : (isAr ? 'عرض' : 'Voir')}</span>
                </button>
              )}
            </div>
            {(morningPendingCount > 0 || showDoneMorning) && (
              <div className="space-y-2">{morningSlots.map(renderSlotCard)}</div>
            )}
          </div>

          {/* APRÈS-MIDI / SOIR */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-indigo-800 uppercase">
                <Sunset className="w-4 h-4 text-indigo-500" />
                <span>{isAr ? `وجبات المساء (${eveningSlots.length})` : `Après-midi / Soir (${eveningSlots.length} repas)`}</span>
              </div>
              {eveningPendingCount > 0 ? (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => {
                    setShowDoneEvening(false);
                    void handleValidateBatch(eveningSlots, 'Après-midi');
                  }}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-lg whitespace-nowrap"
                >
                  {busyId === 'batch-Après-midi'
                    ? '...'
                    : isAr
                    ? `تأكيد المساء (${eveningPendingCount})`
                    : `Valider les ${eveningPendingCount} repas`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDoneEvening(v => !v)}
                  className="text-[10px] font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-full flex items-center gap-1"
                >
                  <span>✓ {isAr ? 'تم المساء' : `${eveningSlots.length}/${eveningSlots.length} faits`}</span>
                  <span className="underline">{showDoneEvening ? (isAr ? 'إخفاء' : 'Masquer') : (isAr ? 'عرض' : 'Voir')}</span>
                </button>
              )}
            </div>
            {(eveningPendingCount > 0 || showDoneEvening) && (
              <div className="space-y-2">{eveningSlots.map(renderSlotCard)}</div>
            )}
          </div>

          {hiddenLactatingCount > 0 && (
            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
              {isAr
                ? `تم إخفاء ${hiddenLactatingCount} وجبات للنعاج المرضعات تلقائياً (لا توجد نعجة مرضعة حالياً).`
                : `${hiddenLactatingCount} menu(s) « Brebis allaitantes » masqué(s) automatiquement (0 allaitante active aujourd’hui).`}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {onOpenManualDistribution && (
              <button
                type="button"
                onClick={onOpenManualDistribution}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
              >
                {isAr
                  ? 'توزيع حر أو تعديل السجل ←'
                  : 'Distribution libre / Historique →'}
              </button>
            )}
            <button
              type="button"
              onClick={handleReloadDefaultTemplate}
              className="py-2 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold transition-colors"
            >
              {isAr ? 'استعادة نموذج 8 وجبات' : 'Modèle 8 repas'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
