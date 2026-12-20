import { uiText } from '../utils/uiText';
// src/vet/vetMemoryStats.ts
import type {
  Animal,
  DeathRecord,
  DeathRectificationLog,
  HealthRecord,
  IssueGestationRecord,
  Lot,
  VetCaseRecord,
  VetInterventionRecord,
  VetObservation
} from '../db';
import { getAnimalDisplayTag } from '../utils/earTag';
import { checkWithdrawalBeforeSale } from './vetProductsEngine';

export interface SanitaryDashboardStats {
  denominatorAnimals: number;
  distinctAffectedAnimals: number;
  affectedRatePct: number | null; // null si dénominateur === 0
  totalCasesCount: number;
  recurrenceCount: number;
  quarantineCount: number;
  totalVetCostDzd: number;
  vaccinatedDistinctAnimals: number;
  vigilanceAlertActive: boolean;
  vigilanceThresholdPct: number;
  vigilanceMessage?: string;
}

/**
 * Calcule le tableau de bord de la Mémoire Sanitaire Ferme Malek.
 * RÈGLE IMPÉRATIVE :
 * - Toujours afficher le dénominateur et compter les animaux DISTINCTS
 *   (ex: 6 animaux distincts sur 15 = 40,0 % même s'il y a 20 observations/cas).
 * - Aucune déduction automatique de contagion.
 */
export const computeSanitaryMemoryDashboard = (params: {
  animals: Animal[];
  lots: Lot[];
  cases: VetCaseRecord[];
  interventions: VetInterventionRecord[];
  healthRecords: HealthRecord[];
  observations?: VetObservation[];
  periodStart?: string; // YYYY-MM-DD
  periodEnd?: string; // YYYY-MM-DD
  lotId?: number;
  vigilanceThresholdPct?: number; // Seuil configurable validé par le vétérinaire (défaut 20 %)
}): SanitaryDashboardStats => {
  const {
    animals,
    lots,
    cases,
    interventions,
    healthRecords,
    observations = [],
    periodStart,
    periodEnd,
    lotId,
    vigilanceThresholdPct = 20
  } = params;

  const livingPresent = animals.filter(
    a => a.statut !== 'decede' && a.statut !== 'vendu' && a.statut !== 'restitue' && !a.est_mort_ne
  );

  let scopeIds = new Set(livingPresent.map(a => a.id));
  if (lotId !== undefined) {
    const lot = lots.find(l => l.id === lotId);
    scopeIds = new Set((lot?.animal_ids || []).filter(id => scopeIds.has(id)));
  }

  const inPeriod = (dateStr?: string): boolean => {
    if (!dateStr) return true;
    const ymd = dateStr.slice(0, 10);
    if (periodStart && ymd < periodStart) return false;
    if (periodEnd && ymd > periodEnd) return false;
    return true;
  };

  const distinctAffected = new Set<string>();
  let totalCasesCount = 0;
  let recurrenceCount = 0;
  let totalCost = 0;

  for (const c of cases) {
    if (!inPeriod(c.date_debut)) continue;
    const matched = c.animal_ids.filter(id => scopeIds.has(id));
    if (matched.length === 0) continue;
    totalCasesCount++;
    if (c.evolution === 'rechute') recurrenceCount++;
    if (c.cout_total_dzd) totalCost += c.cout_total_dzd;
    for (const id of matched) distinctAffected.add(id);
  }

  for (const obs of observations) {
    if (!inPeriod(obs.date_observation)) continue;
    if (scopeIds.has(obs.animal_id)) distinctAffected.add(obs.animal_id);
  }

  for (const hr of healthRecords) {
    if (!inPeriod(hr.date_intervention)) continue;
    if (!scopeIds.has(hr.animal_id)) continue;
    if (hr.cout_dzd) totalCost += hr.cout_dzd;
    if (hr.type === 'soin' || hr.type === 'consultation') {
      distinctAffected.add(hr.animal_id);
    }
  }

  const vaccinatedDistinct = new Set<string>();
  for (const iv of interventions) {
    if (iv.statut_acte !== 'realise' || !inPeriod(iv.date_reelle)) continue;
    if (iv.cout_dzd) totalCost += iv.cout_dzd;
    if (iv.type_acte === 'vaccin') {
      for (const id of iv.animal_ids) {
        if (scopeIds.has(id)) vaccinatedDistinct.add(id);
      }
    }
  }
  for (const hr of healthRecords) {
    if (hr.type === 'vaccin' && inPeriod(hr.date_intervention) && scopeIds.has(hr.animal_id)) {
      vaccinatedDistinct.add(hr.animal_id);
    }
  }

  const quarantineCount = livingPresent.filter(
    a => scopeIds.has(a.id) && a.etat_sante === 'quarantaine'
  ).length;

  const denominatorAnimals = scopeIds.size;
  const distinctAffectedAnimals = distinctAffected.size;
  const affectedRatePct =
    denominatorAnimals > 0
      ? Math.round((distinctAffectedAnimals / denominatorAnimals) * 1000) / 10
      : null;

  const vigilanceAlertActive =
    affectedRatePct !== null && affectedRatePct >= vigilanceThresholdPct;

  return {
    denominatorAnimals,
    distinctAffectedAnimals,
    affectedRatePct,
    totalCasesCount,
    recurrenceCount,
    quarantineCount,
    totalVetCostDzd: Math.round(totalCost * 100) / 100,
    vaccinatedDistinctAnimals: vaccinatedDistinct.size,
    vigilanceAlertActive,
    vigilanceThresholdPct,
    vigilanceMessage: vigilanceAlertActive
      ? `Seuil de vigilance atteint (${distinctAffectedAnimals}/${denominatorAnimals} animaux distincts = ${affectedRatePct} % ≥ ${vigilanceThresholdPct} %). Contact vétérinaire recommandé (aucune déduction automatique de contagion).`
      : undefined
  };
};

