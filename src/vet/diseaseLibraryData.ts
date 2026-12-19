// src/vet/diseaseLibraryData.ts
import { db, type AnatomicalZone, type DiseaseFamily, type VetDiseaseRecord, type VetProductRecord } from '../db';

export const ALL_DISEASE_FAMILIES: { id: DiseaseFamily; labelFr: string; labelAr: string }[] = [
  { id: 'bacterienne', labelFr: 'Bactérienne', labelAr: 'بكتيرية' },
  { id: 'virale', labelFr: 'Virale', labelAr: 'فيروسية' },
  { id: 'parasitaire_interne', labelFr: 'Parasitaire interne', labelAr: 'طفيليات داخلية' },
  { id: 'parasitaire_externe', labelFr: 'Parasitaire externe', labelAr: 'طفيليات خارجية' },
  { id: 'respiratoire', labelFr: 'Respiratoire', labelAr: 'تنفسية' },
  { id: 'digestive', labelFr: 'Digestive', labelAr: 'هضمية' },
  { id: 'nutritionnelle', labelFr: 'Nutritionnelle', labelAr: 'غذائية' },
  { id: 'metabolique', labelFr: 'Métabolique', labelAr: 'استقلابية' },
  { id: 'reproductive', labelFr: 'Reproductive', labelAr: 'تناسلية' },
  { id: 'mammaire', labelFr: 'Mammaire', labelAr: 'ضرع' },
  { id: 'podale', labelFr: 'Podale', labelAr: 'حوافر وأطراف' },
  { id: 'neonatale', labelFr: 'Néonatale', labelAr: 'حديثي الولادة' },
  { id: 'cutanee', labelFr: 'Cutanée', labelAr: 'جلدية' },
  { id: 'traumatique', labelFr: 'Traumatique', labelAr: 'إصابات وجروح' },
  { id: 'toxique', labelFr: 'Toxique', labelAr: 'تسممات' }
];

export const ALL_ANATOMICAL_ZONES: { id: AnatomicalZone; labelFr: string; labelAr: string }[] = [
  { id: 'tete_yeux_bouche', labelFr: 'Tête, yeux & bouche', labelAr: 'الرأس والعينان والفم' },
  { id: 'respiratoire_thorax', labelFr: 'Respiratoire & thorax', labelAr: 'الجهاز التنفسي والصدر' },
  { id: 'abdomen_digestif', labelFr: 'Abdomen & digestif', labelAr: 'البطن والجهاز الهضمي' },
  { id: 'mamelle_reproduction', labelFr: 'Mamelle & reproduction', labelAr: 'الضرع والتكاثر' },
  { id: 'pieds_membres', labelFr: 'Pieds, onglons & membres', labelAr: 'الأظلاف والأطراف' },
  { id: 'peau_laine', labelFr: 'Peau & laine', labelAr: 'الجلد والصوف' },
  { id: 'general_neonatal', labelFr: 'État général & agneaux', labelAr: 'الحالة العامة والحملان' }
];

const mkDisease = (
  id: string,
  nom_fr: string,
  nom_ar: string,
  appellations_dz: string[],
  famille: DiseaseFamily,
  signes: string[],
  zones_anatomiques: AnatomicalZone[],
  opts: Partial<VetDiseaseRecord> = {}
): VetDiseaseRecord => ({
  id,
  nom_fr,
  nom_ar,
  appellations_dz,
  synonymes: opts.synonymes || [],
  famille,
  signes,
  zones_anatomiques,
  categories_risque: opts.categories_risque || ['Tous ovins'],
  facteurs_favorisants: opts.facteurs_favorisants || ['Stress', 'Changement alimentaire'],
  affections_similaires: opts.affections_similaires || [],
  gravite: opts.gravite || 'moderee',
  contagion: opts.contagion || 'faible',
  risque_humain: opts.risque_humain || 'Aucun risque humain documenté',
  impact_gestation_agneaux: opts.impact_gestation_agneaux || 'À évaluer avec le vétérinaire',
  urgence: opts.urgence || 'rapide',
  examens_confirmation: opts.examens_confirmation || ['Examen clinique vétérinaire'],
  prevention: opts.prevention || ['Hygiène de la bergerie', 'Suivi vétérinaire'],
  suivi_recidives: opts.suivi_recidives || 'Surveiller évolution 7 à 14 jours',
  source: opts.source || 'Catalogue de référence initial Doula Ovin (à valider par le vétérinaire)',
  date_reference: '2026-12-19',
  version: '1.0',
  statut_validation: 'brouillon',
  archivee: false,
  date_modification: '2026-12-19T00:00:00Z'
});

