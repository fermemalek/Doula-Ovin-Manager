// src/utils/gestation.ts
import type { Animal, GestationMode } from '../db';

/**
 * Référence scientifique ovine :
 * https://www.ontario.ca/page/assisting-ewe-lambing
 *
 * Durée moyenne de gestation : 147 jours.
 * Fenêtre indicative d'agnelage : 144 jours (début) à 151 jours (fin).
 * Ces valeurs constituent des estimations biologiques et peuvent varier selon les animaux.
 */
export const GESTATION_AVERAGE_DAYS = 147;
export const GESTATION_EARLY_DAYS = 144;
export const GESTATION_LATE_DAYS = 151;
export const ESTIMATION_DAYS_PER_MONTH = 30;

export const GESTATION_REFERENCE_URL = 'https://www.ontario.ca/page/assisting-ewe-lambing';

export const getTodayLocalYmd = (now: Date = new Date()): string => {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export function validAnimalDate(value: string, birth?: string, death?: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10) === value && value <= getTodayLocalYmd() &&
    (!birth || value >= birth.slice(0,10)) && (!death || value <= death.slice(0,10));
}

export const addDaysYmd = (ymd: string, days: number): string => {
  const clean = ymd.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new Error(`Date calendaire invalide : ${ymd}`);
  }
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

export const diffDaysYmd = (fromYmd: string, toYmd: string): number => {
  const [fy, fm, fd] = fromYmd.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = toYmd.slice(0, 10).split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
};

export interface GestationCalculation {
  mode: GestationMode;
  dateSaillie?: string;
  dateConstat: string;
  dateAgnelagePrevue?: string;
  dateAgnelageDebut?: string;
  dateAgnelageFin?: string;
  elapsedDays?: number;
  remainingDays?: number; // Négatif si terme moyen dépassé (jamais remplacé par aujourd'hui)
  isOverdue: boolean;
  isPastLateWindow: boolean;
  inconsistencyWarning?: string;
}

/**
 * MODE A — Date de saillie connue
 */
export const computeGestationFromMating = (
  dateSaillie: string,
  todayYmd: string = getTodayLocalYmd()
): GestationCalculation => {
  const cleanSaillie = dateSaillie.slice(0, 10);
  const dateAgnelagePrevue = addDaysYmd(cleanSaillie, GESTATION_AVERAGE_DAYS);
  const dateAgnelageDebut = addDaysYmd(cleanSaillie, GESTATION_EARLY_DAYS);
  const dateAgnelageFin = addDaysYmd(cleanSaillie, GESTATION_LATE_DAYS);
  const elapsedDays = diffDaysYmd(cleanSaillie, todayYmd);
  const remainingDays = diffDaysYmd(todayYmd, dateAgnelagePrevue);
  const lateOffset = diffDaysYmd(todayYmd, dateAgnelageFin);

  return {
    mode: 'saillie_connue',
    dateSaillie: cleanSaillie,
    dateConstat: todayYmd,
    dateAgnelagePrevue,
    dateAgnelageDebut,
    dateAgnelageFin,
    elapsedDays,
    remainingDays,
    isOverdue: remainingDays < 0,
    isPastLateWindow: lateOffset < 0
  };
};

/**
 * MODE B — Durée de gestation estimée (convention 30 jours par mois + jours supplémentaires)
 * Ne remplace JAMAIS une date dépassée par la date du jour : conserve la date réelle calculée.
 */
export const computeGestationFromEstimate = (
  dateConstat: string,
  moisEstimes: number,
  joursSup: number = 0,
  todayYmd: string = getTodayLocalYmd()
): GestationCalculation => {
  const cleanConstat = dateConstat.slice(0, 10);
  const elapsedAtConstat = Math.round(moisEstimes * ESTIMATION_DAYS_PER_MONTH + joursSup);
  const remainingAtConstat = GESTATION_AVERAGE_DAYS - elapsedAtConstat;

  const dateAgnelagePrevue = addDaysYmd(cleanConstat, remainingAtConstat);
  const dateAgnelageDebut = addDaysYmd(
    dateAgnelagePrevue,
    GESTATION_EARLY_DAYS - GESTATION_AVERAGE_DAYS
  );
  const dateAgnelageFin = addDaysYmd(
    dateAgnelagePrevue,
    GESTATION_LATE_DAYS - GESTATION_AVERAGE_DAYS
  );

  const daysSinceConstat = diffDaysYmd(cleanConstat, todayYmd);
  const elapsedDays = elapsedAtConstat + daysSinceConstat;
  const remainingDays = diffDaysYmd(todayYmd, dateAgnelagePrevue);
  const lateOffset = diffDaysYmd(todayYmd, dateAgnelageFin);

  let inconsistencyWarning: string | undefined;
  if (elapsedAtConstat > 155) {
    inconsistencyWarning = `Durée estimée (${elapsedAtConstat} j) supérieure au terme biologique ovin (147 j) : incohérence à vérifier (dépassement de ${elapsedAtConstat - GESTATION_AVERAGE_DAYS} j).`;
  } else if (elapsedAtConstat > GESTATION_AVERAGE_DAYS) {
    inconsistencyWarning = `Terme moyen (147 j) déjà dépassé de ${elapsedAtConstat - GESTATION_AVERAGE_DAYS} jour(s) à la date du constat.`;
  }

  return {
    mode: 'duree_estimee',
    dateConstat: cleanConstat,
    dateAgnelagePrevue,
    dateAgnelageDebut,
    dateAgnelageFin,
    elapsedDays,
    remainingDays,
    isOverdue: remainingDays < 0,
    isPastLateWindow: lateOffset < 0,
    inconsistencyWarning
  };
};

