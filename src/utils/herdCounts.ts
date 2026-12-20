// src/utils/herdCounts.ts
import type { Animal, Lot } from '../db';

export interface HerdSummary {
  totalVivantsPresents: number;
  enReserve: number;
  enReproduction: number;
  enEngraissement: number;
  enRevente: number;
  enSelection: number;
  agneaux: number; // Sous-catégorie (vivants < 6 mois issus de naissance) — clairement identifiée pour éviter tout double comptage
  vendus: number;
  decedes: number;
  mortNes: number;
  lotsActifs: number;
  tetesDansLots: number;
}

const LAMB_MAX_AGE_DAYS = 180;

export const computeHerdSummary = (
  animals: Animal[],
  lots: Lot[],
  nowMs: number = Date.now()
): HerdSummary => {
  let enReserve = 0;
  let enReproduction = 0;
  let enEngraissement = 0;
  let enRevente = 0;
  let enSelection = 0;
  let agneaux = 0;
  let vendus = 0;
  let decedes = 0;
  let mortNes = 0;

  const livingPresentIds = new Set<string>();

  for (const a of animals) {
    if (a.est_mort_ne || a.etat_naissance === 'mort_ne') {
      mortNes++;
      continue;
    }
    if (a.statut === 'decede') {
      decedes++;
      continue;
    }
    if (a.statut === 'vendu') {
      vendus++;
      continue;
    }

    if (a.statut === 'restitue') continue;
    livingPresentIds.add(a.id);

    switch (a.statut) {
      case 'stock':
        enReserve++;
        break;
      case 'reproduction':
        enReproduction++;
        break;
      case 'engraissement':
        enEngraissement++;
        break;
      case 'revente':
        enRevente++;
        break;
      case 'selection_race':
        enSelection++;
        break;
      default:
        enReserve++;
        break;
    }

    if (a.origine === 'naissance') {
      const refStr = a.date_naissance || a.date_arrivee;
      const refMs = refStr ? Date.parse(refStr) : NaN;
      if (!isNaN(refMs)) {
        const ageDays = (nowMs - refMs) / (1000 * 60 * 60 * 24);
        if (ageDays < LAMB_MAX_AGE_DAYS) {
          agneaux++;
        }
      }
    }
  }

  // Compter les têtes uniques vivantes réellement affectées à au moins un lot (sans double comptage)
  const assignedLivingIds = new Set<string>();
  for (const lot of lots) {
    for (const id of lot.animal_ids) {
      if (livingPresentIds.has(id)) {
        assignedLivingIds.add(id);
      }
    }
  }

  return {
    totalVivantsPresents: livingPresentIds.size,
    enReserve,
    enReproduction,
    enEngraissement,
    enRevente,
    enSelection,
    agneaux,
    vendus,
    decedes,
    mortNes,
    lotsActifs: lots.length,
    tetesDansLots: assignedLivingIds.size
  };
};
