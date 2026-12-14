export interface Ingredient {
  name: string;
  category: 'Matière Première' | 'Minéral / Additif';
  quantity: number; // kg in 101.1kg batch
  unitPrice: number; // DZD/kg
  ufl: number; // UFL/kg MS
  pdi: number; // g PDI/kg MS
  ca: number; // g Ca/kg MS
  p: number; // g P/kg MS
  mat: number; // %
  amidon: number; // %
}

export type StageId = 'entretien' | 'gestation1' | 'gestation2' | 'lactation1' | 'lactation2';

export interface StageConfig {
  id: StageId;
  name: string;
  fullName: string;
  ingestionFactor: number; // e.g. 2.3 for entretien, 2.9 for gestation2, etc.
  addUfl: number; // Extra UFL for milk (e.g. 1.65 for lactation1, 3.3 for lactation2)
  addPdi: number; // Extra PDI (145 or 290)
  addCa: number; // Extra Ca (5 or 10)
  addP: number; // Extra P (3.3 or 6.6)
  guideline: string; // INRA guidance description
  forageName: string;
  forageUfl: number;
  foragePdi: number;
}

export type TabId = 'accueil' | 'moutons' | 'rations' | 'sante' | 'parametres';

export interface TreatmentRecord {
  date_intervention: string;
  type_action: 'Vaccin' | 'Déparasitage' | 'Soin individuel' | 'Autre';
  produit_utilise: string;
  date_rappel_prevue?: string;
}

export interface Animal {
  id_unique: string; // Boucle ID
  categorie_orientation: 'Reproduction' | 'Engraissement' | 'Sélection de Race';
  id_mere?: string;
  id_pere?: string;
  race: string;
  poids_initial: number;
  gabarit: {
    hauteur_tour_de_poitrine?: number;
    longueur_corps?: number;
  };
  signes_distinctifs: string;
  photo_principale?: string; // base64 or URL
  date_arrivee: string;
  prix_achat: number;
  provenance: string;
  etat_sante_actuel: 'Sain' | 'Malade' | 'En traitement';
  historique_traitements: TreatmentRecord[];
  historique_pesees: {
    date_pesee: string;
    poids_kg: number;
  }[];
  historique_nec: {
    date_note: string;
    valeur_nec: number;
  }[];
  champs_personnalises: Record<string, string>;
  galerie_fichiers: {
    date: string;
    content: string;
  }[];
  
  // Born details
  birthDate?: string;
  colostrumBrix?: number;
  colostrumReceivedMl?: number;
  checklistCompleted?: string[];
  status35hChecked?: boolean;
  status35hWeight?: number;
  status35hVigor?: 'excellent' | 'moyen' | 'faible';
  status35hTransferred?: boolean;
}

export interface Lot {
  id: string;
  name: string;
  type: 'Engraissement' | 'Naissances' | 'Reproduction';
  averageWeight: number;
  averageAgeMonths: number;
  headcount: number;
  currentPhase: string;
}

