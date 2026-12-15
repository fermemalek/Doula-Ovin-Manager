// src/utils/gestation.ts
import type { Animal } from '../db';

export const GESTATION_DURATION_MONTHS = 6;
const DAYS_PER_MONTH = 30;

export const computeExpectedLambingDate = (
  moisGestation: number,
  refDateIso?: string
): string => {
  const clamped = Math.max(0, Math.min(GESTATION_DURATION_MONTHS, moisGestation));
  const remainingDays = Math.max(0, Math.round((GESTATION_DURATION_MONTHS - clamped) * DAYS_PER_MONTH));

  let base: Date;
  if (refDateIso && /^\d{4}-\d{2}-\d{2}/.test(refDateIso)) {
    const [y, m, d] = refDateIso.slice(0, 10).split('-').map(Number);
    base = new Date(Date.UTC(y, m - 1, d + remainingDays));
  } else {
    const now = new Date();
    base = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + remainingDays));
  }

  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, '0');
  const d = String(base.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const getCurrentGestationMonths = (animal: Animal): number | null => {
  if (!animal.est_gestante) return null;
  if (animal.date_agnelage_prevue) {
    const due = new Date(`${animal.date_agnelage_prevue}T00:00:00`).getTime();
    if (!isNaN(due)) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const remainingDays = (due - today.getTime()) / (1000 * 60 * 60 * 24);
      const elapsedMonths = GESTATION_DURATION_MONTHS - remainingDays / DAYS_PER_MONTH;
      return Math.max(0, Math.min(GESTATION_DURATION_MONTHS, parseFloat(elapsedMonths.toFixed(1))));
    }
  }
  return animal.mois_gestation ?? 0;
};

export const getDaysUntilLambing = (dateAgnelagePrevue?: string): number | null => {
  if (!dateAgnelagePrevue) return null;
  const due = new Date(`${dateAgnelagePrevue}T00:00:00`).getTime();
  if (isNaN(due)) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.floor((due - today.getTime()) / (1000 * 60 * 60 * 24));
};
