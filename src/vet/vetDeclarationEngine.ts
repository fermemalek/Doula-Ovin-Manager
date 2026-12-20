import { setHealth } from '../quarantine';
// src/vet/vetDeclarationEngine.ts
import {
  db,
  type AnatomicalZone,
  type Animal,
  type CaseEvolutionStatus,
  type DiagnosticStatus,
  type Lot,
  type VetCaseRecord,
  type VetDiseaseRecord
} from '../db';

export interface SymptomExplorationInput {
  presentSymptoms: string[];
  absentSymptoms: string[];
  unknownSymptoms?: string[];
  zones: AnatomicalZone[];
  queryText?: string;
}

export interface DiseaseExplorationMatch {
  disease: VetDiseaseRecord;
  matchingSigns: string[];
  conflictingAbsentSigns: string[];
  matchingZones: AnatomicalZone[];
  missingZones: AnatomicalZone[];
  explanation: string; // Explication factuelle sans diagnostic automatique ni probabilité inventée
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Explore le catalogue par symptômes (présent / absent / inconnu), zones anatomiques ou texte libre.
 * RÈGLE IMPÉRATIVE : aucune probabilité inventée, aucun diagnostic automatique — uniquement
 * l'explication factuelle des correspondances et des différences.
 */
export const exploreDiseasesBySymptomsAndZones = (
  diseases: VetDiseaseRecord[],
  input: SymptomExplorationInput
): DiseaseExplorationMatch[] => {
  const active = diseases.filter(d => !d.archivee);
  const pres = input.presentSymptoms.map(norm).filter(Boolean);
  const abs = input.absentSymptoms.map(norm).filter(Boolean);
  const q = norm(input.queryText || '');

  const results: DiseaseExplorationMatch[] = [];

  for (const d of active) {
    const diseaseSignsNorm = d.signes.map(norm);

    const matchingSigns = d.signes.filter(s =>
      pres.some(p => norm(s).includes(p) || p.includes(norm(s)))
    );
    const conflictingAbsentSigns = d.signes.filter(s =>
      abs.some(a => norm(s).includes(a) || a.includes(norm(s)))
    );
    const matchingZones = d.zones_anatomiques.filter(z => input.zones.includes(z));
    const missingZones = input.zones.filter(z => !d.zones_anatomiques.includes(z));

    const textMatch =
      !q ||
      norm(d.nom_fr).includes(q) ||
      norm(d.nom_ar).includes(q) ||
      d.appellations_dz.some(a => norm(a).includes(q)) ||
      d.synonymes.some(s => norm(s).includes(q)) ||
      diseaseSignsNorm.some(s => s.includes(q));

    const hasAnyFilter = pres.length > 0 || input.zones.length > 0 || q.length > 0;
    if (hasAnyFilter && !textMatch && matchingSigns.length === 0 && matchingZones.length === 0) {
      continue;
    }

    const parts: string[] = [];
    if (matchingSigns.length > 0) {
      parts.push(`Signes concordants : ${matchingSigns.join(', ')}`);
    }
    if (conflictingAbsentSigns.length > 0) {
      parts.push(`Signes habituellement décrits mais notés ABSENTS : ${conflictingAbsentSigns.join(', ')}`);
    }
    if (matchingZones.length > 0) {
      parts.push(`Zone(s) concordante(s) : ${matchingZones.length}`);
    }
    if (parts.length === 0) {
      parts.push('Correspondance par recherche textuelle (aucun diagnostic automatique).');
    }

    results.push({
      disease: d,
      matchingSigns,
      conflictingAbsentSigns,
      matchingZones,
      missingZones,
      explanation: parts.join(' • ')
    });
  }

  // Tri factuel par nombre de correspondances observées (sans jamais afficher de pourcentage inventé)
  results.sort((a, b) => {
    const scoreA = a.matchingSigns.length * 2 + a.matchingZones.length - a.conflictingAbsentSigns.length;
    const scoreB = b.matchingSigns.length * 2 + b.matchingZones.length - b.conflictingAbsentSigns.length;
    return scoreB - scoreA;
  });

  return results;
};

/**
 * Résout, fige et déduplique la liste des animaux vivants concernés par une déclaration
 * (1 animal, sélection libre, 1+ lots ou tout le cheptel), en appliquant les exclusions individuelles.
 */
export const resolveAndDeduplicateTargetAnimals = (params: {
  targetType: 'individuel' | 'selection' | 'lots' | 'cheptel';
  selectedAnimalIds?: string[];
  selectedLotIds?: number[];
  excludedAnimalIds?: string[];
  allAnimals: Animal[];
  allLots: Lot[];
}): Animal[] => {
  const livingById = new Map<string, Animal>();
  for (const a of params.allAnimals) {
    if (a.statut !== 'decede' && a.statut !== 'vendu' && a.statut !== 'restitue' && !a.est_mort_ne) {
      livingById.set(a.id, a);
    }
  }

  const excluded = new Set(params.excludedAnimalIds || []);
  const collectedIds = new Set<string>();

  if (params.targetType === 'cheptel') {
    for (const id of livingById.keys()) collectedIds.add(id);
  } else {
    for (const id of params.selectedAnimalIds || []) {
      if (livingById.has(id)) collectedIds.add(id);
    }
    if (params.selectedLotIds && params.selectedLotIds.length > 0) {
      const lotIdSet = new Set(params.selectedLotIds);
      for (const lot of params.allLots) {
        if (lot.id !== undefined && lotIdSet.has(lot.id)) {
          for (const aid of lot.animal_ids) {
            if (livingById.has(aid)) collectedIds.add(aid);
          }
        }
      }
    }
  }

  const finalAnimals: Animal[] = [];
  for (const id of collectedIds) {
    if (!excluded.has(id)) {
      const a = livingById.get(id);
      if (a) finalAnimals.push(a);
    }
  }
  return finalAnimals;
};

export interface CreateVetCaseInput {
  caseId?: string; // Clé d'idempotence anti double-clic / sync
  titre: string;
  dateDebut: string; // YYYY-MM-DD
  cibleType: 'individuel' | 'selection' | 'lots' | 'cheptel';
  selectedAnimalIds?: string[];
  selectedLotIds?: number[];
  excludedAnimalIds?: string[];
  maladieId?: string; // Optionnel : permet un cas sans diagnostic
  statutDiagnostic?: DiagnosticStatus;
  symptomesPresents?: string[];
  symptomesAbsents?: string[];
  zonesAnatomiques?: AnatomicalZone[];
  temperatureC?: number;
  quarantaine?: boolean;
  coutTotalDzd?: number;
  evolution?: CaseEvolutionStatus;
  observations?: string;
}

/**
 * Enregistre un cas sanitaire individuel ou collectif de manière atomique et idempotente :
 * - Fige et déduplique la liste d'animaux à la date de l'intervention
 * - Relie l'événement collectif aux dossiers individuels
 * - Zéro doublon en cas de double-clic ou de sélections chevauchantes
 */
export const createVetCaseAtomic = async (
  input: CreateVetCaseInput
): Promise<{ vetCase: VetCaseRecord; alreadyExists: boolean }> => {
  if (!input.titre.trim()) {
    throw new Error('Le titre ou motif du cas sanitaire est obligatoire.');
  }
  const caseId =
    input.caseId ||
    `case-${input.dateDebut}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();

  return db.transaction('rw', [db.vet_cases, db.animals, db.lots], async () => {
    const existing = await db.vet_cases.get(caseId);
    if (existing) {
      return { vetCase: existing, alreadyExists: true };
    }

    const [allAnimals, allLots] = await Promise.all([db.animals.toArray(), db.lots.toArray()]);
    const targets = resolveAndDeduplicateTargetAnimals({
      targetType: input.cibleType,
      selectedAnimalIds: input.selectedAnimalIds,
      selectedLotIds: input.selectedLotIds,
      excludedAnimalIds: input.excludedAnimalIds,
      allAnimals,
      allLots
    });

    if (targets.length === 0) {
      throw new Error('Aucun animal vivant sélectionné pour cette déclaration.');
    }

    const statutDiag: DiagnosticStatus =
      input.statutDiagnostic || (input.maladieId ? 'suspicion' : 'sans_diagnostic');

    const vetCase: VetCaseRecord = {
      id: caseId,
      titre: input.titre.trim(),
      date_debut: input.dateDebut,
      cible_type: input.cibleType,
      lot_ids: input.selectedLotIds,
      animal_ids: targets.map(a => a.id),
      animal_ids_exclus: input.excludedAnimalIds,
      maladie_id: input.maladieId || undefined,
      statut_diagnostic: statutDiag,
      historique_statuts: [
        { date: nowIso, statut: statutDiag, note: 'Création du cas sanitaire' }
      ],
      symptomes_presents: input.symptomesPresents || [],
      symptomes_absents: input.symptomesAbsents || [],
      zones_anatomiques: input.zonesAnatomiques || [],
      temperature_c: input.temperatureC,
      quarantaine: Boolean(input.quarantaine),
      cout_total_dzd: input.coutTotalDzd,
      evolution: input.evolution || 'en_cours',
      observations: input.observations?.trim() || undefined,
      date_creation: nowIso
    };

    await db.vet_cases.add(vetCase);

    // Mettre à jour l'état de santé des animaux concernés (quarantaine ou malade)
    const nextHealthStatus = input.quarantaine ? 'quarantaine' : 'malade';
    for (const a of targets) {
      if (a.etat_sante !== 'quarantaine') await setHealth(a.id, nextHealthStatus);
    }

    return { vetCase, alreadyExists: false };
  });
};

export interface VetConfirmationDetails {
  veterinaire: string;
  dateConfirmation: string;
  observations: string;
  preuveRef?: string;
}

export const updateCaseDiagnosticStatusAtomic = async (
  caseId: string,
  newStatus: DiagnosticStatus,
  note?: string,
  newEvolution?: CaseEvolutionStatus,
  vetConfirmation?: VetConfirmationDetails
): Promise<VetCaseRecord> => {
  if (newStatus === 'confirme_vet') {
    if (
      !vetConfirmation ||
      !vetConfirmation.veterinaire.trim() ||
      !vetConfirmation.dateConfirmation.trim() ||
      !vetConfirmation.observations.trim()
    ) {
      throw new Error(
        'Confirmation vétérinaire refusée : renseignez le nom du vétérinaire, la date et les observations avant de confirmer.'
      );
    }
  }

  return db.transaction('rw', db.vet_cases, async () => {
    const current = await db.vet_cases.get(caseId);
    if (!current) throw new Error('Cas sanitaire introuvable.');
    const nowIso = new Date().toISOString();
    const formattedNote =
      newStatus === 'confirme_vet' && vetConfirmation
        ? `Confirmé par ${vetConfirmation.veterinaire.trim()} le ${vetConfirmation.dateConfirmation.trim()} — ${vetConfirmation.observations.trim()}${vetConfirmation.preuveRef ? ` (Preuve : ${vetConfirmation.preuveRef.trim()})` : ''}`
        : note?.trim() || undefined;

    const nextHistory = [
      ...(current.historique_statuts || []),
      { date: nowIso, statut: newStatus, note: formattedNote }
    ];
    const patch: Partial<VetCaseRecord> = {
      statut_diagnostic: newStatus,
      historique_statuts: nextHistory,
      ...(newEvolution ? { evolution: newEvolution } : {}),
      ...(newEvolution === 'gueri' ? { date_cloture: nowIso.slice(0, 10) } : {})
    };
    await db.vet_cases.update(caseId, patch);
    return { ...current, ...patch };
  });
};
