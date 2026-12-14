import type { Ingredient, StageConfig } from '../types';

export const STAGES: StageConfig[] = [
  {
    id: 'entretien',
    name: 'Entretien',
    fullName: 'P Revient Formule Entretien',
    ingestionFactor: 2.3,
    addUfl: 0,
    addPdi: 0,
    addCa: 0,
    addP: 0,
    guideline: 'Phase de repos physiologique (brebis vide). Les besoins nutritionnels sont au niveau de base pour maintenir le poids corporel stable.',
    forageName: 'Paille (blé/orge)',
    forageUfl: 0.40,
    foragePdi: 10
  },
  {
    id: 'gestation1',
    name: 'Gestation Simple / Début',
    fullName: 'P Revient Formule Gestation 1',
    ingestionFactor: 2.9, // Gestation fin - 1 agneau
    addUfl: 0,
    addPdi: 0,
    addCa: 0,
    addP: 0,
    guideline: 'Besoins de gestation simple ou en début de gestation. Le développement fœtal commence à solliciter les réserves énergétiques et protéiques.',
    forageName: 'Paille (blé/orge)',
    forageUfl: 0.40,
    foragePdi: 10
  },
  {
    id: 'gestation2',
    name: 'Gestation Double (Jumeaux)',
    fullName: 'P Revient Formule Gestation (2)',
    ingestionFactor: 2.9, // Gestation fin - 2 agneaux
    addUfl: 0,
    addPdi: 0,
    addCa: 0,
    addP: 0,
    guideline: 'Fin de gestation avec jumeaux. Les besoins sont accrus pour soutenir le développement rapide de deux fœtus simultanément. Risque d\'acidose ou toxémie si la ration manque d\'énergie.',
    forageName: 'Paille (blé/orge)',
    forageUfl: 0.40,
    foragePdi: 10
  },
  {
    id: 'lactation1',
    name: 'Lactation Simple (1 Agneau)',
    fullName: 'Lactation avec 1 Agneau',
    ingestionFactor: 4.2,
    addUfl: 1.65,
    addPdi: 145,
    addCa: 5.0,
    addP: 3.3,
    guideline: 'Début de lactation avec un agneau. Forte production laitière nécessitant des apports considérables en énergie et en protéines (PDI).',
    forageName: 'Foin luzerne',
    forageUfl: 0.68,
    foragePdi: 105
  },
  {
    id: 'lactation2',
    name: 'Lactation Double (Jumeaux)',
    fullName: 'Lactation avec 2 Agneau',
    ingestionFactor: 4.9,
    addUfl: 3.30,
    addPdi: 290,
    addCa: 10.0,
    addP: 6.6,
    guideline: 'Début de lactation avec des jumeaux. Production laitière maximale. La capacité d\'ingestion est élevée, mais une supplémentation concentrée de haute qualité est indispensable.',
    forageName: 'Foin luzerne',
    forageUfl: 0.68,
    foragePdi: 105
  }
];

export const DEFAULT_INGREDIENTS: Ingredient[] = [
  { name: 'Orge', category: 'Matière Première', quantity: 43, unitPrice: 50, ufl: 1.12, pdi: 85, ca: 0.6, p: 3.7, mat: 10.5, amidon: 55 },
  { name: 'Son de blé', category: 'Matière Première', quantity: 25, unitPrice: 10, ufl: 0.75, pdi: 110, ca: 1.4, p: 10, mat: 14.5, amidon: 21 },
  { name: 'Maïs', category: 'Matière Première', quantity: 20, unitPrice: 56, ufl: 1.22, pdi: 65, ca: 0.3, p: 3, mat: 8.8, amidon: 74 },
  { name: 'soja', category: 'Matière Première', quantity: 8, unitPrice: 20, ufl: 1.32, pdi: 115, ca: 2.7, p: 5.5, mat: 38, amidon: 5 },
  { name: 'Calcaire', category: 'Minéral / Additif', quantity: 2, unitPrice: 8, ufl: 0, pdi: 0, ca: 380, p: 0, mat: 0, amidon: 0 },
  { name: 'Bicarbonate de sodium', category: 'Minéral / Additif', quantity: 1, unitPrice: 15, ufl: 0, pdi: 0, ca: 0, p: 0, mat: 0, amidon: 0 },
  { name: 'CMV', category: 'Minéral / Additif', quantity: 1, unitPrice: 150, ufl: 0, pdi: 0, ca: 150, p: 55, mat: 0, amidon: 0 },
  { name: 'Sel', category: 'Minéral / Additif', quantity: 0.8, unitPrice: 5, ufl: 0, pdi: 0, ca: 0, p: 0, mat: 0, amidon: 0 },
  { name: 'Levure', category: 'Minéral / Additif', quantity: 0.1, unitPrice: 12, ufl: 0, pdi: 0, ca: 0, p: 0, mat: 0, amidon: 0 },
  { name: 'Capteur de mycotoxines', category: 'Minéral / Additif', quantity: 0.1, unitPrice: 25, ufl: 0, pdi: 0, ca: 0, p: 0, mat: 0, amidon: 0 },
  { name: 'Acide organique', category: 'Minéral / Additif', quantity: 0.1, unitPrice: 30, ufl: 0, pdi: 0, ca: 0, p: 0, mat: 0, amidon: 0 }
];

export const getMetabolicWeight = (w: number): number => {
  return Math.pow(w, 0.75);
};

export interface EweNeeds {
  ufl: number;
  pdi: number;
  ca: number;
  p: number;
  ingestionCapacity: number;
}

