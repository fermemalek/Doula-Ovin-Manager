// src/vet/diseaseLibraryEngine.ts
import { db, type DiseaseFamily, type HealthRecord, type VetCaseRecord, type VetDiseaseRecord } from '../db';
import { ALL_DISEASE_FAMILIES } from './diseaseLibraryData';

export interface DiseaseCoverageReport {
  totalActive: number;
  totalArchived: number;
  verifiedCount: number;
  draftCount: number;
  targetMin: number;
  targetMax: number;
  progressPctMin: number;
  byFamily: { family: DiseaseFamily; labelFr: string; total: number; verified: number; draft: number }[];
  lowCoverageFamilies: DiseaseFamily[];
}

export const computeDiseaseLibraryCoverage = (
  diseases: VetDiseaseRecord[]
): DiseaseCoverageReport => {
  const active = diseases.filter(d => !d.archivee);
  const archived = diseases.filter(d => Boolean(d.archivee));
  const verifiedCount = active.filter(d => d.statut_validation === 'verifie').length;
  const draftCount = active.length - verifiedCount;

  const byFamily = ALL_DISEASE_FAMILIES.map(f => {
    const inFam = active.filter(d => d.famille === f.id);
    const v = inFam.filter(d => d.statut_validation === 'verifie').length;
    return {
      family: f.id,
      labelFr: f.labelFr,
      total: inFam.length,
      verified: v,
      draft: inFam.length - v
    };
  });

  const lowCoverageFamilies = byFamily.filter(f => f.total < 5).map(f => f.family);

  return {
    totalActive: active.length,
    totalArchived: archived.length,
    verifiedCount,
    draftCount,
    targetMin: 100,
    targetMax: 150,
    progressPctMin: Math.min(100, Math.round((active.length / 100) * 100)),
    byFamily,
    lowCoverageFamilies
  };
};

export const splitCatalogVsObservedInHerd = (
  diseases: VetDiseaseRecord[],
  cases: VetCaseRecord[],
  healthRecords: HealthRecord[]
): {
  observedInHerd: VetDiseaseRecord[];
  generalCatalog: VetDiseaseRecord[];
} => {
  const observedIds = new Set<string>();
  for (const c of cases) {
    if (c.maladie_id && c.statut_diagnostic !== 'hypothese_ecartee') {
      observedIds.add(c.maladie_id);
    }
  }
  const healthText = healthRecords
    .map(r => `${r.produit} ${r.symptomes || ''} ${r.notes || ''}`.toLowerCase())
    .join(' ');

  const active = diseases.filter(d => !d.archivee);
  const observedInHerd: VetDiseaseRecord[] = [];
  const generalCatalog: VetDiseaseRecord[] = [];

  for (const d of active) {
    const matchedByText =
      d.nom_fr.length >= 5 && healthText.includes(d.nom_fr.toLowerCase());
    if (observedIds.has(d.id) || matchedByText) {
      observedInHerd.push(d);
    } else {
      generalCatalog.push(d);
    }
  }

  return { observedInHerd, generalCatalog };
};

export const saveVetDiseaseAtomic = async (
  disease: Omit<VetDiseaseRecord, 'date_modification'> & { date_modification?: string }
): Promise<VetDiseaseRecord> => {
  if (!disease.id.trim() || !disease.nom_fr.trim()) {
    throw new Error('Identifiant stable et nom français obligatoires.');
  }
  const nowIso = new Date().toISOString();
  const record: VetDiseaseRecord = {
    ...disease,
    id: disease.id.trim().toUpperCase(),
    date_modification: nowIso
  };
  await db.vet_diseases.put(record);
  return record;
};

export const archiveVetDiseaseAtomic = async (
  diseaseId: string,
  archive: boolean
): Promise<void> => {
  const existing = await db.vet_diseases.get(diseaseId);
  if (!existing) throw new Error('Fiche maladie introuvable.');
  await db.vet_diseases.update(diseaseId, {
    archivee: archive,
    date_modification: new Date().toISOString()
  });
};
