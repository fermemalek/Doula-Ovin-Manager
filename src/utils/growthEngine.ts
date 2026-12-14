// src/utils/growthEngine.ts

export type RouteType = 'engraissement' | 'reproduction' | 'revente' | 'selection_race' | 'stock';

export interface GrowthResult {
  gmq1: number | null; // GMQ P0 à P30
  gmq2: number | null; // GMQ P30 à P90
  gmqGlobal: number | null; // GMQ P0 à P90
  route: RouteType;
  routeLabel: string;
  routeColor: string;
  routeDetails: string;
}

export const calculateGrowthAndRoute = (
  p0: number, 
  p30: number | null, 
  p90: number | null, 
  sexe: 'male' | 'femelle' | ''
): GrowthResult => {
  const result: GrowthResult = {
    gmq1: null, gmq2: null, gmqGlobal: null,
    route: 'stock', routeLabel: 'En attente', routeColor: 'bg-gray-100 text-gray-800', routeDetails: ''
  };

  if (p30 !== null) {
    result.gmq1 = parseFloat(((p30 - p0) / 30).toFixed(1));
  }

  if (p30 !== null && p90 !== null) {
    result.gmq2 = parseFloat(((p90 - p30) / 60).toFixed(1));
    result.gmqGlobal = parseFloat(((p90 - p0) / 90).toFixed(1));

    const gmq = result.gmqGlobal;

    // ALGORITHME DE ROUTAGE AUTO
    if (gmq >= 250) {
      result.route = 'engraissement';
      result.routeLabel = 'ENGRAISSEMENT INTENSIF';
      result.routeColor = 'bg-green-100 text-green-800';
      result.routeDetails = 'Excellent potentiel de croissance. À basculer en lot d\'engraissement pour finition.';
    } else if (gmq >= 180 && gmq < 250) {
      if (sexe === 'femelle') {
        result.route = 'reproduction';
        result.routeLabel = 'TROUPEAU PRODUCTION / SOUCHE';
        result.routeColor = 'bg-yellow-100 text-yellow-800';
        result.routeDetails = 'Croissance conforme. Analyser pour le renouvellement du cheptel reproducteur.';
      } else {
        result.route = 'reproduction';
        result.routeLabel = 'PRODUCTION CLASSIQUE';
        result.routeColor = 'bg-yellow-100 text-yellow-800';
        result.routeDetails = 'Mâle conforme pour la production standard (non intensif).';
      }
    } else if (gmq < 180) {
      result.route = 'revente';
      result.routeLabel = 'SIGNALÉ POUR REVENTE RAPIDE';
      result.routeColor = 'bg-red-100 text-red-800';
      result.routeDetails = 'Croissance insuffisante. Animal non rentable. Réorienter vers vente immédiate pour libérer la place.';
    }
  }

  return result;
};