/**
 * MODE C — Gestation confirmée, durée inconnue (aucune date inventée)
 */
export const computeGestationUnknownDuration = (
  dateConstat: string
): GestationCalculation => {
  return {
    mode: 'duree_inconnue',
    dateConstat: dateConstat.slice(0, 10),
    isOverdue: false,
    isPastLateWindow: false
  };
};

/**
 * Compatibilité pour le calcul direct à partir d'un nombre de mois estimés (base 147j, 30j/mois).
 */
export const computeExpectedLambingDate = (
  moisGestation: number,
  refDateIso?: string,
  joursSup: number = 0
): string => {
  const constat =
    refDateIso && /^\d{4}-\d{2}-\d{2}/.test(refDateIso)
      ? refDateIso.slice(0, 10)
      : getTodayLocalYmd();
  const calc = computeGestationFromEstimate(constat, moisGestation, joursSup, constat);
  return calc.dateAgnelagePrevue!;
};

/**
 * Retourne les jours restants jusqu'à la date d'agnelage prévue stockée (sans la recalculer !).
 */
export const getDaysUntilLambing = (
  dateAgnelagePrevue?: string,
  todayYmd: string = getTodayLocalYmd()
): number | null => {
  if (!dateAgnelagePrevue || !/^\d{4}-\d{2}-\d{2}/.test(dateAgnelagePrevue)) return null;
  return diffDaysYmd(todayYmd, dateAgnelagePrevue.slice(0, 10));
};

/**
 * Retourne une estimation lisible des jours écoulés à partir de la date d'agnelage stockée.
 */
export const getElapsedGestationDays = (
  animal: Pick<Animal, 'est_gestante' | 'date_saillie' | 'date_agnelage_prevue'>,
  todayYmd: string = getTodayLocalYmd()
): number | null => {
  if (!animal.est_gestante) return null;
  if (animal.date_saillie && /^\d{4}-\d{2}-\d{2}/.test(animal.date_saillie)) {
    return diffDaysYmd(animal.date_saillie, todayYmd);
  }
  if (animal.date_agnelage_prevue && /^\d{4}-\d{2}-\d{2}/.test(animal.date_agnelage_prevue)) {
    const remaining = diffDaysYmd(todayYmd, animal.date_agnelage_prevue);
    return GESTATION_AVERAGE_DAYS - remaining;
  }
  return null;
};

export const getCurrentGestationMonths = (animal: Animal): number | null => {
  if (!animal.est_gestante) return null;
  const elapsed = getElapsedGestationDays(animal);
  if (elapsed !== null) {
    return parseFloat((elapsed / ESTIMATION_DAYS_PER_MONTH).toFixed(1));
  }
  return animal.mois_gestation ?? null;
};

export const MIN_GESTATION_MANAGEMENT_AGE_DAYS = 180; // Garde de gestion (sans inventer de seuil médical)

export interface GestationEligibilityResult {
  eligible: boolean;
  reason?: string;
  ageStatus: 'inconnu' | 'immature' | 'adulte';
  legacyInconsistencyWarning?: string;
}

/**
 * Contrôle l'éligibilité d'un animal à la déclaration de gestation (OV-ORDRE-006 Point 3) :
 * - Bloque mâles, animaux décédés/mort-nés et jeunes immatures dont la date de naissance est connue (< 180 j).
 * - Distingue explicitement "âge inconnu" (autorisé avec vigilance) et "immaturité connue" (bloqué).
 * - Signale toute incohérence sur une ancienne fiche déjà marquée gestante sans effacer les données.
 */
export const evaluateGestationEligibility = (
  animal: Pick<Animal, 'sexe' | 'statut' | 'est_mort_ne' | 'date_naissance' | 'date_arrivee' | 'origine' | 'est_gestante'>,
  todayYmd: string = getTodayLocalYmd()
): GestationEligibilityResult => {
  const hasLegacyFlag = Boolean(animal.est_gestante);

  if (animal.statut === 'decede' || animal.est_mort_ne) {
    return {
      eligible: false,
      ageStatus: 'inconnu',
      reason: 'Gestation impossible : cet animal est décédé ou mort-né.',
      legacyInconsistencyWarning: hasLegacyFlag
        ? 'Incohérence détectée : cet animal décédé portait un ancien indicateur de gestation.'
        : undefined
    };
  }

  if (animal.sexe !== 'femelle') {
    return {
      eligible: false,
      ageStatus: 'inconnu',
      reason: 'Gestation impossible : réservée aux femelles.',
      legacyInconsistencyWarning: hasLegacyFlag
        ? 'Incohérence détectée : cet animal mâle portait un ancien indicateur de gestation.'
        : undefined
    };
  }

  const birthRef = animal.date_naissance || (animal.origine === 'naissance' ? animal.date_arrivee : undefined);
  if (!birthRef || !/^\d{4}-\d{2}-\d{2}/.test(birthRef)) {
    return {
      eligible: true,
      ageStatus: 'inconnu'
    };
  }

  const ageDays = diffDaysYmd(birthRef.slice(0, 10), todayYmd);
  if (ageDays < MIN_GESTATION_MANAGEMENT_AGE_DAYS) {
    return {
      eligible: false,
      ageStatus: 'immature',
      reason: `Gestation bloquée : jeune femelle immature (${Math.max(0, ageDays)} jours < ${MIN_GESTATION_MANAGEMENT_AGE_DAYS} j).`,
      legacyInconsistencyWarning: hasLegacyFlag
        ? `Incohérence détectée : cette jeune femelle (${Math.max(0, ageDays)} j) portait un ancien indicateur de gestation.`
        : undefined
    };
  }

  return {
    eligible: true,
    ageStatus: 'adulte'
  };
};

