// src/purchase/inraEngine.ts

export interface AnimalNeeds {
  poidsMetabolique: number;
  uflJour: number;
  pdiJour: number;
  calciumJour: number;
  phosphoreJour: number;
  capaciteUEB: number;
  capaciteIngestionKgMS: number;
}

export const calculateAnimalNeeds = (weight: number): AnimalNeeds | null => {
  if (weight <= 0) return null;

  const W = weight;
  const W075 = Math.pow(W, 0.75);
  const coefficientPhase = 0.042; 
  const encombrementFourrage = 1.0; 

  return {
    poidsMetabolique: parseFloat(W075.toFixed(2)),
    uflJour: parseFloat((coefficientPhase * W075).toFixed(2)),
    pdiJour: parseFloat((3.25 * W075).toFixed(2)),
    calciumJour: parseFloat((0.14 * W075).toFixed(2)),
    phosphoreJour: parseFloat((0.10 * W075).toFixed(2)),
    capaciteUEB: parseFloat((0.0644 * W075).toFixed(2)),
    capaciteIngestionKgMS: parseFloat(((0.0644 * W075) / encombrementFourrage).toFixed(2))
  };
};