export interface GenealogicalAntecedentSummary {
  disclaimer: string;
  relativesChecked: number;
  relatedCasesCount: number;
  relatedGestationLossesCount: number;
}

/**
 * Explore les antécédents sanitaires dans la lignée (parents, descendants)
 * SANS jamais conclure automatiquement à une origine héréditaire.
 */
export const exploreGenealogicalHealthAntecedents = (
  animalId: string,
  allAnimals: Animal[],
  allCases: VetCaseRecord[],
  allIssues: IssueGestationRecord[]
): GenealogicalAntecedentSummary => {
  const target = allAnimals.find(a => a.id === animalId);
  const relativeIds = new Set<string>();
  if (target?.id_mere && target.id_mere !== 'Inconnue') relativeIds.add(target.id_mere);
  if (target?.id_pere && target.id_pere !== 'Inconnu') relativeIds.add(target.id_pere);
  for (const a of allAnimals) {
    if (a.id_mere === animalId || a.id_pere === animalId) relativeIds.add(a.id);
  }

  const relatedCasesCount = allCases.filter(c =>
    c.animal_ids.some(id => relativeIds.has(id))
  ).length;
  const relatedGestationLossesCount = allIssues.filter(
    i =>
      relativeIds.has(i.animal_id) &&
      i.statut_confirmation === 'confirme' &&
      (i.type_issue === 'avortement' || i.type_issue === 'perte_embryonnaire')
  ).length;

  return {
    disclaimer:
      'Exploration documentaire des antécédents généalogiques uniquement — aucune conclusion héréditaire automatique.',
    relativesChecked: relativeIds.size,
    relatedCasesCount,
    relatedGestationLossesCount
  };
};

/**
 * Génère un aperçu texte partageable du dossier vétérinaire d'un animal
 * (Option à soumettre au propriétaire — aucun envoi WhatsApp automatique).
 */
