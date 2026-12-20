// src/utils/reproductiveStats.ts
import type {
  Animal,
  GestationRecord,
  IssueGestationRecord,
  MiseBasRecord,
  Pesee
} from '../db';
import { diffDaysYmd, validAnimalDate } from './gestation';

function validWeaning(a: Animal) {
  return !!a.date_sevrage && validAnimalDate(a.date_sevrage, a.date_naissance, a.date_deces);
}
const WEANING_AGE_DAYS = 90;

export interface AnnualCareerRow {
  year: number;
  gestations: number;
  misesBas: number;
  agneauxNes: number;
  mortNes: number;
  avortements: number;
  pertesEmbryonnaires: number;
  decesAvantSevrage: number;
  sevres: number;
}

export interface ReproductiveKPIs {
  prolificite: number | null; // agneaux nés / mises bas (arrondi 2 déc.)
  tauxMultiplesPct: number | null; // mises bas multiples / mises bas * 100 (arrondi 1 déc.)
  mortinatalitePct: number | null; // mort-nés / agneaux nés * 100 (arrondi 1 déc.)
  mortaliteAvantSevragePct: number | null; // décès avant sevrage / nés vivants * 100 (arrondi 1 déc.)
  intervalleMoyenMisesBasJours: number | null; // moyenne des écarts en jours entre mises bas successives
  tauxPertesGestationPct: number | null; // pertes confirmées / gestations à issue connue * 100 (arrondi 1 déc.)
}

export interface EweCareerSummary {
  eweId: string;
  annual: AnnualCareerRow[];
  totals: {
    gestations: number;
    misesBas: number;
    agneauxNes: number;
    nesVivants: number;
    mortNes: number;
    avortements: number;
    pertesEmbryonnaires: number;
    decesAvantSevrage: number;
    sevres: number;
  };
  kpis: ReproductiveKPIs;
  descendants: Animal[];
}

export interface RamCareerSummary {
  ramId: string;
  sailliesCount: number;
  brebisAssocieesCount: number;
  descendantsCount: number;
  malesCount: number;
  femellesCount: number;
  naissancesMultiplesCount: number;
  descendantsVivantsCount: number;
  avgP0: number | null;
  avgP30: number | null;
  avgP90: number | null;
  mortaliteCount: number;
  conservesReproCount: number;
  descendants: Animal[];
}

const isDeceasedBeforeWeaning = (lamb: Animal): boolean => {
  if (lamb.est_mort_ne || lamb.etat_naissance === 'mort_ne') return false;
  if (validWeaning(lamb) || lamb.statut !== 'decede') return false;
  if (!lamb.date_naissance || !lamb.date_deces) return true;
  const days = diffDaysYmd(lamb.date_naissance, lamb.date_deces);
  return days < WEANING_AGE_DAYS;
};

const computeAverageIntervalDays = (datesYmd: string[]): number | null => {
  const sorted = datesYmd
    .filter(d => /^\d{4}-\d{2}-\d{2}/.test(d))
    .map(d => d.slice(0, 10))
    .sort();
  if (sorted.length < 2) return null;
  let totalDiff = 0;
  for (let i = 1; i < sorted.length; i++) {
    totalDiff += diffDaysYmd(sorted[i - 1], sorted[i]);
  }
  return Math.round(totalDiff / (sorted.length - 1));
};

const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;

