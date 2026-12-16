// src/db.ts
import Dexie, { type Table } from 'dexie';

// Interface pour un Animal (Achat ou Naissance)
export interface Animal {
  id: string; // Identifiant interne immuable (clé primaire)
  numero_boucle?: string; // Numéro de boucle modifiable (si différent de l'id d'origine)
  origine: 'achat' | 'naissance';
  id_mere?: string;
  id_pere?: string;
  race: string;
  sexe: 'male' | 'femelle';
  poids_initial: number; // P0
  date_arrivee: string;
  prix_achat?: number;
  provenance?: string;
  gabarit?: { hauteur: number; longueur: number };
  signes?: string;
  photo?: string;
  brix_mere?: number; // Pour le suivi génétique
  date_naissance?: string;
  statut: 'stock' | 'engraissement' | 'reproduction' | 'revente' | 'selection_race' | 'decede';
  date_deces?: string;
  cause_deces?: string;
  etat_sante?: 'sain' | 'malade' | 'en_traitement' | 'quarantaine';
  notes_sante?: string;
  est_gestante?: boolean;
  mois_gestation?: number;
  date_constat_gestation?: string;
  date_agnelage_prevue?: string;
  date_creation: string;
}

export type HealthStatus = 'sain' | 'malade' | 'en_traitement' | 'quarantaine';
export type HealthActionType = 'vaccin' | 'deparasitage' | 'soin' | 'consultation' | 'autre';

export interface HealthRecord {
  id?: number;
  animal_id: string;
  date_intervention: string;
  type: HealthActionType;
  produit: string;
  dosage?: string;
  symptomes?: string;
  veterinaire?: string;
  cout_dzd?: number;
  date_rappel?: string;
  delai_rappel_jours?: number;
  rappel_clos?: boolean;
  rappel_clos_date?: string;
  notes?: string;
}

// Interface pour les pesées futures (P0, P30, P90)
export interface Pesee {
  id?: number; // Auto-incrémenté par Dexie
  animal_id: string; // Lien vers le matricule de l'animal
  date_pesee: string;
  poids: number;
  type_pesee: 'P0' | 'P30' | 'P90' | 'controle';
}

export interface Lot {
  id?: number; // Auto-incrémenté
  nom: string;
  type: 'engraissement' | 'reproduction';
  poids_moyen_W: number;
  effectif_N: number;
  animal_ids: string[]; // Liste des matricules des moutons dans ce lot
  date_creation: string;
  formula_id?: number; // Formule de concentré attribuée
}

export interface Ingredient {
  id?: number;
  nom: string;
  ufl_kg_ms: number;
  pdi_g_kg_ms: number;
  prix_dzd_kg: number;
  calcium_g_kg_ms: number;
  phosphore_g_kg_ms: number;
  mat_percent: number;
  amidon_percent: number;
}

export interface Formula {
  id?: number;
  nom: string;
  ingredients_list: {
    ingredient_id: number;
    quantite_kg: number;
    nom?: string;
    ufl_kg_ms?: number;
    pdi_g_kg_ms?: number;
    prix_dzd_kg?: number;
    calcium_g_kg_ms?: number;
    phosphore_g_kg_ms?: number;
    mat_percent?: number;
    amidon_percent?: number;
  }[];
  total_poids_kg: number;
  ufl_final: number;
  pdi_final: number;
  calcium_final: number;
  phosphore_final: number;
  mat_final: number;
  amidon_final: number;
  cout_dzd_kg: number;
}

export interface FeedingPlan {
  id?: number;
  lot_id: number;
  lot_nom: string;
  date_creation: string;
  heure_debut: string; // "07:00"
  delai_min: number; // 30
  intervalle_h: number; // 6
  qte_foin_session_kg: number; // Le VRAI chiffre divisé par 2
  qte_concentre_session_g: number; // Les VRAIS grammes divisés par 2
  nom_formule: string;
  nom_fourrage: string;
  effectif_N?: number;
  cout_journalier_lot?: number;
  ordre_aliments?: 'fourrage_puis_concentre' | 'concentre_puis_fourrage';
  dependance_active?: boolean;
  notification_sonore?: boolean;
}

export type TaskCategory =
  | 'alimentation'
  | 'nettoyage'
  | 'eau'
  | 'observation'
  | 'pesee'
  | 'materiel'
  | 'sanitaire'
  | 'autre';

export type RepetitionType =
  | 'unique'
  | 'quotidien'
  | 'hebdomadaire'
  | 'mensuel'
  | 'annuel'
  | 'intervalle_jours'
  | 'intervalle_heures'
  | 'intervalle_mois';