/**
 * Socle initial de 30 fiches couvrant les 15 familles ovines (2 fiches par famille),
 * toutes marquées 'brouillon' tant qu'elles n'ont pas été validées par le vétérinaire.
 * Objectif progressif : 100 à 150 fiches enrichissables hors connexion sans toucher au code.
 */
export const SEED_VET_DISEASES: VetDiseaseRecord[] = [
  // 1. Bactérienne
  mkDisease('DIS-ENTEROTOXEMIE', 'Entérotoxémie', 'التسمم المعوي', ['Boufertitou', 'Mardh el chahm'], 'bacterienne',
    ['Mort subite', 'Diarrhée aiguë', 'Ballonnement', 'Convulsions', 'Abattement sévère'], ['abdomen_digestif', 'general_neonatal'],
    { gravite: 'critique', contagion: 'nulle', urgence: 'immediate', categories_risque: ['Agneaux en croissance', 'Lots engraissement'], facteurs_favorisants: ['Transition alimentaire brutale', 'Excès de concentré'], affections_similaires: ['Acidose ruminale', 'Pasteurellose'], examens_confirmation: ['Autopsie vétérinaire', 'Recherche toxines Clostridium perfringens'], prevention: ['Vaccination clostridienne + rappel', 'Transitions alimentaires progressives'] }),
  mkDisease('DIS-LYMPHADENITE', 'Lymphadénite caséeuse', 'التهاب العقد اللمفاوية التجبني', ['Ghandoura', 'Abcès caséeux'], 'bacterienne',
    ['Abcès sous-cutanés', 'Ganglions enflés', 'Amaigrissement chronique'], ['tete_yeux_bouche', 'peau_laine'],
    { gravite: 'moderee', contagion: 'moderee', urgence: 'normale', risque_humain: 'Précautions hygiène lors de manipulation du pus', prevention: ['Isolement animaux à abcès ouverts', 'Désinfection matériel de tonte'] }),

  // 2. Virale
  mkDisease('DIS-CLAVELEE', 'Clavelée ovine', 'جدري الأغنام', ['Jedri', 'Djedri'], 'virale',
    ['Fièvre élevée', 'Papules et croûtes cutanées', 'Jetage nasal', 'Abattement', 'Anorexie'], ['peau_laine', 'tete_yeux_bouche', 'respiratoire_thorax'],
    { gravite: 'critique', contagion: 'elevee', urgence: 'immediate', impact_gestation_agneaux: 'Avortements et mortalité élevée chez les agneaux', examens_confirmation: ['Déclaration vétérinaire officielle', 'PCR laboratoire'], prevention: ['Vaccination annuelle', 'Quarantaine stricte des achats'] }),
  mkDisease('DIS-ECTHYMA', 'Ecthyma contagieux', 'الإكثيما المعدية', ['Boufoum', 'Gale des lèvres'], 'virale',
    ['Croûtes autour des lèvres', 'Lésions nasales', 'Lésions sur les trayons', 'Difficulté à téter'], ['tete_yeux_bouche', 'mamelle_reproduction', 'peau_laine'],
    { gravite: 'moderee', contagion: 'elevee', urgence: 'rapide', risque_humain: 'Zoonose (Orf) : porter des gants', prevention: ['Isolement des cas', 'Désinfection mangeoires'] }),

  // 3. Parasitaire interne
  mkDisease('DIS-STRONGYLOSE', 'Strongylose gastro-intestinale', 'ديدان المعدة والأمعاء', ['Doud el kerch'], 'parasitaire_interne',
    ['Amaigrissement', 'Diarrhée', 'Muqueuses pâles (anémie)', 'Œdème sous-mandibulaire (bouteille)', 'Laine terne'], ['abdomen_digestif', 'general_neonatal'],
    { gravite: 'elevee', contagion: 'moderee', urgence: 'rapide', examens_confirmation: ['Coproscopie (OPG)'], prevention: ['Rotation des pâturages', 'Déparasitage raisonné sur avis vétérinaire'] }),
  mkDisease('DIS-FASCIOLOSE', 'Fasciolose (Grande douve)', 'الدودة الكبدية', ['Boufara', 'Douve du foie'], 'parasitaire_interne',
    ['Anémie sévère', 'Signe de la bouteille', 'Fatigue', 'Baisse de production'], ['abdomen_digestif', 'general_neonatal'],
    { gravite: 'elevee', contagion: 'faible', urgence: 'rapide', facteurs_favorisants: ['Zones humides', 'Eaux stagnantes'], examens_confirmation: ['Coproscopie spécifique', 'Sérologie'] }),

  // 4. Parasitaire externe
  mkDisease('DIS-GALE', 'Gale psoroptique', 'الجرب', ['Djerab'], 'parasitaire_externe',
    ['Prurit intense (grattage)', 'Chute de laine', 'Croûtes jaunâtres', 'Amaigrissement'], ['peau_laine'],
    { gravite: 'elevee', contagion: 'elevee', urgence: 'rapide', examens_confirmation: ['Raclages cutanés au microscope'], prevention: ['Quarantaine nouveaux arrivants', 'Traitement collectif encadré'] }),
  mkDisease('DIS-OESTROSE', 'Œstrose ovine', 'نغف الأنف', ['Doud er-rass'], 'parasitaire_externe',
    ['Éternuements', 'Jetage nasal mucopurulent', 'Secouement de la tête', 'Gêne respiratoire'], ['tete_yeux_bouche', 'respiratoire_thorax'],
    { gravite: 'moderee', contagion: 'faible', urgence: 'normale' }),

  // 5. Respiratoire
  mkDisease('DIS-PASTEURELLOSE', 'Pasteurellose respiratoire', 'الباستوريلا التنفسية', ['Sakhana', 'Ria'], 'respiratoire',
    ['Fièvre élevée', 'Toux', 'Jetage nasal', 'Essoufflement (dyspnée)', 'Abattement'], ['respiratoire_thorax', 'general_neonatal'],
    { gravite: 'elevee', contagion: 'moderee', urgence: 'immediate', facteurs_favorisants: ['Courants d’air', 'Transport', 'Humidité bergerie'], prevention: ['Ventilation sans courants d’air', 'Vaccination'] }),
  mkDisease('DIS-PNEUMONIE-ATYP', 'Pneumonie chronique / Mycoplasmose', 'الالتهاب الرئوي المزمن', ['Koha'], 'respiratoire',
    ['Toux sèche persistante', 'Retard de croissance', 'Essoufflement à l’effort'], ['respiratoire_thorax'],
    { gravite: 'moderee', contagion: 'moderee', urgence: 'rapide' }),

  // 6. Digestive
  mkDisease('DIS-ACIDOSE', 'Acidose ruminale aiguë', 'حموضة الكرش', ['Takhma'], 'digestive',
    ['Anorexie brutale', 'Diarrhée acide grisâtre', 'Abattement', 'Démarche titubante', 'Rumen pâteux'], ['abdomen_digestif'],
    { gravite: 'critique', contagion: 'nulle', urgence: 'immediate', facteurs_favorisants: ['Excès rapide de céréales / orge / blé', 'Manque de fourrage fibreux'], affections_similaires: ['Entérotoxémie'], prevention: ['Respecter l’ordre fourrage puis concentré', 'Fractionner les repas'] }),
  mkDisease('DIS-METEORISATION', 'Météorisation (Ballonnement)', 'انتفاخ الكرش', ['Nefkh'], 'digestive',
    ['Flanc gauche très gonflé', 'Détresse respiratoire', 'Anxiété', 'Arrêt rumination'], ['abdomen_digestif', 'respiratoire_thorax'],
    { gravite: 'critique', contagion: 'nulle', urgence: 'immediate', facteurs_favorisants: ['Légumineuses fraîches humides', 'Luzerne jeune'] }),

  // 7. Nutritionnelle
  mkDisease('DIS-CARENCE-SELENIUM', 'Myopathie (Carence Sélénium / Vitamine E)', 'مرض العضلات البيضاء', ['Raide', 'Mardh er-rekhwa'], 'nutritionnelle',
    ['Raideur des membres', 'Difficulté à se lever', 'Agneau qui reste couché mais alerte', 'Essoufflement'], ['pieds_membres', 'general_neonatal'],
    { gravite: 'elevee', contagion: 'nulle', urgence: 'rapide', categories_risque: ['Agneaux nouveau-nés et en croissance'], prevention: ['Complémentation minérale des brebis gestantes'] }),
  mkDisease('DIS-CARENCE-CUIVRE', 'Ataxie enzootique (Carence en cuivre)', 'نقص النحاس', ['Rakhwa'], 'nutritionnelle',
    ['Incoordination arrière-train', 'Paralysie progressive des agneaux', 'Laine décolorée'], ['pieds_membres', 'general_neonatal'],
    { gravite: 'elevee', contagion: 'nulle', urgence: 'rapide' }),

  // 8. Métabolique
  mkDisease('DIS-TOXEMIE-GESTATION', 'Toxémie de gestation', 'تسمم الحمل', ['Mardh el hamel'], 'metabolique',
    ['Isolement de la brebis', 'Perte d’appétit en fin de gestation', 'Cécité apparente', 'Grincement de dents', 'Décubitus'], ['general_neonatal', 'mamelle_reproduction'],
    { gravite: 'critique', contagion: 'nulle', urgence: 'immediate', categories_risque: ['Brebis en fin de gestation (portées multiples)'], facteurs_favorisants: ['Déficit énergétique dernier mois', 'Stress'], prevention: ['Adapter la ration énergétique dans les 6 dernières semaines'] }),
  mkDisease('DIS-HYPOCALCEMIE', 'Hypocalcémie (Fièvre de lait)', 'نقص الكالسيوم', ['Chock el halib'], 'metabolique',
    ['Tremblements musculaires', 'Impossibilité de se lever', 'Hypothermie', 'Coma'], ['general_neonatal', 'mamelle_reproduction'],
    { gravite: 'critique', contagion: 'nulle', urgence: 'immediate', categories_risque: ['Brebis autour de l’agnelage'] }),

  // 9. Reproductive
  mkDisease('DIS-BRUCELLOSE', 'Brucellose ovine', 'البروسيلا / الحمى المالطية', ['Malte', 'Tarh'], 'reproductive',
    ['Avortements tardifs en série', 'Rétention placentaire', 'Orchite chez le bélier'], ['mamelle_reproduction'],
    { gravite: 'critique', contagion: 'elevee', urgence: 'immediate', risque_humain: 'ZOONOSE MAJEURE (fièvre de Malte) : ne pas manipuler avortons sans gants, déclarer au vétérinaire', examens_confirmation: ['Sérologie officielle', 'Bactériologie laboratoire'], prevention: ['Dépistage', 'Quarantaine achats', 'Vaccination officielle'] }),
  mkDisease('DIS-CHLAMYDIOSE', 'Avortement enzootique (Chlamydiose)', 'الإجهاض المعدي', ['Tarh el naaj'], 'reproductive',
    ['Avortement dernier mois de gestation', 'Agneaux faibles ou mort-nés', 'Pertes vaginales'], ['mamelle_reproduction'],
    { gravite: 'elevee', contagion: 'elevee', urgence: 'immediate', risque_humain: 'Zoonose (risque femmes enceintes) : gants obligatoires', examens_confirmation: ['PCR sur placenta / écouvillon'] }),

  // 10. Mammaire
  mkDisease('DIS-MAMMITE-AIGUE', 'Mammite aiguë / gangreneuse', 'التهاب الضرع الحاد', ['Mardh el bezoula'], 'mammaire',
    ['Mamelle chaude, dure et douloureuse', 'Lait altéré ou sanguinolent', 'Fièvre', 'Refus de laisser téter', 'Mamelle bleutée (gangrène)'], ['mamelle_reproduction'],
    { gravite: 'critique', contagion: 'moderee', urgence: 'immediate', impact_gestation_agneaux: 'Risque famine agneau : surveiller allaitement / adoption', prevention: ['Litière sèche et propre', 'Hygiène sevrage'] }),
  mkDisease('DIS-AGALACTIE', 'Agalactie contagieuse', 'انقطاع الحليب المعدي', ['Ghayb el halib'], 'mammaire',
    ['Tarissement brutal du lait', 'Boiteries (arthrite)', 'Kératite (œil blanc)'], ['mamelle_reproduction', 'pieds_membres', 'tete_yeux_bouche'],
    { gravite: 'elevee', contagion: 'elevee', urgence: 'rapide' }),

  // 11. Podale
  mkDisease('DIS-PIETIN', 'Piétin ovin', 'تعفن الأظلاف', ['El rejel', 'Boukhanzir'], 'podale',
    ['Boiterie marquée', 'Odeur nauséabonde entre les onglons', 'Décollement de la corne', 'Animal à genoux pour pâturer'], ['pieds_membres'],
    { gravite: 'elevee', contagion: 'elevee', urgence: 'rapide', facteurs_favorisants: ['Litière humide', 'Boue', 'Parage insuffisant'], prevention: ['Parage des onglons', 'Pédiluve', 'Litière sèche'] }),
  mkDisease('DIS-ARTHRITE-AGNEAU', 'Polyarthrite infectieuse', 'التهاب المفاصل', ['Nefkh el mafassel'], 'podale',
    ['Articulations enflées et chaudes', 'Boiterie', 'Fièvre', 'Retard de croissance'], ['pieds_membres', 'general_neonatal'],
    { gravite: 'elevee', contagion: 'faible', urgence: 'rapide', facteurs_favorisants: ['Infection ombilicale à la naissance'] }),

  // 12. Néonatale
  mkDisease('DIS-DIARRHEE-NEONATALE', 'Diarrhée néonatale (Colibacillose / Cryptosporidiose)', 'إسهال الحملان حديثي الولادة', ['El kerch (agneaux)'], 'neonatale',
    ['Diarrhée liquide jaune/blanche', 'Déshydratation rapide', 'Hypothermie', 'Refus de téter'], ['abdomen_digestif', 'general_neonatal'],
    { gravite: 'critique', contagion: 'elevee', urgence: 'immediate', categories_risque: ['Agneaux 0 à 15 jours'], prevention: ['Colostrum rapide de qualité (Brix)', 'Box agnelage propre et sec'] }),
  mkDisease('DIS-OMPHALOPHLEBITE', 'Omphalophlébite (Infection du nombril)', 'التهاب السرة', ['Taafoun es-sorra'], 'neonatale',
    ['Nombril enflé, chaud ou purulent', 'Fièvre', 'Abattement', 'Boiteries secondaires'], ['abdomen_digestif', 'general_neonatal'],
    { gravite: 'elevee', contagion: 'faible', urgence: 'rapide', prevention: ['Désinfection cordon ombilical à l’iode 7 % dès la naissance'] }),

  // 13. Cutanée
  mkDisease('DIS-TEIGNE', 'Teigne (Dermatophytose)', 'القوباء الحلقية', ['Qarâa'], 'cutanee',
    ['Plaques circulaires sans laine', 'Croûtes grisâtres sur la tête et le cou'], ['peau_laine', 'tete_yeux_bouche'],
    { gravite: 'faible', contagion: 'moderee', urgence: 'normale', risque_humain: 'Zoonose cutanée possible : laver les mains / gants' }),
  mkDisease('DIS-DERMATOPHILOSE', 'Dermatophilose (Laine en pinceaux)', 'التهاب الجلد الرطب', ['Souf metlassaq'], 'cutanee',
    ['Croûtes épaisses agglomérant la laine sur le dos', 'Peau suintante'], ['peau_laine'],
    { gravite: 'moderee', contagion: 'moderee', urgence: 'normale', facteurs_favorisants: ['Pluie prolongée', 'Humidité'] }),

  // 14. Traumatique
  mkDisease('DIS-FRACTURE-TRAUMA', 'Traumatisme / Fracture / Plaie', 'كسر أو جرح', ['Kassr', 'Djerh'], 'traumatique',
    ['Boiterie brutale sans appui', 'Gonflement localisé', 'Plaie ouverte / saignement'], ['pieds_membres', 'peau_laine'],
    { gravite: 'elevee', contagion: 'nulle', urgence: 'immediate' }),
  mkDisease('DIS-MYIASE', 'Myiase cutanée (Asticots sur plaie)', 'تدويد الجروح', ['Doud el djerh'], 'traumatique',
    ['Présence de larves dans une plaie ou zone souillée', 'Odeur forte', 'Agitation'], ['peau_laine'],
    { gravite: 'elevee', contagion: 'nulle', urgence: 'immediate' }),

  // 15. Toxique
  mkDisease('DIS-INTOX-CUIVRE', 'Intoxication chronique au cuivre', 'التسمم بالنحاس', ['Tessemoum en-nouhas'], 'toxique',
    ['Ictère (muqueuses jaunes)', 'Urines foncées (couleur café)', 'Anémie brutale', 'Mort rapide'], ['general_neonatal', 'tete_yeux_bouche'],
    { gravite: 'critique', contagion: 'nulle', urgence: 'immediate', facteurs_favorisants: ['Aliments bovins donnés aux ovins', 'Excès minéraux cuivrés'] }),
  mkDisease('DIS-INTOX-PLANTES', 'Intoxication végétale / Urée / Nitrates', 'تسمم نباتي أو كيميائي', ['Tessemoum'], 'toxique',
    ['Salivation excessive', 'Tremblements', 'Détresse respiratoire', 'Ballonnement', 'Chute brutale'], ['abdomen_digestif', 'general_neonatal'],
    { gravite: 'critique', contagion: 'nulle', urgence: 'immediate' })
];