export const computeReproductiveKPIs = (params: {
  misesBas: MiseBasRecord[];
  agneaux: Animal[];
  gestations: GestationRecord[];
  issues: IssueGestationRecord[];
}): ReproductiveKPIs => {
  const { misesBas, agneaux, gestations, issues } = params;

  const totalMisesBas = misesBas.length;
  const multiples = misesBas.filter(m => m.nombre_agneaux >= 2).length;
  const totalAgneauxFromMb = misesBas.reduce((s, m) => s + m.nombre_agneaux, 0);
  const totalAgneaux = totalAgneauxFromMb > 0 ? totalAgneauxFromMb : agneaux.length;
  const totalMortNesFromMb = misesBas.reduce((s, m) => s + m.nombre_mort_nes, 0);
  const totalMortNes =
    totalAgneauxFromMb > 0
      ? totalMortNesFromMb
      : agneaux.filter(a => a.est_mort_ne || a.etat_naissance === 'mort_ne').length;

  const nesVivants = Math.max(0, totalAgneaux - totalMortNes);
  const decesAvantSevrage = agneaux.filter(isDeceasedBeforeWeaning).length;

  const gestationsIssueConnue = gestations.filter(
    g => g.statut !== 'en_cours' && g.statut !== 'suspicion_perte' && g.statut !== 'issue_inconnue' && g.statut !== 'diagnostic_errone'
  );
  const pertesConfirmeesFromGest = gestationsIssueConnue.filter(
    g => g.statut === 'avortement' || g.statut === 'perte_embryonnaire' || g.statut === 'mort_ne'
  ).length;
  const pertesConfirmeesFromIssues = issues.filter(
    i =>
      i.statut_confirmation === 'confirme' &&
      (i.type_issue === 'avortement' || i.type_issue === 'perte_embryonnaire')
  ).length;

  const denomPertes = gestationsIssueConnue.length;
  const numPertes = Math.max(pertesConfirmeesFromGest, Math.min(pertesConfirmeesFromIssues, denomPertes));

  return {
    prolificite: totalMisesBas > 0 ? round2(totalAgneaux / totalMisesBas) : null,
    tauxMultiplesPct: totalMisesBas > 0 ? round1((multiples / totalMisesBas) * 100) : null,
    mortinatalitePct: totalAgneaux > 0 ? round1((totalMortNes / totalAgneaux) * 100) : null,
    mortaliteAvantSevragePct: nesVivants > 0 ? round1((decesAvantSevrage / nesVivants) * 100) : null,
    intervalleMoyenMisesBasJours: computeAverageIntervalDays(misesBas.map(m => m.date_mise_bas)),
    tauxPertesGestationPct: denomPertes > 0 ? round1((numPertes / denomPertes) * 100) : null
  };
};

export const computeEweCareer = (
  eweId: string,
  allAnimals: Animal[],
  allGestations: GestationRecord[],
  allMisesBas: MiseBasRecord[],
  allIssues: IssueGestationRecord[]
): EweCareerSummary => {
  const descendants = allAnimals.filter(a => a.id_mere === eweId);
  const gestations = allGestations.filter(g => g.animal_id === eweId);
  const misesBas = allMisesBas.filter(m => m.mere_id === eweId);
  const issues = allIssues.filter(i => i.animal_id === eweId);

  const byYear = new Map<number, AnnualCareerRow>();
  const ensureYear = (y: number): AnnualCareerRow => {
    let row = byYear.get(y);
    if (!row) {
      row = {
        year: y,
        gestations: 0,
        misesBas: 0,
        agneauxNes: 0,
        mortNes: 0,
        avortements: 0,
        pertesEmbryonnaires: 0,
        decesAvantSevrage: 0,
        sevres: 0
      };
      byYear.set(y, row);
    }
    return row;
  };

  for (const g of gestations) {
    const y = parseInt((g.date_cloture || g.date_constat || g.date_creation).slice(0, 4), 10);
    if (!isNaN(y)) ensureYear(y).gestations++;
  }

  for (const mb of misesBas) {
    const y = parseInt(mb.date_mise_bas.slice(0, 4), 10);
    if (!isNaN(y)) {
      const row = ensureYear(y);
      row.misesBas++;
      row.agneauxNes += mb.nombre_agneaux;
      row.mortNes += mb.nombre_mort_nes;
    }
  }

  for (const iss of issues) {
    if (iss.statut_confirmation !== 'confirme') continue;
    const y = parseInt(iss.date_evenement.slice(0, 4), 10);
    if (isNaN(y)) continue;
    if (iss.type_issue === 'avortement') ensureYear(y).avortements++;
    if (iss.type_issue === 'perte_embryonnaire') ensureYear(y).pertesEmbryonnaires++;
  }

  for (const d of descendants) {
    const y = parseInt((d.date_naissance || d.date_arrivee || d.date_creation).slice(0, 4), 10);
    if (isNaN(y)) continue;
    const row = ensureYear(y);
    if (d.est_mort_ne || d.etat_naissance === 'mort_ne') {
      // Déjà compté dans misesBas si lié à une mise_bas, sinon compter ici
      if (!d.mise_bas_id) {
        row.agneauxNes++;
        row.mortNes++;
      }
      continue;
    }
    if (!d.mise_bas_id) row.agneauxNes++;
    if (isDeceasedBeforeWeaning(d)) {
      row.decesAvantSevrage++;
    } else if (validWeaning(d)) {
      // OV-ORDRE-007 : exiger un sevrage explicitement enregistré pour compter un agneau sevré !
      row.sevres++;
    }
  }

  const annual = [...byYear.values()].sort((a, b) => a.year - b.year);
  const totals = annual.reduce(
    (acc, r) => ({
      gestations: acc.gestations + r.gestations,
      misesBas: acc.misesBas + r.misesBas,
      agneauxNes: acc.agneauxNes + r.agneauxNes,
      nesVivants: acc.nesVivants + Math.max(0, r.agneauxNes - r.mortNes),
      mortNes: acc.mortNes + r.mortNes,
      avortements: acc.avortements + r.avortements,
      pertesEmbryonnaires: acc.pertesEmbryonnaires + r.pertesEmbryonnaires,
      decesAvantSevrage: acc.decesAvantSevrage + r.decesAvantSevrage,
      sevres: acc.sevres + r.sevres
    }),
    {
      gestations: 0,
      misesBas: 0,
      agneauxNes: 0,
      nesVivants: 0,
      mortNes: 0,
      avortements: 0,
      pertesEmbryonnaires: 0,
      decesAvantSevrage: 0,
      sevres: 0
    }
  );

  const kpis = computeReproductiveKPIs({ misesBas, agneaux: descendants, gestations, issues });

  return {
    eweId,
    annual,
    totals,
    kpis,
    descendants
  };
};

