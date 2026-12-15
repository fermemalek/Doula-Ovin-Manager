// src/utils/growthEngine.ts

export type RouteType = 'engraissement' | 'reproduction' | 'revente' | 'selection_race' | 'stock';

export interface GrowthDates {
  dateP0?: string;
  dateP30?: string;
  dateP90?: string;
}

export interface GrowthResult {
  gmq1: number | null; // GMQ P0 à P30 (en g/jour)
  gmq2: number | null; // GMQ P30 à P90 (en g/jour)
  gmqGlobal: number | null; // GMQ P0 à P90 (en g/jour)
  days1: number | null; // Nombre réel de jours P0 -> P30
  days2: number | null; // Nombre réel de jours P30 -> P90
  daysGlobal: number | null; // Nombre réel de jours P0 -> P90
  route: RouteType;
  routeLabel: string;
  routeColor: string;
  routeDetails: string;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const getElapsedDays = (startIso?: string, endIso?: string, fallbackDays?: number): number | null => {
  if (startIso && endIso) {
    const start = new Date(startIso);
    const end = new Date(endIso);
    if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
      const diff = (end.getTime() - start.getTime()) / MS_PER_DAY;
      if (diff > 0) {
        return Math.max(1, Math.round(diff));
      }
    }
  }
  return fallbackDays ?? null;
};

export const calculateGrowthAndRoute = (
  p0: number,
  p30: number | null,
  p90: number | null,
  sexe: 'male' | 'femelle' | '',
  dates?: GrowthDates
): GrowthResult => {
  const result: GrowthResult = {
    gmq1: null,
    gmq2: null,
    gmqGlobal: null,
    days1: null,
    days2: null,
    daysGlobal: null,
    route: 'stock',
    routeLabel: 'En attente',
    routeColor: 'bg-gray-100 text-gray-800',
    routeDetails: ''
  };

  if (p30 !== null) {
    const days1 = getElapsedDays(dates?.dateP0, dates?.dateP30, 30);
    if (days1 && days1 > 0) {
      result.days1 = days1;
      // Conversion kg -> grammes (* 1000) divisée par le nombre réel de jours
      result.gmq1 = parseFloat((((p30 - p0) * 1000) / days1).toFixed(1));
    }
  }

  if (p30 !== null && p90 !== null) {
    const days2 = getElapsedDays(dates?.dateP30, dates?.dateP90, 60);
    const daysGlobal = getElapsedDays(dates?.dateP0, dates?.dateP90, 90);

    if (days2 && days2 > 0) {
      result.days2 = days2;
      result.gmq2 = parseFloat((((p90 - p30) * 1000) / days2).toFixed(1));
    }

    if (daysGlobal && daysGlobal > 0) {
      result.daysGlobal = daysGlobal;
      result.gmqGlobal = parseFloat((((p90 - p0) * 1000) / daysGlobal).toFixed(1));

      const gmq = result.gmqGlobal;

      // ALGORITHME DE RECOMMANDATION DE ROUTAGE (soumis à validation manuelle)
      if (gmq >= 250) {
        result.route = 'engraissement';
        result.routeLabel = 'ENGRAISSEMENT INTENSIF';
        result.routeColor = 'bg-green-100 text-green-800';
        result.routeDetails =
          "Excellent potentiel de croissance (≥ 250 g/j). À basculer en lot d'engraissement pour finition.";
      } else if (gmq >= 180 && gmq < 250) {
        if (sexe === 'femelle') {
          result.route = 'reproduction';
          result.routeLabel = 'TROUPEAU PRODUCTION / SOUCHE';
          result.routeColor = 'bg-yellow-100 text-yellow-800';
          result.routeDetails =
            'Croissance conforme (180–249 g/j). À conserver pour le renouvellement du cheptel reproducteur.';
        } else {
          result.route = 'reproduction';
          result.routeLabel = 'PRODUCTION CLASSIQUE';
          result.routeColor = 'bg-yellow-100 text-yellow-800';
          result.routeDetails =
            'Mâle conforme (180–249 g/j) pour la production standard (non intensif).';
        }
      } else {
        result.route = 'revente';
        result.routeLabel = 'SIGNALÉ POUR REVENTE RAPIDE';
        result.routeColor = 'bg-red-100 text-red-800';
        result.routeDetails =
          'Croissance insuffisante (< 180 g/j). Envisager une réorientation vers la vente pour libérer la place.';
      }
    }
  }

  return result;
};