export const SEED_VET_PRODUCTS: VetProductRecord[] = [
  {
    id: 'PROD-COGLAVAX',
    nom_commercial: 'Coglavax (exemple référence)',
    categorie: 'vaccin',
    substance_active: 'Anatoxines clostridiennes polyvalentes',
    indications: ['Prévention des entérotoxémies ovines'],
    maladie_ids: ['DIS-ENTEROTOXEMIE'],
    voie_administration: 'Sous-cutanée',
    prescription_requise: true,
    unite: 'mL',
    conservation: 'Chaîne du froid (+2 °C à +8 °C)',
    delai_viande_jours: 0,
    delai_lait_jours: 0,
    source_delais: 'Notice fabricant (à vérifier sur flacon réel en Algérie)',
    statut_validation: 'brouillon',
    archive: false,
    date_modification: '2026-12-19T00:00:00Z'
  },
  {
    id: 'PROD-IVERMECTINE',
    nom_commercial: 'Ivermectine 1% (exemple référence)',
    categorie: 'antiparasitaire',
    substance_active: 'Ivermectine',
    concentration: '10 mg/mL',
    indications: ['Strongyloses gastro-intestinales', 'Gale psoroptique', 'Œstrose'],
    maladie_ids: ['DIS-STRONGYLOSE', 'DIS-GALE', 'DIS-OESTROSE'],
    voie_administration: 'Sous-cutanée',
    prescription_requise: true,
    unite: 'mL',
    delai_viande_jours: 28,
    delai_lait_jours: undefined, // Volontairement inconnu / non autorisé selon spécialité -> alerte avant vente/lait !
    source_delais: 'À confirmer sur notice algérienne du flacon utilisé',
    statut_validation: 'brouillon',
    archive: false,
    date_modification: '2026-12-19T00:00:00Z'
  }
];

/**
 * Initialise le socle hors connexion de façon strictement idempotente :
 * n'écrase JAMAIS une fiche modifiée ou archivée par l'utilisateur.
 */
export const ensureSeedVetLibrary = async (): Promise<{ diseasesAdded: number; productsAdded: number }> => {
  let diseasesAdded = 0;
  let productsAdded = 0;
  await db.transaction('rw', db.vet_diseases, db.vet_products, async () => {
    const existingDiseaseIds = new Set((await db.vet_diseases.toArray()).map(d => d.id));
    for (const d of SEED_VET_DISEASES) {
      if (!existingDiseaseIds.has(d.id)) {
        await db.vet_diseases.add(d);
        diseasesAdded++;
      }
    }
    const existingProductIds = new Set((await db.vet_products.toArray()).map(p => p.id));
    for (const p of SEED_VET_PRODUCTS) {
      if (!existingProductIds.has(p.id)) {
        await db.vet_products.add(p);
        productsAdded++;
      }
    }
  });
  return { diseasesAdded, productsAdded };
};
