// src/db.ts
import Dexie, { type Table } from 'dexie';

// Interface pour un Animal (Achat ou Naissance)
export interface Animal {
  id: string; // Identifiant interne immuable (clé primaire)
  numero_boucle?: string; // Numéro de boucle physique modifiable (si différent de l'id d'origine)
  numero_court?: string; // Numéro individuel court permanent (5 chiffres, ex: "02216")
  matricule_genealogique?: string; // Matricule généalogique AA-MMMMM-PPPPP-NN[S]
  origine: 'achat' | 'naissance';
  origine_entree?: 'naissance_exploitation' | 'recueilli_origine_inconnue' | 'achat';
  id_mere?: string;
  id_pere?: string;
  justification_parents_inconnus?: string;
  race: string;
  sexe: 'male' | 'femelle';
  poids_initial: number; // P0
  poids_naissance_type?: 'mesure_naissance' | 'estime_naissance' | 'mesure_ulterieur' | 'inconnu';
  date_arrivee: string;
  prix_achat?: number;
  provenance?: string;
  gabarit?: { hauteur: number; longueur: number };
  signes?: string;
  photo?: string;
  brix_mere?: number; // Pour le suivi génétique
  date_naissance?: string;
  heure_naissance?: string;
  date_enregistrement?: string;
  mise_bas_id?: string;
  etat_naissance?: 'vivant' | 'mort_ne';
  est_mort_ne?: boolean;
  id_mere_adoptive?: string;
  mode_allaitement?: 'naturel_mere' | 'naturel_adoptive' | 'artificiel' | 'mixte';
  statut: 'stock' | 'engraissement' | 'reproduction' | 'revente' | 'vendu' | 'selection_race' | 'decede';
  date_vente?: string;
  date_deces?: string;
  cause_deces?: string;
  etat_sante?: 'sain' | 'malade' | 'en_traitement' | 'quarantaine';
  notes_sante?: string;
  est_gestante?: boolean;
  gestation_mode?: 'saillie_connue' | 'duree_estimee' | 'duree_inconnue';
  date_saillie?: string;
  id_belier_saillie?: string;
  mois_gestation?: number;
  jours_gestation_sup?: number;
  date_constat_gestation?: string;
  date_agnelage_prevue?: string;
  origine_estimation_gestation?: string;
  observations_gestation?: string;
  gestation_legacy_180j?: boolean;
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
  id: string; // `${animal_id}-35h` | `${animal_id}-P30` | `${animal_id}-P90` | `gestation-...`
  animal_id: string;
  custom_due_date?: string;
  deleted?: boolean;
}

export type GestationMode = 'saillie_connue' | 'duree_estimee' | 'duree_inconnue';
export type GestationStatut =
  | 'en_cours'
  | 'mise_bas'
  | 'avortement'
  | 'perte_embryonnaire'
  | 'mort_ne'
  | 'naissance_mixte'
  | 'diagnostic_errone'
  | 'deces_mere'
  | 'vente_mere'
  | 'issue_inconnue'
  | 'suspicion_perte';

export interface GestationRecord {
  id?: number;
  animal_id: string;
  mode: GestationMode;
  date_saillie?: string;
  id_belier?: string;
  date_constat: string;
  mois_estimes?: number;
  jours_estimes_sup?: number;
  date_agnelage_prevue?: string;
  date_agnelage_debut?: string;
  date_agnelage_fin?: string;
  origine_estimation?: string;
  observations?: string;
  statut: GestationStatut;
  date_cloture?: string;
  legacy_180j?: boolean;
  revision_requise?: boolean;
  date_creation: string;
}

export interface MiseBasRecord {
  id: string; // Identifiant permanent unique de la mise bas
  mere_id: string;
  pere_id?: string;
  gestation_id?: number;
  date_mise_bas: string; // YYYY-MM-DD (date réelle)
  heure_mise_bas?: string; // HH:mm
  date_enregistrement: string; // ISO
  nombre_agneaux: number;
  nombre_vivants: number;
  nombre_mort_nes: number;
  deroulement?: 'normale' | 'assistee' | 'dystocie' | 'cesarienne' | 'autre';
  intervention_vet?: boolean;
  observations?: string;
  brix_mere?: number;
  agneau_ids: string[];
}

