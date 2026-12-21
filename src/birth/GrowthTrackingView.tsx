import { uiText } from '../utils/uiText';
import { useLanguage } from '../context/LanguageContext';
// src/birth/GrowthTrackingView.tsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { db, type Animal, type Lot, type Pesee } from '../db';
import { calculateGrowthAndRoute, type GrowthResult } from '../utils/growthEngine';
import {
  confirmGrowthReclassificationAtomic,
  findAnimalCurrentLot,
  isLotCompatibleWithRoute
} from '../utils/growthRouting';
import { getAnimalDisplayTag } from '../utils/earTag';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const MIN_DAYS_FOR_P30 = 15;
const MIN_DAYS_FOR_P90 = 60;
const MIN_DAYS_BETWEEN_P30_P90 = 30;

interface GrowthTrackingViewProps {
  initialAnimalId?: string;
  initialFocusPesee?: 'P30' | 'P90';
  onConsumeInitialTarget?: () => void;
}

const LambWeightChart = ({
  animal,
  isAr
}: {
  animal: Animal & { pesees: Pesee[] };
  isAr: boolean;
}) => {
  const birthMs = new Date(animal.date_naissance || animal.date_arrivee).getTime();
  const points = animal.pesees
    .filter(p => Number.isFinite(p.poids) && p.poids > 0)
    .map(p => {
      const pMs = new Date(p.date_pesee).getTime();
      const rawDay = Number.isFinite(pMs) && Number.isFinite(birthMs)
        ? Math.max(0, Math.round((pMs - birthMs) / MS_PER_DAY))
        : p.type_pesee === 'P0'
        ? 0
        : p.type_pesee === 'P30'
        ? 30
        : p.type_pesee === 'P90'
        ? 90
        : 0;
      const day = p.type_pesee === 'P0' ? 0 : rawDay;
      return { day, weight: p.poids, label: p.type_pesee };
    })
    .sort((a, b) => a.day - b.day);

  const maxDay = Math.max(90, ...points.map(p => p.day));
  const maxWeight = Math.max(30, ...points.map(p => p.weight + 4));

  const W = 320;
  const H = 150;
  const padL = 32;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (day: number) => padL + (day / maxDay) * plotW;
  const toY = (kg: number) => padT + plotH - (kg / maxWeight) * plotH;

  // Courbe de repère indicatif (~245 g/j : 4 kg à J0 -> 11.5 kg à J30 -> 26 kg à J90)
  const refPath = [
    [0, 4],
    [30, 11.5],
    [90, 26]
  ]
    .map(([d, w], i) => `${i === 0 ? 'M' : 'L'} ${toX(d).toFixed(1)} ${toY(w).toFixed(1)}`)
    .join(' ');

  const realPath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.day).toFixed(1)} ${toY(pt.weight).toFixed(1)}`)
    .join(' ');

  const yTicks = [0, 10, 20, Math.round(maxWeight)];
  const xTicks = [0, 30, 60, 90];

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 mb-4">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <p className="text-xs font-extrabold text-slate-700">
          {isAr ? '📈 منحنى وزن الحمل (كغ)' : '📈 Courbe de croissance (kg)'}
        </p>
        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-[#2C5E43] inline-block" />
            {isAr ? 'الوزن الفعلي' : 'Réel'}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 border-t border-dashed border-slate-400 inline-block" />
            {isAr ? 'مرجع (250غ/ي)' : 'Repère'}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
        {/* Grille horizontale */}
        {yTicks.map(yVal => (
          <g key={yVal}>
            <line
              x1={padL}
              y1={toY(yVal)}
              x2={W - padR}
              y2={toY(yVal)}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
            <text
              x={padL - 5}
              y={toY(yVal) + 3}
              textAnchor="end"
              fontSize="9"
              fill="#64748b"
              fontWeight="600"
            >
              {yVal}
            </text>
          </g>
        ))}

        {/* Axe X (J0, J30, J60, J90) */}
        {xTicks.map(d => (
          <g key={d}>
            <line
              x1={toX(d)}
              y1={padT}
              x2={toX(d)}
              y2={H - padB}
              stroke="#f1f5f9"
              strokeWidth="1"
            />
            <text
              x={toX(d)}
              y={H - 8}
              textAnchor="middle"
              fontSize="9"
              fill="#64748b"
              fontWeight="700"
            >
              J{d}
            </text>
          </g>
        ))}

        {/* Courbe repère */}
        <path d={refPath} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 3" />

        {/* Courbe réelle */}
        {points.length > 1 && (
          <path d={realPath} fill="none" stroke="#2C5E43" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* Points mesurés */}
        {points.map((pt, idx) => (
          <g key={`${pt.label}-${idx}`}>
            <circle cx={toX(pt.day)} cy={toY(pt.weight)} r="4" fill="#2C5E43" stroke="#ffffff" strokeWidth="1.5" />
            <text
              x={toX(pt.day)}
              y={Math.max(12, toY(pt.weight) - 7)}
              textAnchor={pt.day === 0 ? 'start' : 'middle'}
              fontSize="9.5"
              fill="#1e293b"
              fontWeight="800"
            >
              {pt.weight} kg
            </text>
          </g>
        ))}
      </svg>

      {points.length <= 1 && (
        <p className="text-[10px] text-slate-500 text-center mt-1">
          {isAr
            ? 'سيظهر المنحنى الكامل تلقائياً بمجرد تسجيل وزن P30 ثم P90.'
            : 'La courbe complète se tracera automatiquement dès la saisie de P30 puis P90.'}
        </p>
      )}
    </div>
  );
};

export const GrowthTrackingView = ({
  initialAnimalId,
  initialFocusPesee,
  onConsumeInitialTarget
}: GrowthTrackingViewProps) => {
  const isAr = useLanguage().language === 'ar';
  const [agneaux, setAgneaux] = useState<(Animal & { pesees: Pesee[] })[]>([]);
  const [selectedAgneau, setSelectedAgneau] = useState<(Animal & { pesees: Pesee[] }) | null>(null);
  const [focusedPesee, setFocusedPesee] = useState<'P30' | 'P90' | null>(null);
  const [missingAnimalNotice, setMissingAnimalNotice] = useState<string | null>(null);
  const [editP0, setEditP0] = useState('');
  const [editP30, setEditP30] = useState('');
  const [editP90, setEditP90] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [routingResult, setRoutingResult] = useState<GrowthResult | null>(null);
  const [currentLotSnapshot, setCurrentLotSnapshot] = useState<Lot | null>(null);
  const [expectedStatutSnapshot, setExpectedStatutSnapshot] = useState<Animal['statut']>('stock');

  const p30InputRef = useRef<HTMLInputElement | null>(null);
  const p90InputRef = useRef<HTMLInputElement | null>(null);

  const openAgneauSheet = useCallback(
    (a: Animal & { pesees: Pesee[] }, focusTarget: 'P30' | 'P90' | null = null) => {
      setSelectedAgneau(a);
      setFocusedPesee(focusTarget);
      setEditP0(a.pesees.find(p => p.type_pesee === 'P0')?.poids?.toString() || '');
      setEditP30(a.pesees.find(p => p.type_pesee === 'P30')?.poids?.toString() || '');
      setEditP90(a.pesees.find(p => p.type_pesee === 'P90')?.poids?.toString() || '');
      setErrorMsg(null);
      setRoutingResult(null);
      setCurrentLotSnapshot(null);
    },
    []
  );

  const loadData = useCallback(async () => {
    const [allAgneaux, allPesees] = await Promise.all([
      db.animals.where('origine').equals('naissance').toArray(),
      db.pesees.toArray()
    ]);

    const agneauxWithPesees = allAgneaux.map(a => ({
      ...a,
      pesees: allPesees
        .filter(p => p.animal_id === a.id)
        .sort((x, y) => new Date(x.date_pesee).getTime() - new Date(y.date_pesee).getTime())
    }));

    setAgneaux(agneauxWithPesees);
    return agneauxWithPesees;
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const list = await loadData();
      if (!active || !initialAnimalId) return;

      const found = list.find(a => a.id === initialAnimalId);
      if (found) {
        setMissingAnimalNotice(null);
        openAgneauSheet(found, initialFocusPesee || null);
      } else {
        // Vérifier si l'animal existe encore en base (ex. origine différente ou supprimé)
        const raw = await db.animals.get(initialAnimalId);
        if (!raw) {
          setMissingAnimalNotice(
            `Animal introuvable (${initialAnimalId}) : cette fiche a peut-être été supprimée du troupeau.`
          );
        } else {
          const pesees = await db.pesees.where('animal_id').equals(raw.id).toArray();
          openAgneauSheet({ ...raw, pesees }, initialFocusPesee || null);
        }
      }
      onConsumeInitialTarget?.();
    };
    init();
    return () => {
      active = false;
    };
  }, [initialAnimalId, initialFocusPesee, loadData, openAgneauSheet, onConsumeInitialTarget]);

  // Auto-focus sur P30 ou P90 quand la fiche s'ouvre depuis un rappel
  useEffect(() => {
    if (!selectedAgneau || selectedAgneau.statut === 'decede' || routingResult) return;
    const timer = window.setTimeout(() => {
      if (focusedPesee === 'P30') p30InputRef.current?.focus();
      if (focusedPesee === 'P90') p90InputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedAgneau, focusedPesee, routingResult]);

  const getDaysSinceBirth = (dateString: string) => {
    const birth = new Date(dateString);
    const now = new Date();
    return Math.max(0, Math.floor((now.getTime() - birth.getTime()) / MS_PER_DAY));
  };

  const getNextAction = (pesees: Pesee[], daysSinceBirth: number, statut?: Animal['statut']) => {
    if (statut === 'decede') {
      return { type: 'done', status: 'done', label: 'Décédé', color: 'bg-slate-600' };
    }
    const hasP0 = pesees.some(p => p.type_pesee === 'P0');
    const hasP30 = pesees.some(p => p.type_pesee === 'P30');
    const hasP90 = pesees.some(p => p.type_pesee === 'P90');

    if (!hasP0) {
      return { type: 'P0', status: 'missing', label: 'P0 manquant', color: 'bg-red-500' };
    }
    if (!hasP30) {
      if (daysSinceBirth >= 30)
        return { type: 'P30', status: 'overdue', label: `P30 EN RETARD (J+${daysSinceBirth})`, color: 'bg-red-500 animate-pulse' };
      if (daysSinceBirth >= 28)
        return { type: 'P30', status: 'urgent', label: `P30 BIENTÔT (J+${daysSinceBirth})`, color: 'bg-orange-500' };
      return { type: 'P30', status: 'waiting', label: `P30 à J+30 (Actuel: J+${daysSinceBirth})`, color: 'bg-gray-400' };
    }
    if (!hasP90) {
      if (daysSinceBirth >= 90)
        return { type: 'P90', status: 'overdue', label: `P90 EN RETARD (J+${daysSinceBirth})`, color: 'bg-red-500 animate-pulse' };
      if (daysSinceBirth >= 88)
        return { type: 'P90', status: 'urgent', label: `P90 BIENTÔT (J+${daysSinceBirth})`, color: 'bg-orange-500' };
      return { type: 'P90', status: 'waiting', label: `P90 à J+90 (Actuel: J+${daysSinceBirth})`, color: 'bg-gray-400' };
    }
    return { type: 'done', status: 'done', label: 'Suivi terminé', color: 'bg-green-500' };
  };

  const handleSavePesees = async () => {
    if (!selectedAgneau || selectedAgneau.statut === 'decede') return;
    setErrorMsg(null);

    const trimmedP0 = editP0.trim();
    const trimmedP30 = editP30.trim();
    const trimmedP90 = editP90.trim();

    const p0Val = trimmedP0 ? parseFloat(trimmedP0) : null;
    const p30Val = trimmedP30 ? parseFloat(trimmedP30) : null;
    const p90Val = trimmedP90 ? parseFloat(trimmedP90) : null;

    if (p0Val !== null && (isNaN(p0Val) || p0Val <= 0)) {
      setErrorMsg('Le poids P0 (naissance) doit être strictement supérieur à 0 kg.');
      return;
    }
    if (p30Val !== null && (isNaN(p30Val) || p30Val <= 0)) {
      setErrorMsg('Le poids P30 doit être strictement supérieur à 0 kg.');
      return;
    }
    if (p90Val !== null && (isNaN(p90Val) || p90Val <= 0)) {
      setErrorMsg('Le poids P90 doit être strictement supérieur à 0 kg.');
      return;
    }

    if (p30Val !== null && p0Val === null) {
      setErrorMsg('Veuillez enregistrer le poids P0 (naissance) avant P30.');
      return;
    }
    if (p90Val !== null && p30Val === null) {
      setErrorMsg('Veuillez enregistrer le poids P30 avant P90.');
      return;
    }

    const nowIso = new Date().toISOString();
    const existingP0 = selectedAgneau.pesees.find(p => p.type_pesee === 'P0');
    const existingP30 = selectedAgneau.pesees.find(p => p.type_pesee === 'P30');
    const existingP90 = selectedAgneau.pesees.find(p => p.type_pesee === 'P90');

    const dateP0 = existingP0?.date_pesee || selectedAgneau.date_naissance || selectedAgneau.date_arrivee || nowIso;
    const dateP30 = existingP30?.date_pesee || nowIso;
    const dateP90 = existingP90?.date_pesee || nowIso;

    const daysP0toP30 = Math.floor((new Date(dateP30).getTime() - new Date(dateP0).getTime()) / MS_PER_DAY);
    const daysP0toP90 = Math.floor((new Date(dateP90).getTime() - new Date(dateP0).getTime()) / MS_PER_DAY);
    const daysP30toP90 = Math.floor((new Date(dateP90).getTime() - new Date(dateP30).getTime()) / MS_PER_DAY);

    if (p30Val !== null && daysP0toP30 < MIN_DAYS_FOR_P30) {
      setErrorMsg(
        `Pesée P30 impossible si tôt : l'agneau n'a que J+${Math.max(0, daysP0toP30)} (minimum J+${MIN_DAYS_FOR_P30} requis).`
      );
      return;
    }

    if (p90Val !== null && (daysP0toP90 < MIN_DAYS_FOR_P90 || daysP30toP90 < MIN_DAYS_BETWEEN_P30_P90)) {
      setErrorMsg(
        `Pesée P90 impossible si tôt : l'agneau n'a que J+${Math.max(0, daysP0toP90)} (minimum J+${MIN_DAYS_FOR_P90} et au moins ${MIN_DAYS_BETWEEN_P30_P90} jours après P30).`
      );
      return;
    }

    // Sauvegarde atomique ciblée de P0, P30, P90 uniquement (indépendante du reclassement !)
    let blockedByDeath = false;
    let freshStatut: Animal['statut'] = selectedAgneau.statut;
    await db.transaction('rw', db.animals, db.pesees, async () => {
      const freshAnimal = await db.animals.get(selectedAgneau.id);
      if (!freshAnimal || freshAnimal.statut === 'decede') {
        blockedByDeath = true;
        return;
      }
      freshStatut = freshAnimal.statut;

      const freshPesees = await db.pesees.where('animal_id').equals(selectedAgneau.id).toArray();
      const liveP0 = freshPesees.find(p => p.type_pesee === 'P0');
      const liveP30 = freshPesees.find(p => p.type_pesee === 'P30');
      const liveP90 = freshPesees.find(p => p.type_pesee === 'P90');

      const upsertOrDeletePesee = async (
        existing: Pesee | undefined,
        type: 'P0' | 'P30' | 'P90',
        poids: number | null,
        datePesee: string
      ) => {
        if (poids !== null) {
          if (existing?.id !== undefined) {
            await db.pesees.update(existing.id, { poids, date_pesee: datePesee });
          } else {
            await db.pesees.add({
              animal_id: selectedAgneau.id,
              date_pesee: datePesee,
              poids,
              type_pesee: type
            });
          }
        } else if (existing?.id !== undefined) {
          await db.pesees.delete(existing.id);
        }
      };

      await upsertOrDeletePesee(liveP0, 'P0', p0Val, dateP0);
      await upsertOrDeletePesee(liveP30, 'P30', p30Val, dateP30);
      await upsertOrDeletePesee(liveP90, 'P90', p90Val, dateP90);

      if (p0Val !== null) {
        await db.animals.update(selectedAgneau.id, { poids_initial: p0Val });
      }
    });

    if (blockedByDeath) {
      alert(uiText('Action refusée : cet animal a été déclaré décédé.'));
      closeAndRefresh();
      return;
    }

    // Si P0 + P30 + P90 complets : calculer la recommandation et vérifier la compatibilité du lot actuel
    if (p0Val !== null && p30Val !== null && p90Val !== null) {
      const result = calculateGrowthAndRoute(
        p0Val,
        p30Val,
        p90Val,
        selectedAgneau.sexe as 'male' | 'femelle' | '',
        { dateP0, dateP30, dateP90 }
      );
      const lot = await findAnimalCurrentLot(selectedAgneau.id);
      setCurrentLotSnapshot(lot);
      setExpectedStatutSnapshot(freshStatut);
      setRoutingResult(result);
    } else {
      alert(isAr ? "تم حفظ الأوزان بنجاح." : "Pesées enregistrées avec succès !");
      closeAndRefresh();
    }
  };

  const handleConfirmRouting = async () => {
    if (!selectedAgneau || !routingResult) return;
    setErrorMsg(null);

    const outcome = await confirmGrowthReclassificationAtomic({
      animalId: selectedAgneau.id,
      targetRoute: routingResult.route,
      expectedCurrentStatut: expectedStatutSnapshot,
      expectedLotId: currentLotSnapshot?.id ?? null,
      expectedLotEffectif: currentLotSnapshot?.effectif_N ?? null
    });

    if (!outcome.ok) {
      if (outcome.reason === 'deceased') {
        alert(uiText('Classement refusé : cet animal a été déclaré décédé.'));
      } else if (outcome.reason === 'stale') {
        alert(
          "Classement bloqué : le statut ou le lot de cet animal a été modifié depuis l'affichage. L'écran va se rafraîchir."
        );
      } else {
        alert(uiText('Animal introuvable.'));
      }
      closeAndRefresh();
      return;
    }

    closeAndRefresh();
  };

  const closeAndRefresh = () => {
    setSelectedAgneau(null);
    setFocusedPesee(null);
    setRoutingResult(null);
    setCurrentLotSnapshot(null);
    setErrorMsg(null);
    loadData();
  };

  const getStatutLabel = (statut: Animal['statut']) => {
    switch (statut) {
      case 'engraissement':
        return 'Engraissement';
      case 'reproduction':
        return 'Reproduction';
      case 'revente':
        return 'Revente';
      case 'selection_race':
        return 'Sélection de race';
      case 'decede':
        return 'Décédé';
      default:
        return 'Réserve (Stock)';
    }
  };

  const selectedAgeDays = selectedAgneau
    ? getDaysSinceBirth(selectedAgneau.date_naissance || selectedAgneau.date_arrivee)
    : 0;

  const isLotIncompatible =
    Boolean(currentLotSnapshot && routingResult) &&
    !isLotCompatibleWithRoute(currentLotSnapshot!.type, routingResult!.route);

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-[#2C5E43] text-white p-4 pl-14 sticky top-0 z-10 shadow-md">
        <h1 className="text-lg font-bold">{isAr ? "متابعة النمو (P30/P90)" : "Suivi Croissance (P30/P90)"}</h1>
        <p className="text-xs text-green-200">{isAr ? "مواعيد الوزن والتصنيف المقترح" : "Calendrier de pesées et recommandation de classement"}</p>
      </header>

      <div className="p-4 space-y-3">
        {missingAnimalNotice && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold p-3.5 rounded-xl flex items-start justify-between gap-2">
            <span>{missingAnimalNotice}</span>
            <button
              type="button"
              onClick={() => setMissingAnimalNotice(null)}
              className="font-black text-amber-700 px-1"
            >
              ✕
            </button>
          </div>
        )}

        {agneaux.length === 0 ? (
          <p className="text-center text-gray-500 pt-10">{uiText("Aucun agneau né sur l'exploitation.")}</p>
        ) : (
          agneaux.map(a => {
            const days = getDaysSinceBirth(a.date_naissance || a.date_arrivee);
            const action = getNextAction(a.pesees, days, a.statut);
            const p0Rec = a.pesees.find(p => p.type_pesee === 'P0');
            const p30Rec = a.pesees.find(p => p.type_pesee === 'P30');
            const p90Rec = a.pesees.find(p => p.type_pesee === 'P90');

            const liveGrowth =
              p0Rec && p30Rec
                ? calculateGrowthAndRoute(
                    p0Rec.poids,
                    p30Rec.poids,
                    p90Rec?.poids ?? null,
                    a.sexe as 'male' | 'femelle' | '',
                    {
                      dateP0: p0Rec.date_pesee,
                      dateP30: p30Rec.date_pesee,
                      dateP90: p90Rec?.date_pesee
                    }
                  )
                : null;

            return (
              <div
                key={a.id}
                onClick={() => openAgneauSheet(a)}
                className="bg-white p-4 rounded-xl shadow-sm border-l-4 border-gray-200 cursor-pointer active:bg-gray-50"
              >
                <div className="flex justify-between items-start gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="font-extrabold text-slate-800">
                      {getAnimalDisplayTag(a)}{' '}
                      <span className="text-xs text-gray-400 font-normal">
                        ({a.sexe === 'male' ? uiText('Mâle') : uiText('Femelle')})
                      </span>
                    </p>
                    <p className="text-xs text-gray-500">
                      J+{days} {uiText("• Statut :")} <span className="font-semibold text-slate-700">{uiText(getStatutLabel(a.statut))}</span>
                    </p>
                  </div>
                  <span className={`text-xs font-bold text-white px-2 py-1 rounded-full flex-shrink-0 ${action.color}`}>
                    {isAr ? action.type === 'done' ? (a.statut === 'decede' ? 'نافق' : 'اكتملت المتابعة') :
                      action.type === 'P0' ? 'وزن الولادة غير مسجّل' :
                      `${action.type} · ${action.status === 'overdue' ? 'متأخر' : action.status === 'urgent' ? 'قريب' : 'قيد الانتظار'} · العمر بالأيام ${days}` : action.label}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-gray-600 border-t pt-2 mt-2">
                  <span>P0: {p0Rec?.poids ?? '?'} {uiText("kg")}</span>
                  <span>P30: {p30Rec?.poids ?? '...'} {uiText("kg")}</span>
                  <span>P90: {p90Rec?.poids ?? '...'} {uiText("kg")}</span>
                  {liveGrowth?.gmqGlobal !== null && liveGrowth?.gmqGlobal !== undefined ? (
                    <span className="font-bold text-[#2C5E43]">
                      {uiText("GMQ:")} {liveGrowth.gmqGlobal} g/j ({liveGrowth.daysGlobal}j)
                    </span>
                  ) : liveGrowth?.gmq1 !== null && liveGrowth?.gmq1 !== undefined ? (
                    <span className="font-bold text-slate-700">
                      {uiText("GMQ P0-P30:")} {liveGrowth.gmq1} g/j ({liveGrowth.days1}j)
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* PANNEAU DE SAISIE ET DE RECOMMANDATION */}
      {selectedAgneau && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={closeAndRefresh}></div>
          <div className="relative bg-white rounded-t-3xl p-6 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4"></div>

            {selectedAgneau.statut === 'decede' ? (
              /* MODE LECTURE SEULE POUR UN AGNEAU DÉCÉDÉ */
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">
                  {isAr ? "سجل الأوزان (للقراءة فقط)" : "Historique des Pesées (Lecture seule)"}
                </h2>
                <p className="text-center text-sm text-gray-500 mb-3">
                  {getAnimalDisplayTag(selectedAgneau)} • <span className="font-bold text-slate-700">{uiText("Décédé")}</span>
                  {selectedAgneau.date_deces ? ` le ${selectedAgneau.date_deces}` : ''}
                </p>

                <div className="bg-slate-100 text-slate-700 text-xs font-medium p-3 rounded-xl mb-4 text-center">
                  {uiText("Cet animal a été déclaré décédé : aucune nouvelle pesée ne peut être enregistrée.")}
                  {selectedAgneau.cause_deces ? ` (Cause : ${selectedAgneau.cause_deces})` : ''}
                </div>

                <LambWeightChart animal={selectedAgneau} isAr={isAr} />

                <div className="bg-gray-50 p-4 rounded-xl mb-5 space-y-2 text-sm">
                  {selectedAgneau.pesees.length === 0 ? (
                    <p className="text-center text-xs text-gray-400">{uiText("Aucune pesée enregistrée.")}</p>
                  ) : (
                    selectedAgneau.pesees.map((p, idx) => (
                      <div key={p.id ?? idx} className="flex justify-between items-center py-1 border-b border-gray-200/60 last:border-0">
                        <span className="font-bold text-gray-700">{p.type_pesee}</span>
                        <span className="text-xs text-gray-400">
                          {new Date(p.date_pesee).toLocaleDateString('fr-FR')}
                        </span>
                        <span className="font-extrabold text-slate-800">{p.poids} {uiText("kg")}</span>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={closeAndRefresh}
                  className="w-full bg-slate-800 text-white font-bold py-3.5 rounded-xl"
                >
                  {uiText("Fermer")}
                </button>
              </>
            ) : !routingResult ? (
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">
                  {isAr ? 'تسجيل الأوزان' : 'Gestion des Pesées'}{focusedPesee ? ` — ${focusedPesee}` : ''}
                </h2>
                <p className="text-center text-sm text-gray-500 mb-4">
                  {getAnimalDisplayTag(selectedAgneau)} • {isAr ? 'العمر بالأيام' : 'Âge : J+'} {selectedAgeDays}
                </p>

                <LambWeightChart animal={selectedAgneau} isAr={isAr} />

                {errorMsg && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl mb-4">
                    {errorMsg}
                  </div>
                )}

                <div className="bg-gray-50 p-4 rounded-xl mb-6 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-1 text-center">
                        {isAr ? "P0 (عند الولادة)" : "P0 (Naissance)"}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editP0}
                        onChange={e => setEditP0(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none"
                        placeholder="--"
                      />
                    </div>
                    <div>
                      <label
                        className={`block text-[10px] font-bold mb-1 text-center ${
                          focusedPesee === 'P30' ? 'text-[#2C5E43]' : 'text-gray-500'
                        }`}
                      >
                        P30 (≥ J+15)
                      </label>
                      <input
                        ref={p30InputRef}
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editP30}
                        onChange={e => setEditP30(e.target.value)}
                        className={`w-full rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none ${
                          focusedPesee === 'P30'
                            ? 'border-2 border-[#2C5E43] ring-2 ring-emerald-200'
                            : 'border border-gray-300'
                        }`}
                        placeholder="--"
                      />
                    </div>
                    <div>
                      <label
                        className={`block text-[10px] font-bold mb-1 text-center ${
                          focusedPesee === 'P90' ? 'text-[#2C5E43]' : 'text-gray-500'
                        }`}
                      >
                        P90 (≥ J+60)
                      </label>
                      <input
                        ref={p90InputRef}
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editP90}
                        onChange={e => setEditP90(e.target.value)}
                        className={`w-full rounded-lg p-2.5 text-center text-sm font-bold bg-white focus:ring-2 focus:ring-[#2C5E43] outline-none ${
                          focusedPesee === 'P90'
                            ? 'border-2 border-[#2C5E43] ring-2 ring-emerald-200'
                            : 'border border-gray-300'
                        }`}
                        placeholder="--"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSavePesees}
                  className="w-full bg-[#2C5E43] text-white font-bold py-4 rounded-xl shadow-md hover:bg-[#245035] transition-colors"
                >
                  {isAr ? "حفظ الأوزان" : "Enregistrer les pesées"}
                </button>
              </>
            ) : (
              /* PROPOSITION DE CLASSEMENT AVEC VÉRIFICATION DE COMPATIBILITÉ DU LOT */
              <>
                <h2 className="text-lg font-extrabold text-gray-800 text-center mb-1">
                  {uiText("Analyse de Croissance (P90 enregistrée)")}
                </h2>
                <p className="text-center text-xs text-gray-500 mb-4">
                  {uiText("Statut actuel conservé :")} <strong>{getStatutLabel(expectedStatutSnapshot)}</strong>
                </p>

                <div className={`text-center p-5 rounded-2xl mb-4 ${routingResult.routeColor}`}>
                  <p className="font-black text-lg mb-1">{routingResult.routeLabel}</p>
                  <p className="text-xs opacity-90">{routingResult.routeDetails}</p>
                </div>

                <div className="bg-gray-50 p-4 rounded-xl space-y-2 mb-4 text-sm">
                  <div className="flex justify-between">
                    <span>{uiText("GMQ P0 → P30 (")}{routingResult.days1 ?? 30} j) :</span>
                    <b>{routingResult.gmq1} g/j</b>
                  </div>
                  <div className="flex justify-between">
                    <span>{uiText("GMQ P30 → P90 (")}{routingResult.days2 ?? 60} j) :</span>
                    <b>{routingResult.gmq2} g/j</b>
                  </div>
                  <div className="flex justify-between border-t pt-2 mt-2 text-base">
                    <span className="font-bold">
                      {uiText("GMQ Global (")}{routingResult.daysGlobal ?? 90} j) :
                    </span>
                    <b className="text-[#2C5E43]">{routingResult.gmqGlobal} g/j</b>
                  </div>
                </div>

                {/* Information sur l'impact sur le lot actuel */}
                {currentLotSnapshot && isLotIncompatible && (
                  <div className="bg-amber-50 border border-amber-300 text-amber-900 p-3.5 rounded-xl mb-4 text-xs space-y-1">
                    <p className="font-extrabold">
                      {uiText("⚠️ Lot actuel incompatible : «")} {currentLotSnapshot.nom} » ({currentLotSnapshot.type})
                    </p>
                    <p>
                      {uiText("Si vous confirmez ce reclassement, l'animal sera retiré de ce lot : effectif")}{' '}
                      <strong>
                        {currentLotSnapshot.effectif_N} → {Math.max(0, currentLotSnapshot.effectif_N - 1)} {uiText("tête(s)")}
                      </strong>
                      .
                    </p>
                    <p className="opacity-80">
                      {uiText("Il ne sera pas déplacé automatiquement vers un autre lot.")}
                    </p>
                  </div>
                )}

                {currentLotSnapshot && !isLotIncompatible && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl mb-4 text-xs font-semibold">
                    {uiText("✓ Compatible avec le lot actuel «")} {currentLotSnapshot.nom} {uiText("» : l'animal y restera affecté.")}
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleConfirmRouting}
                    className={`w-full text-white font-bold py-3.5 rounded-xl shadow-md transition-colors ${
                      isLotIncompatible
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-[#2C5E43] hover:bg-[#245035]'
                    }`}
                  >
                    {isLotIncompatible
                      ? `Confirmer le classement (${getStatutLabel(routingResult.route)}) et retirer du lot`
                      : `Valider le classement : ${getStatutLabel(routingResult.route)}`}
                  </button>
                  <button
                    type="button"
                    onClick={closeAndRefresh}
                    className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 rounded-xl transition-colors text-sm"
                  >
                    {uiText("Garder le statut actuel (ne pas reclasser)")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
