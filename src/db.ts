import {bootProfileName} from './utils/ov-profile-registry.mjs';
// src/db.ts
import Dexie, { type Table } from 'dexie';
import {Capacitor} from '@capacitor/core';
import {qualifiedNativeProfile} from './utils/ov-profile-native';
import {installTestJsonWrites} from './utils/ov-json-writes.mjs';

// Interface pour un Animal (Achat ou Naissance)
export interface Animal {
  id: string; // Identifiant interne immuable (clé primaire)
  numero_boucle?: string; // Numéro de boucle physique modifiable (si différent de l'id d'origine)
  numero_court?: string; // Numéro individuel court permanent (5 chiffres, ex: "02216")
  matricule_genealogique?: string; // Matricule généalogique AA-MMMMM-PPPPP-NN[S]
  origine: 'achat' | 'naissance' | 'pension' | 'pret';
  origine_entree?: 'naissance_exploitation' | 'recueilli_origine_inconnue' | 'achat' | 'pension' | 'pret_reproduction';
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
  date_sevrage?: string; // Sevrage explicitement enregistré (obligatoire pour compter un agneau sevré)
  heure_naissance?: string;
  date_enregistrement?: string;
  mise_bas_id?: string;
  etat_naissance?: 'vivant' | 'mort_ne';
  est_mort_ne?: boolean;
  id_mere_adoptive?: string;
  mode_allaitement?: 'naturel_mere' | 'naturel_adoptive' | 'artificiel' | 'mixte';
  statut: 'stock' | 'engraissement' | 'reproduction' | 'revente' | 'vendu' | 'selection_race' | 'decede' | 'restitue';
  date_vente?: string;
  date_deces?: string;
  cause_deces?: string;
  historique_quarantaine?: {date:string; action:'entree'|'levee'; etat:string}[];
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
  prix_inconnu?: boolean;
  tarifs?: {date:string; prix:number|null}[];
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
  statut_formule?: 'draft'|'test'|'validated'|'archived';
  prix_incomplet?: boolean;
  id?: number;
  nom: string;
  ingredients_list: {
    ingredient_id: number;
    quantite_kg: number;
    nom?: string;
    ufl_kg_ms?: number;
    pdi_g_kg_ms?: number;
    prix_dzd_kg?: number;
    prix_inconnu?: boolean;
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
  animal_ids_snapshot?: string[];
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

export type DiseaseFamily =
  | 'bacterienne'
  | 'virale'
  | 'parasitaire_interne'
  | 'parasitaire_externe'
  | 'respiratoire'
  | 'digestive'
  | 'nutritionnelle'
  | 'metabolique'
  | 'reproductive'
  | 'mammaire'
  | 'podale'
  | 'neonatale'
  | 'cutanee'
  | 'traumatique'
  | 'toxique';

export type AnatomicalZone =
  | 'tete_yeux_bouche'
  | 'respiratoire_thorax'
  | 'abdomen_digestif'
  | 'mamelle_reproduction'
  | 'pieds_membres'
  | 'peau_laine'
  | 'general_neonatal';

export interface FieldPhoto {
  image: string; source: string; fr: string; ar: string; zone: string; stage: string; date: string;
}
export interface VetDiseaseRecord {
  atlas?: FieldPhoto[];
  seuil_animaux?: number;
  id: string; // Identifiant stable (ex: "DIS-ENTEROTOXEMIE")
  nom_fr: string;
  nom_ar: string;
  appellations_dz: string[]; // Appellations algériennes courantes
  synonymes: string[];
  famille: DiseaseFamily;
  signes: string[];
  zones_anatomiques: AnatomicalZone[];
  photos_autorisees?: string[];
  categories_risque: string[];
  facteurs_favorisants: string[];
  affections_similaires: string[];
  gravite: 'faible' | 'moderee' | 'elevee' | 'critique';
  contagion: 'nulle' | 'faible' | 'moderee' | 'elevee';
  risque_humain?: string; // Zoonose éventuelle
  impact_gestation_agneaux?: string;
  urgence: 'normale' | 'rapide' | 'immediate';
  examens_confirmation: string[];
  prevention: string[];
  suivi_recidives?: string;
  source: string;
  date_reference: string;
  version: string;
  statut_validation: 'brouillon' | 'verifie';
  valide_par?: string;
  archivee?: boolean;
  date_modification: string;
}

export interface VetProductRecord {
  notices?: FieldPhoto[];
  lots_pharmacie?: {numero:string; peremption:string}[];
  id: string; // Identifiant stable (ex: "PROD-COGLAVAX")
  nom_commercial: string;
  categorie: 'vaccin' | 'antibiotique' | 'antiparasitaire' | 'anti_inflammatoire' | 'vitamine_mineral' | 'antiseptique' | 'autre';
  substance_active: string;
  concentration?: string;
  fabricant?: string;
  photo?: string;
  notice_algerie?: string;
  indications: string[];
  maladie_ids: string[]; // Liaison N-N avec vet_diseases
  precautions?: string;
  contre_indications?: string;
  gestation_securite?: string;
  allaitement_securite?: string;
  voie_administration?: string;
  prescription_requise: boolean;
  unite?: string;
  numero_lot?: string;
  date_peremption?: string;
  stock_quantite?: number;
  prix_dzd?: number;
  conservation?: string;
  delai_viande_jours?: number; // undefined = inconnu (jamais inventé)
  delai_lait_jours?: number; // undefined = inconnu (jamais inventé)
  source_delais?: string;
  statut_validation: 'brouillon' | 'verifie';
  archive?: boolean;
  date_modification: string;
}

export type DiagnosticStatus =
  | 'sans_diagnostic'
  | 'suspicion'
  | 'examen_en_cours'
  | 'confirme_vet'
  | 'hypothese_ecartee';

export type CaseEvolutionStatus = 'en_cours' | 'gueri' | 'echec' | 'rechute';

export interface VetCaseRecord {
  id: string; // Identifiant unique stable (idempotent anti-doublon)
  titre: string;
  date_debut: string; // YYYY-MM-DD
  date_cloture?: string;
  cible_type: 'individuel' | 'selection' | 'lots' | 'cheptel';
  lot_ids?: number[];
  animal_ids: string[]; // Liste figée et dédupliquée à la date de l'intervention
  animal_ids_exclus?: string[];
  maladie_id?: string; // Optionnel : permet un cas sans diagnostic !
  statut_diagnostic: DiagnosticStatus;
  historique_statuts: { date: string; statut: DiagnosticStatus; note?: string }[];
  symptomes_presents: string[];
  symptomes_absents?: string[];
  zones_anatomiques: AnatomicalZone[];
  temperature_c?: number;
  photos_avant?: string[];
  photos_apres?: string[];
  videos_refs?: string[];
  ordonnances_refs?: string[];
  quarantaine?: boolean;
  cout_total_dzd?: number;
  evolution: CaseEvolutionStatus;
  effets_croissance_repro?: string;
  observations?: string;
  date_creation: string;
}

export type WithdrawalStatusFlag = 'documente' | 'inconnu' | 'non_applicable';

export interface VetInterventionRecord {
  id: string; // Identifiant stable (idempotent anti-doublon sync/double-clic)
  cas_id?: string;
  animal_ids: string[]; // Liste figée et dédupliquée
  statut_acte: 'prevu' | 'realise' | 'annule';
  type_acte: 'vaccin' | 'traitement' | 'deparasitage' | 'consultation' | 'examen' | 'autre';
  produit_id?: string;
  produit_nom: string;
  dose_administree?: string;
  prescripteur?: string;
  date_prevue?: string; // Optionnel : si inconnue, aucun rappel arbitraire !
  date_reelle?: string; // Date réelle de réalisation
  date_rappel?: string; // Optionnel : jamais inventée
  delai_viande_jours?: number;
  delai_viande_statut?: WithdrawalStatusFlag;
  delai_lait_jours?: number;
  delai_lait_statut?: WithdrawalStatusFlag;
  fin_delai_viande?: string; // YYYY-MM-DD calculé uniquement si date_reelle et delai connus
  fin_delai_lait?: string;
  source_delais?: string;
  programme_nom?: string; // ex: "MOUAFKI"
  programme_date_documentaire?: string; // ex: "2026-08-06" (strictement séparée des dates réelles de visite)
  cout_dzd?: number;
  notes?: string;
  date_creation: string;
}

export type DeathCauseStatus = 'inconnue' | 'hypothese' | 'confirmee';

export interface DeathRecord {
  animal_id: string; // Clé primaire unique : garantit un seul décès par animal
  cause_originale_brute?: string; // Texte brut d'origine conservé tel quel (jamais écrasé)
  date_deces: string; // YYYY-MM-DD (modifiable, >= naissance, <= aujourd'hui)
  heure_deces?: string; // HH:mm facultatif
  symptomes_observations?: string; // Séparé de la cause (ex: fièvre répétée si confirmé par le propriétaire)
  statut_cause: DeathCauseStatus;
  cause_detail?: string;
  justificatif_cause?: string;
  temperature_c?: number;
  tetee_observee?: string;
  soins_recus?: string;
  veterinaire?: string;
  pieces_jointes?: string[];
  autopsie?: string;
  suivi_mere_fratrie?: string;
  cout_dzd?: number;
  version: number; // Contrôle de conflit hors connexion
  date_creation: string;
  date_modification: string;
}

export interface DeathRectificationLog {
  id?: number;
  animal_id: string;
  auteur: string;
  date_rectification: string;
  motif: string;
  champ: string;
  ancienne_valeur?: string;
  nouvelle_valeur?: string;
}

export type FeedProductCategory =
  | 'fourrage'
  | 'paille'
  | 'foin'
  | 'luzerne_seche'
  | 'concentre'
  | 'melange_pret'
  | 'autre';

export type FeedUnit = 'kg' | 'botte' | 'quintal';

export interface FeedProductRecord {
  id: string; // Identifiant stable (séparé de `formulas`!)
  nom: string;
  nom_ar?: string;
  categorie: FeedProductCategory;
  unite_base: FeedUnit;
  composition_connue: 'complete' | 'partielle' | 'inconnue';
  composition_notes?: string; // Jamais de composition inventée (ex: tchicha)
  prix_remplacement_actuel_dzd?: number; // Par kg ou par botte (undefined = à renseigner)
  conso_reference_manuelle_kg_jour?: number; // Fallback manuel pour autonomie si aucun historique
  seuil_alerte_jours?: number; // Défaut 7 jours
  archive?: boolean;
  date_creation: string;
  date_modification: string;
}

export interface FeedStockBatchRecord {
  id: string;
  product_id: string;
  type_entree: 'achat' | 'emprunt' | 'inventaire_initial' | 'correction';
  date_entree: string; // YYYY-MM-DD
  fournisseur?: string; // Fournisseur ou voisin prêteur (si emprunt)
  quantite_initiale: number; // En unité du produit (fractions de botte acceptées)
  quantite_restante: number;
  unite: FeedUnit;
  poids_par_botte_kg?: number; // Propre à chaque achat
  poids_botte_estime?: boolean; // Mention « estimé » si nécessaire
  prix_unitaire_dzd?: number; // Prix payé par kg ou botte (undefined = à renseigner)
  prix_total_dzd?: number;
  justificatif?: string;
  inclus_dans_inventaire_id?: string; // Évite de cumuler un solde physique et des achats déjà inclus
  motif_correction?: string;
  emprunt_rendu?: boolean; // Suivi des emprunts chez un voisin (à rendre vs rendu)
  date_remboursement_emprunt?: string; // YYYY-MM-DD
  statut: 'actif' | 'epuise' | 'inclus_inventaire';
  date_creation: string;
}

export interface FeedBatchConsumptionSlice {
  batch_id: string;
  quantite: number;
  prix_unitaire_dzd?: number;
  cout_dzd?: number;
}

export interface FeedStockMovementRecord {
  id: string; // Clé d'idempotence anti double-clic / hors ligne
  product_id: string;
  type_mouvement: 'entree' | 'inventaire' | 'sortie' | 'correction' | 'annulation';
  date_mouvement: string; // YYYY-MM-DD
  quantite: number; // Positif pour entrée/annulation, positif en valeur absolue pour sortie
  quantite_kg_equiv?: number;
  unite: FeedUnit;
  groupe_label?: string;
  lot_id?: number;
  beneficiaire_animal_ids?: string[];
  batch_slices?: FeedBatchConsumptionSlice[];
  cout_total_dzd?: number;
  cout_inconnu?: boolean;
  annule_mouvement_id?: string; // Pour mouvement inverse traçable
  est_annule?: boolean;
  auteur?: string;
  motif?: string;
  date_creation: string;
}

export type OwnershipType = 'ferme' | 'heberge_pension' | 'pret_reproduction';
export type BillingAgreement = 'non_facturable_ferme' | 'facturable_pension' | 'gratuit_pret';

export interface AnimalStayRecord {
  id: string;
  animal_id: string;
  proprietaire_nom: string;
  type_propriete: OwnershipType;
  motif_sejour: 'propriete_ferme' | 'pension' | 'pret_saillie' | 'autre';
  accord_facturation: BillingAgreement;
  tarif_forfait_jour_dzd?: number;
  statut_sejour: 'present' | 'restitue';
  date_entree: string; // YYYY-MM-DD
  date_restitution?: string; // YYYY-MM-DD
  historique_lots?: { date: string; lot_nom: string }[];
  notes?: string;
  date_creation: string;
  date_modification: string;
}

export interface BoardingAllocationRecord {
  id: string;
  movement_id: string;
  product_id: string;
  product_nom: string;
  date_imputation: string; // YYYY-MM-DD
  proprietaire_nom: string;
  animal_id: string;
  quantite: number;
  unite: FeedUnit;
  quantite_kg_equiv?: number;
  mode_mesure: 'mesuree' | 'estimee';
  prix_unitaire_fige_dzd?: number;
  cout_fige_dzd?: number;
  est_annulee?: boolean;
  date_creation: string;
}

export interface OwnerSettlementRecord {
  id: string;
  proprietaire_nom: string;
  date_reglement: string; // YYYY-MM-DD
  type_operation: 'frais_convenus' | 'reglement_argent' | 'reglement_nature';
  montant_dzd: number;
  description: string;
  date_creation: string;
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
  vet_diseases!: Table<VetDiseaseRecord>;
  vet_products!: Table<VetProductRecord>;
  vet_cases!: Table<VetCaseRecord>;
  vet_interventions!: Table<VetInterventionRecord>;
  death_records!: Table<DeathRecord>;
  death_rectification_logs!: Table<DeathRectificationLog>;
  feed_products!: Table<FeedProductRecord>;
  feed_stock_batches!: Table<FeedStockBatchRecord>;
  feed_stock_movements!: Table<FeedStockMovementRecord>;
  animal_stays!: Table<AnimalStayRecord>;
  boarding_allocations!: Table<BoardingAllocationRecord>;
  owner_settlements!: Table<OwnerSettlementRecord>;

  constructor(name:string=bootProfileName()) {
    super(name);
    installTestJsonWrites(this, import.meta.env.VITE_FM_OV_STRICT_WRITES_TEST==='1' && (Capacitor.isNativePlatform()?qualifiedNativeProfile():['localhost','127.0.0.1'].includes(location.hostname)));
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
    // Version 13 : OV-ORDRE-005 — Bibliothèques maladies/produits, cas collectifs/individuels & mémoire sanitaire
    this.version(13).stores({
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
      migration_meta: 'id',
      vet_diseases: 'id, famille, statut_validation, archivee',
      vet_products: 'id, nom_commercial, categorie, statut_validation, archive',
      vet_cases: 'id, statut_diagnostic, maladie_id, date_debut, evolution',
      vet_interventions: 'id, cas_id, statut_acte, type_acte, produit_id, date_prevue, date_reelle, programme_nom'
    });
    // Version 14 : OV-ORDRE-006 — Fiche de mortalité unique & journal de rectification des décès
    this.version(14).stores({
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
      migration_meta: 'id',
      vet_diseases: 'id, famille, statut_validation, archivee',
      vet_products: 'id, nom_commercial, categorie, statut_validation, archive',
      vet_cases: 'id, statut_diagnostic, maladie_id, date_debut, evolution',
      vet_interventions: 'id, cas_id, statut_acte, type_acte, produit_id, date_prevue, date_reelle, programme_nom',
      death_records: 'animal_id, date_deces, statut_cause, date_modification',
      death_rectification_logs: '++id, animal_id, date_rectification, auteur'
    });
    // Version 15 : OV-ORDRE-007 — Stocks réels d'aliments, sorties manuelles, autonomie, pensions & comptes propriétaires
    this.version(15).stores({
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
      migration_meta: 'id',
      vet_diseases: 'id, famille, statut_validation, archivee',
      vet_products: 'id, nom_commercial, categorie, statut_validation, archive',
      vet_cases: 'id, statut_diagnostic, maladie_id, date_debut, evolution',
      vet_interventions: 'id, cas_id, statut_acte, type_acte, produit_id, date_prevue, date_reelle, programme_nom',
      death_records: 'animal_id, date_deces, statut_cause, date_modification',
      death_rectification_logs: '++id, animal_id, date_rectification, auteur',
      feed_products: 'id, categorie, archive',
      feed_stock_batches: 'id, product_id, type_entree, date_entree, statut',
      feed_stock_movements: 'id, product_id, type_mouvement, date_mouvement, annule_mouvement_id',
      animal_stays: 'id, animal_id, proprietaire_nom, type_propriete, statut_sejour, date_entree',
      boarding_allocations: 'id, movement_id, proprietaire_nom, animal_id, date_imputation',
      owner_settlements: 'id, proprietaire_nom, date_reglement, type_operation'
    });
  }
}

export const db = new DoulaDB();