export const computeRamCareer = (
  ramId: string,
  allAnimals: Animal[],
  allGestations: GestationRecord[],
  allMisesBas: MiseBasRecord[],
  allPesees: Pesee[]
): RamCareerSummary => {
  const descendants = allAnimals.filter(a => a.id_pere === ramId);
  const descendantIds = new Set(descendants.map(d => d.id));
  const ramGestations = allGestations.filter(g => g.id_belier === ramId);
  const ramMisesBas = allMisesBas.filter(m => m.pere_id === ramId);

  const associatedEwes = new Set<string>();
  for (const g of ramGestations) associatedEwes.add(g.animal_id);
  for (const m of ramMisesBas) if (m.mere_id && m.mere_id !== 'Inconnue') associatedEwes.add(m.mere_id);
  for (const d of descendants) if (d.id_mere && d.id_mere !== 'Inconnue') associatedEwes.add(d.id_mere);

  const avgType = (type: 'P0' | 'P30' | 'P90'): number | null => {
    const vals = allPesees
      .filter(p => descendantIds.has(p.animal_id) && p.type_pesee === type && p.poids > 0)
      .map(p => p.poids);
    if (vals.length === 0) return null;
    return round2(vals.reduce((s, v) => s + v, 0) / vals.length);
  };

  return {
    ramId,
    sailliesCount: ramGestations.length,
    brebisAssocieesCount: associatedEwes.size,
    descendantsCount: descendants.length,
    malesCount: descendants.filter(d => d.sexe === 'male').length,
    femellesCount: descendants.filter(d => d.sexe === 'femelle').length,
    naissancesMultiplesCount: ramMisesBas.filter(m => m.nombre_agneaux >= 2).length,
    descendantsVivantsCount: descendants.filter(d => d.statut !== 'decede' && !d.est_mort_ne).length,
    avgP0: avgType('P0'),
    avgP30: avgType('P30'),
    avgP90: avgType('P90'),
    mortaliteCount: descendants.filter(d => d.statut === 'decede' || d.est_mort_ne).length,
    conservesReproCount: descendants.filter(d => d.statut === 'reproduction' || d.statut === 'selection_race').length,
    descendants
  };
};