export interface FarmTask {
  id?: number;
  titre: string;
  categorie: TaskCategory;
  prochaine_echeance: string; // ISO string
  jour_ancrage?: number; // Jour du mois d'origine (ex: 31 pour préserver 31/01 -> 28/02 -> 31/03)
  repetition_type: RepetitionType;
  repetition_valeur?: number; // ex: 15 pour tous les 15 jours
  rappel_anticipe_heures?: number; // ex: 24 pour 24h avant
  notification_sonore: boolean;
  responsable?: string;
  notes?: string;
  actif: boolean;
  date_creation: string;
}

export interface TaskLog {
  id?: number;
  task_key: string;
  source: 'feeding' | 'farm_task';
  source_id: number;
  titre: string;
  date_prevue: string;
  date_action: string;
  statut: 'fait' | 'reporte' | 'probleme';
  nouvelle_date?: string;
  note_probleme?: string;
  responsable?: string;
  detail_total_snapshot?: string;
  detail_par_animal_snapshot?: string;
}

export interface VetObservation {
  id?: number;
  animal_id: string;
  date_observation: string;
  remarque: string;
  photo?: string;
  transmis_vet: boolean;
  date_transmission?: string;
}

export interface ReminderOverride {
  id: string; // `${animal_id}-35h` | `${animal_id}-P30` | `${animal_id}-P90`
  animal_id: string;
  custom_due_date?: string;
  deleted?: boolean;
}

export class DoulaDB extends Dexie {
  animals!: Table<Animal>;
  pesees!: Table<Pesee>;
  lots!: Table<Lot>;
  ingredients!: Table<Ingredient>;
  formulas!: Table<Formula>;
  feeding_plans!: Table<FeedingPlan>;
  health_records!: Table<HealthRecord>;
  reminder_overrides!: Table<ReminderOverride>;
  farm_tasks!: Table<FarmTask>;
  task_logs!: Table<TaskLog>;
  vet_observations!: Table<VetObservation>;

  constructor() {
    super('DoulaOvinDB');
    // Définition de la structure de la base de données (version 7)
    this.version(7).stores({
      animals: 'id, origine, statut, id_mere',
      pesees: '++id, animal_id, type_pesee',
      lots: '++id, type',
      ingredients: '++id, nom',
      formulas: '++id, nom',
      feeding_plans: '++id, lot_id'
    });
    // Version 8 : ajout du suivi sanitaire / espace vétérinaire
    this.version(8).stores({
      animals: 'id, origine, statut, id_mere, etat_sante',
      pesees: '++id, animal_id, type_pesee',
      lots: '++id, type',
      ingredients: '++id, nom',
      formulas: '++id, nom',
      feeding_plans: '++id, lot_id',
      health_records: '++id, animal_id, type, date_intervention, date_rappel'
    });
    // Version 9 : persistance des reports et suppressions de rappels
    this.version(9).stores({
      animals: 'id, origine, statut, id_mere, etat_sante',
      pesees: '++id, animal_id, type_pesee',
      lots: '++id, type',
      ingredients: '++id, nom',
      formulas: '++id, nom',
      feeding_plans: '++id, lot_id',
      health_records: '++id, animal_id, type, date_intervention, date_rappel',
      reminder_overrides: 'id, animal_id'
    });
    // Version 10 : gestionnaire unifié des tâches de la ferme et historique
    this.version(10).stores({
      animals: 'id, origine, statut, id_mere, etat_sante',
      pesees: '++id, animal_id, type_pesee',
      lots: '++id, type',
      ingredients: '++id, nom',
      formulas: '++id, nom',
      feeding_plans: '++id, lot_id',
      health_records: '++id, animal_id, type, date_intervention, date_rappel',
      reminder_overrides: 'id, animal_id',
      farm_tasks: '++id, categorie, prochaine_echeance, actif',
      task_logs: '++id, task_key, source, source_id, statut, date_action'
    });
    // Version 11 : remarques et photos d'observation pour le vétérinaire
    this.version(11).stores({
      animals: 'id, origine, statut, id_mere, etat_sante',
      pesees: '++id, animal_id, type_pesee',
      lots: '++id, type',
      ingredients: '++id, nom',
      formulas: '++id, nom',
      feeding_plans: '++id, lot_id',
      health_records: '++id, animal_id, type, date_intervention, date_rappel',
      reminder_overrides: 'id, animal_id',
      farm_tasks: '++id, categorie, prochaine_echeance, actif',
      task_logs: '++id, task_key, source, source_id, statut, date_action',
      vet_observations: '++id, animal_id, date_observation, transmis_vet'
    });
  }
}

export const db = new DoulaDB();