export const calculateNeeds = (w: number, stage: StageConfig): EweNeeds => {
  const mw = getMetabolicWeight(w);
  return {
    ufl: 0.042 * mw + stage.addUfl,
    pdi: 3.25 * mw + stage.addPdi,
    ca: 0.14 * mw + stage.addCa,
    p: 0.10 * mw + stage.addP,
    ingestionCapacity: (w * stage.ingestionFactor) / 100
  };
};

export interface ConcentrateProfile {
  totalWeight: number;
  uflPerKg: number;
  pdiPerKg: number;
  caPerKg: number;
  pPerKg: number;
  matPercent: number;
  amidonPercent: number;
  costPerBatch: number;
  costPerKg: number;
}

export const getConcentrateProfile = (ingredients: Ingredient[]): ConcentrateProfile => {
  const totalWeight = ingredients.reduce((sum, item) => sum + item.quantity, 0);
  if (totalWeight <= 0) {
    return {
      totalWeight: 0, uflPerKg: 0, pdiPerKg: 0, caPerKg: 0, pPerKg: 0,
      matPercent: 0, amidonPercent: 0, costPerBatch: 0, costPerKg: 0
    };
  }

  let totalUfl = 0;
  let totalPdi = 0;
  let totalCa = 0;
  let totalP = 0;
  let totalMat = 0;
  let totalAmidon = 0;
  let costPerBatch = 0;

  ingredients.forEach(item => {
    totalUfl += item.quantity * item.ufl;
    totalPdi += item.quantity * item.pdi;
    totalCa += item.quantity * item.ca;
    totalP += item.quantity * item.p;
    totalMat += item.quantity * item.mat;
    totalAmidon += item.quantity * item.amidon;
    costPerBatch += item.quantity * item.unitPrice;
  });

  return {
    totalWeight,
    uflPerKg: totalUfl / totalWeight,
    pdiPerKg: totalPdi / totalWeight,
    caPerKg: totalCa / totalWeight,
    pPerKg: totalP / totalWeight,
    matPercent: totalMat / totalWeight,
    amidonPercent: totalAmidon / totalWeight,
    costPerBatch,
    costPerKg: costPerBatch / totalWeight
  };
};

export interface RationDetails {
  forageIntakeG: number;
  concentrateIntakeG: number;
  
  // Supplied quantities
  suppliedUfl: number;
  suppliedPdi: number;
  suppliedCa: number;
  suppliedP: number;
  
  // Balances (supplied - needs)
  balanceUfl: number;
  balancePdi: number;
  balanceCa: number;
  balanceP: number;

  // Ratios
  caPRatio: number;
  fiberConcentrateRatio: number; // Forage / (Forage + Concentrate) %
  
  // Statuses
  caPStatus: 'good' | 'warning' | 'danger';
  acidosisRisk: 'low' | 'moderate' | 'high';
}

export const solveRation = (
  needs: EweNeeds, 
  profile: ConcentrateProfile,
  forageIntakeG: number, // Interactive Input
  stage: StageConfig
): RationDetails => {
  const forageIntakeKg = forageIntakeG / 1000;

  // Forage parameters from stage settings
  const forageUflPerKg = stage.forageUfl;
  const foragePdiPerKg = stage.foragePdi;
  const forageCaPerKg = 0;
  const foragePPerKg = 0;

  // Concentrate solver formula:
  // Concentrate (g) = SI(((Needs_UFL - ((Forage_g / 1000) * Forage_UFL)) / Concentrate_UFL_kg) * 1000 < 100, 100, ...)
  const concentrateUfl = profile.uflPerKg || 1.01;
  const rawConcentrateG = ((needs.ufl - (forageIntakeKg * forageUflPerKg)) / concentrateUfl) * 1000;
  const concentrateIntakeG = rawConcentrateG < 100 ? 100 : rawConcentrateG;
  const concentrateIntakeKg = concentrateIntakeG / 1000;

  // Calculate Supplied
  const suppliedUfl = (forageIntakeKg * forageUflPerKg) + (concentrateIntakeKg * profile.uflPerKg);
  const suppliedPdi = (forageIntakeKg * foragePdiPerKg) + (concentrateIntakeKg * profile.pdiPerKg);
  const suppliedCa = (forageIntakeKg * forageCaPerKg) + (concentrateIntakeKg * profile.caPerKg);
  const suppliedP = (forageIntakeKg * foragePPerKg) + (concentrateIntakeKg * profile.pPerKg);

  // Balances
  const balanceUfl = suppliedUfl - needs.ufl;
  const balancePdi = suppliedPdi - needs.pdi;
  const balanceCa = suppliedCa - needs.ca;
  const balanceP = suppliedP - needs.p;

  // Ratios
  const caPRatio = suppliedP > 0 ? suppliedCa / suppliedP : 0;
  const totalIntakeG = (forageIntakeG + concentrateIntakeG);
  const fiberConcentrateRatio = totalIntakeG > 0 ? (forageIntakeG / totalIntakeG) * 100 : 0;

  // Ca/P Status
  let caPStatus: 'good' | 'warning' | 'danger' = 'good';
  if (caPRatio < 1.2 || caPRatio > 2.2) {
    caPStatus = 'danger';
  } else if (caPRatio < 1.5 || caPRatio > 2.0) {
    caPStatus = 'warning';
  }

  // Acidosis Risk
  let acidosisRisk: 'low' | 'moderate' | 'high' = 'low';
  if (fiberConcentrateRatio < 40) {
    acidosisRisk = 'high';
  } else if (fiberConcentrateRatio < 55) {
    acidosisRisk = 'moderate';
  }

  return {
    forageIntakeG,
    concentrateIntakeG,
    suppliedUfl,
    suppliedPdi,
    suppliedCa,
    suppliedP,
    balanceUfl,
    balancePdi,
    balanceCa,
    balanceP,
    caPRatio,
    fiberConcentrateRatio,
    caPStatus,
    acidosisRisk
  };
};