export const buildShareableVetDossierPreview = (params: {
  arabic?: boolean;
  animal: Animal;
  cases: VetCaseRecord[];
  interventions: VetInterventionRecord[];
  healthRecords: HealthRecord[];
  observations: VetObservation[];
  deathRecord?: DeathRecord | null;
  deathLogs?: DeathRectificationLog[];
}): string => {
  const { animal, cases, interventions, healthRecords, observations, deathRecord, deathLogs = [] } = params;
  const tag = getAnimalDisplayTag(animal);
  const animalCases = cases.filter(c => c.animal_ids.includes(animal.id));
  const animalRecords = healthRecords.filter(r => r.animal_id === animal.id);
  const animalObs = observations.filter(o => o.animal_id === animal.id);
  const isDeceased = animal.statut === 'decede' || Boolean(animal.est_mort_ne);

  const lines = [
    params.arabic ? `=== الملف البيطري — مزرعة مالك ===` : `=== DOSSIER VÉTÉRINAIRE — FERME MALEK ===`,
    params.arabic ? `الحيوان ${tag} (المعرّف الداخلي ${animal.id})` : `Animal : ${tag} (ID interne : ${animal.id})`,
    params.arabic ? `الجنس ${animal.sexe === 'femelle' ? 'أنثى' : 'ذكر'} | السلالة ${animal.race || 'غير معروفة'} | الوزن ${animal.poids_initial} كغ` : `Sexe : ${animal.sexe === 'femelle' ? 'Femelle' : 'Mâle'} | Race : ${animal.race || 'N/C'} | Poids : ${animal.poids_initial} kg`
  ];

  if (isDeceased) {
    // OV-ORDRE-007 : retirer 'sain' et mentions de vente pour un décès ; reprendre observations & soins de décès sans créer de diagnostic
    lines.push(params.arabic ? `الحالة نفوق (${deathRecord?.date_deces || animal.date_deces || 'تاريخ مجهول'})` : `Statut : Décédé (${deathRecord?.date_deces || animal.date_deces || 'date N/C'})`);
    lines.push(
      params.arabic ? `تصنيف السبب ${deathRecord ? uiText(deathRecord.statut_cause) : animal.cause_deces ? 'نص أولي غير مصنّف' : 'سبب مجهول'}` : `Qualification de la cause : ${deathRecord ? deathRecord.statut_cause : animal.cause_deces ? 'Texte initial (non qualifié)' : 'Cause inconnue'}`
    );
    if (deathRecord?.cause_originale_brute || (!deathRecord && animal.cause_deces)) {
      lines.push(params.arabic ? `النص الأصلي المسجل « ${deathRecord?.cause_originale_brute || animal.cause_deces} »` : `Texte initial enregistré : « ${deathRecord?.cause_originale_brute || animal.cause_deces} »`);
    }
    if (deathRecord?.symptomes_observations) {
      lines.push(params.arabic ? `ملاحظات وأعراض مرتبطة بالنفوق ${deathRecord.symptomes_observations}` : `Observations / Symptômes liés au décès : ${deathRecord.symptomes_observations}`);
    }
    if (deathRecord?.soins_recus) {
      lines.push(params.arabic ? `العلاجات قبل النفوق ${deathRecord.soins_recus}` : `Soins reçus avant décès : ${deathRecord.soins_recus}`);
    }
    if (deathLogs.length > 0) {
      lines.push(params.arabic ? `سجل تصحيحات النفوق (${deathLogs.length})` : `Journal des rectifications du décès (${deathLogs.length}) :`);
      for (const l of deathLogs) {
        lines.push(
          params.arabic ? `  • ${l.date_rectification.slice(0, 10)} | ${l.auteur} | السبب ${l.motif} | ${l.champ} « ${l.ancienne_valeur || '—'} » ← « ${l.nouvelle_valeur || '—'} »` : `  • ${l.date_rectification.slice(0, 10)} | ${l.auteur} | Motif : ${l.motif} | ${l.champ} : « ${l.ancienne_valeur || '—'} » → « ${l.nouvelle_valeur || '—'} »`
        );
      }
    }
  } else {
    const withdrawal = checkWithdrawalBeforeSale(animal.id, interventions);
    lines.push(params.arabic ? `الحالة ${uiText(animal.statut)} | الصحة ${uiText(animal.etat_sante || 'sain')}` : `Statut : ${animal.statut} | État santé : ${animal.etat_sante || 'sain'}`);
    lines.push(
      params.arabic ? `فترات الانتظار قبل البيع ${withdrawal.status === 'ok' ? 'لا توجد فترة مانعة معروفة' : withdrawal.alerts.join(' ؛ ')}` : `Délais d'attente avant vente : ${withdrawal.status === 'ok' ? 'Aucun délai bloquant connu' : withdrawal.alerts.join(' ; ')}`
    );
  }

  lines.push(
    params.arabic ? `الحالات الصحية المسجلة ${animalCases.length}` : `Cas sanitaires enregistrés : ${animalCases.length}`,
    params.arabic ? `التدخلات والعلاجات ${animalRecords.length}` : `Interventions / Soins : ${animalRecords.length}`,
    params.arabic ? `الملاحظات الميدانية ${animalObs.length}` : `Observations terrain : ${animalObs.length}`,
    `---`,
    params.arabic ? `ملاحظة المعاينة للمشاركة اليدوية المصرح بها فقط دون إرسال تلقائي.` : `Note : Aperçu préparé pour partage manuel autorisé uniquement (aucun envoi automatique).`
  );
  return lines.join('\n');
};