export type IssueGestationType =
  | 'mise_bas_normale'
  | 'avortement'
  | 'perte_embryonnaire'
  | 'mort_ne'
  | 'naissance_mixte'
  | 'diagnostic_errone'
  | 'deces_mere'
  | 'vente_mere'
  | 'issue_inconnue'
  | 'suspicion_perte';

export interface IssueGestationRecord {
  id?: number;
  animal_id: string;
  gestation_id?: number;
  pere_id?: string;
  type_issue: IssueGestationType;
  statut_confirmation: 'confirme' | 'suspecte';
  date_debut_gestation?: string;
  date_constat_initial?: string;
  date_evenement: string;
  stade_estime_jours?: number;
  nombre_foetus_perdus?: number;
  symptomes?: string;
  cause_statut?: 'inconnue' | 'suspectee' | 'confirmee';
  cause_detail?: string;
  origine_diagnostic?: string;
  veterinaire?: string;
  analyses_demandees?: string;
  resultats?: string;
  traitements?: string;
  medicaments?: string;
  cout_dzd?: number;
  photos?: string[];
  documents?: string[];
  prochain_controle?: string;
  observations?: string;
  health_record_id?: number;
  historique_modifications?: { date: string; note: string }[];
  date_creation: string;
}

export interface AdoptionRecord {
  id?: number;
  agneau_id: string;
  mere_biologique_id?: string;
  pere_biologique_id?: string;
  mere_adoptive_id?: string;
  mode_allaitement: 'naturel_mere' | 'naturel_adoptive' | 'artificiel' | 'mixte';
  date_adoption: string;
  motif?: string;
  date_fin_adoption?: string;
  observations?: string;
  date_creation: string;
}

export interface IdentificationHistoryRecord {
  id?: number;
  animal_id: string;
  champ: 'numero_boucle' | 'id_pere' | 'id_mere' | 'numero_court' | 'matricule_genealogique';
  ancienne_valeur?: string;
  nouvelle_valeur?: string;
  motif?: string;
  date_modification: string;
}

export interface BirthCounterRecord {
  id: string; // `${mere_id || '__INCONNUE__'}:${annee}`
  mere_id: string;
  annee: string; // "26", "27", ...
  dernier_numero: number;
  updated_at: string;
}

export interface MigrationMetaRecord {
  id: string;
  version: number;
  applied_at: string;
  summary: string;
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
  gestations!: Table<GestationRecord>;
  mises_bas!: Table<MiseBasRecord>;
  issues_gestation!: Table<IssueGestationRecord>;
  adoptions!: Table<AdoptionRecord>;
  historique_identification!: Table<IdentificationHistoryRecord>;
  compteurs_naissances!: Table<BirthCounterRecord>;
  migration_meta!: Table<MigrationMetaRecord>;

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
    // Version 12 : module reproduction, gestation 147j, généalogie, naissances multiples, pertes, adoptions & historique
    this.version(12).stores({
      animals: 'id, numero_boucle, numero_court, matricule_genealogique, origine, statut, id_mere, id_pere, mise_bas_id, etat_sante',
      pesees: '++id, animal_id, type_pesee',
      lots: '++id, type',
      ingredients: '++id, nom',
      formulas: '++id, nom',
      feeding_plans: '++id, lot_id',
      health_records: '++id, animal_id, type, date_intervention, date_rappel',
      reminder_overrides: 'id, animal_id',
      farm_tasks: '++id, categorie, prochaine_echeance, actif',
      task_logs: '++id, task_key, source, source_id, statut, date_action',
      vet_observations: '++id, animal_id, date_observation, transmis_vet',
      gestations: '++id, animal_id, statut, date_constat, date_agnelage_prevue',
      mises_bas: 'id, mere_id, pere_id, date_mise_bas, gestation_id',
      issues_gestation: '++id, animal_id, gestation_id, type_issue, date_evenement, statut_confirmation',
      adoptions: '++id, agneau_id, mere_biologique_id, mere_adoptive_id, date_adoption',
      historique_identification: '++id, animal_id, champ, date_modification',
      compteurs_naissances: 'id, mere_id, annee',
      migration_meta: 'id'
    });
  }
}

export const db = new DoulaDB();
