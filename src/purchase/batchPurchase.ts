// src/purchase/batchPurchase.ts
import { db, type Animal, type GestationMode } from '../db';
import { getAnimalDisplayTag, normalizeEarTag } from '../utils/earTag';
import {
  computeExpectedLambingDate,
  computeGestationFromEstimate,
  computeGestationFromMating,
  getTodayLocalYmd
} from '../utils/gestation';

export interface BatchEweGestationOverride {
  statut: 'gestante' | 'non_gestante' | 'inconnu';
  mode?: GestationMode;
  dateSaillie?: string;
  dateConstat?: string;
  moisEstimes?: number;
  joursSup?: number;
  observations?: string;
}

export interface BatchPurchaseInput {
  annee: string;
  wilaya: string;
  startChrono: string;
  race: string;
  dateArrivee: string;
  provenance: string;
  dateNaissance?: string;
  nbBrebis: number;
  poidsMoyenBrebis: number;
  brebisGestantes: boolean;
  gestationMode?: GestationMode;
  dateSaillie?: string;
  dateConstatGestation?: string;
  moisGestation?: number;
  joursGestationSup?: number;
  eweGestationOverrides?: Record<number, BatchEweGestationOverride>;
  nbMoutons: number;
  poidsMoyenMoutons: number;
  prixMode: 'total' | 'unitaire';
  prixSaisi: number;
  signes?: string;
}

export interface BatchPurchaseResult {
  count: number;
  nbBrebis: number;
  nbMoutons: number;
  firstTag: string;
  lastTag: string;
  prixUnitaire: number;
  prixTotal: number;
}

export const buildBatchTags = (
  annee: string,
  wilaya: string,
  startChrono: string,
  count: number
): string[] => {
  const cleanAnnee = annee.trim();
  const cleanWilaya = wilaya.trim();
  const cleanStart = startChrono.trim();

  if (!cleanAnnee || !cleanWilaya) {
    throw new Error("Veuillez renseigner l'année et la wilaya du matricule.");
  }
  if (!/^\d+$/.test(cleanStart)) {
    throw new Error('Le premier numéro séquentiel doit contenir uniquement des chiffres.');
  }
  if (count <= 0) return [];

  const startNum = parseInt(cleanStart, 10);
  const padLen = Math.max(5, cleanStart.length);
  const tags: string[] = [];

  for (let i = 0; i < count; i++) {
    const seq = String(startNum + i).padStart(padLen, '0');
    tags.push(normalizeEarTag(`${cleanAnnee}-${cleanWilaya}-${seq}`));
  }
  return tags;
};

export const createBatchPurchaseAtomic = async (
  input: BatchPurchaseInput
): Promise<BatchPurchaseResult> => {
  const nbBrebis = Math.max(0, Math.floor(input.nbBrebis || 0));
  const nbMoutons = Math.max(0, Math.floor(input.nbMoutons || 0));
  const totalCount = nbBrebis + nbMoutons;

  if (totalCount === 0) {
    throw new Error('Veuillez saisir au moins 1 brebis ou 1 mouton.');
  }
  if (totalCount > 500) {
    throw new Error('Maximum 500 animaux par achat groupé.');
  }
  if (nbBrebis > 0 && (!Number.isFinite(input.poidsMoyenBrebis) || input.poidsMoyenBrebis <= 0)) {
    throw new Error('Le poids moyen des brebis doit être strictement supérieur à 0 kg.');
  }
  if (nbMoutons > 0 && (!Number.isFinite(input.poidsMoyenMoutons) || input.poidsMoyenMoutons <= 0)) {
    throw new Error('Le poids moyen des moutons doit être strictement supérieur à 0 kg.');
  }
  if (!Number.isFinite(input.prixSaisi) || input.prixSaisi < 0) {
    throw new Error("Le prix ne peut pas être négatif.");
  }

  let moisGestNum: number | undefined;
  let joursGestSup: number | undefined;
  let dateConstat: string | undefined;
  let dateAgnelagePrevue: string | undefined;
  let commonGestMode: GestationMode | undefined;
  const today = getTodayLocalYmd();

  if (nbBrebis > 0 && input.brebisGestantes) {
    commonGestMode = input.gestationMode || 'duree_estimee';
    dateConstat = input.dateConstatGestation || today;
    if (commonGestMode === 'saillie_connue') {
      if (!input.dateSaillie) {
        throw new Error('Veuillez renseigner la date de saillie pour les brebis gestantes.');
      }
      const calc = computeGestationFromMating(input.dateSaillie, today);
      dateAgnelagePrevue = calc.dateAgnelagePrevue;
    } else if (commonGestMode === 'duree_estimee') {
      const m = input.moisGestation;
      const j = input.joursGestationSup ?? 0;
      if (m === undefined || !Number.isFinite(m) || m < 0 || m > 6) {
        throw new Error('Le nombre de mois de gestation doit être compris entre 0 et 6 mois.');
      }
      moisGestNum = m;
      joursGestSup = j;
      dateAgnelagePrevue = computeExpectedLambingDate(m, dateConstat, j);
    } else {
      // Mode C : durée inconnue — aucune date inventée
      dateAgnelagePrevue = undefined;
    }
  }

  const tags = buildBatchTags(input.annee, input.wilaya, input.startChrono, totalCount);
  const prixUnitaire =
    input.prixMode === 'total'
      ? Math.round((input.prixSaisi / totalCount) * 100) / 100
      : Math.round(input.prixSaisi * 100) / 100;
  const prixTotal =
    input.prixMode === 'total'
      ? Math.round(input.prixSaisi * 100) / 100
      : Math.round(input.prixSaisi * totalCount * 100) / 100;

  const nowIso = new Date().toISOString();

  await db.transaction('rw', db.animals, async () => {
    // Vérifier l'unicité de TOUTES les boucles dans la même transaction (aucune insertion partielle)
    const existingAnimals = await db.animals.toArray();
    const existingNormalized = new Set(
      existingAnimals.map(a => normalizeEarTag(getAnimalDisplayTag(a)))
    );
    const existingIds = new Set(existingAnimals.map(a => normalizeEarTag(a.id)));

    for (const tag of tags) {
      if (existingNormalized.has(tag) || existingIds.has(tag)) {
        throw new Error(
          `Collision détectée : le numéro de boucle « ${tag} » existe déjà dans le troupeau. Changez le 1ᵉʳ numéro séquentiel.`
        );
      }
    }

    const animalsToAdd: Animal[] = [];
    let cursor = 0;

    for (let i = 0; i < nbBrebis; i++) {
      const id = tags[cursor++];
      const override = input.eweGestationOverrides?.[i];
      let eweGestFields: Partial<Animal> = {
        est_gestante: input.brebisGestantes,
        gestation_mode: input.brebisGestantes ? commonGestMode : undefined,
        date_saillie: input.brebisGestantes && commonGestMode === 'saillie_connue' ? input.dateSaillie : undefined,
        mois_gestation: moisGestNum,
        jours_gestation_sup: joursGestSup,
        date_constat_gestation: dateConstat,
        date_agnelage_prevue: dateAgnelagePrevue
      };

      if (override) {
        if (override.statut !== 'gestante') {
          eweGestFields = {
            est_gestante: false,
            gestation_mode: undefined,
            date_saillie: undefined,
            mois_gestation: undefined,
            jours_gestation_sup: undefined,
            date_constat_gestation: undefined,
            date_agnelage_prevue: undefined,
            observations_gestation: override.observations
          };
        } else {
          const ovMode = override.mode || 'duree_estimee';
          const ovConstat = override.dateConstat || today;
          if (ovMode === 'saillie_connue' && override.dateSaillie) {
            const calc = computeGestationFromMating(override.dateSaillie, today);
            eweGestFields = {
              est_gestante: true,
              gestation_mode: 'saillie_connue',
              date_saillie: override.dateSaillie,
              date_constat_gestation: ovConstat,
              date_agnelage_prevue: calc.dateAgnelagePrevue,
              observations_gestation: override.observations
            };
          } else if (ovMode === 'duree_estimee' && override.moisEstimes !== undefined) {
            const calc = computeGestationFromEstimate(ovConstat, override.moisEstimes, override.joursSup || 0, today);
            eweGestFields = {
              est_gestante: true,
              gestation_mode: 'duree_estimee',
              date_constat_gestation: ovConstat,
              mois_gestation: override.moisEstimes,
              jours_gestation_sup: override.joursSup || 0,
              date_agnelage_prevue: calc.dateAgnelagePrevue,
              observations_gestation: override.observations
            };
          } else {
            eweGestFields = {
              est_gestante: true,
              gestation_mode: 'duree_inconnue',
              date_constat_gestation: ovConstat,
              date_agnelage_prevue: undefined,
              observations_gestation: override.observations
            };
          }
        }
      }

      animalsToAdd.push({
        id,
        origine: 'achat',
        sexe: 'femelle',
        race: input.race.trim(),
        poids_initial: input.poidsMoyenBrebis,
        date_arrivee: input.dateArrivee,
        prix_achat: prixUnitaire,
        provenance: input.provenance.trim() || undefined,
        date_naissance: input.dateNaissance || undefined,
        signes: input.signes?.trim() || undefined,
        statut: 'stock',
        etat_sante: 'sain',
        ...eweGestFields,
        date_creation: nowIso
      });
    }

    for (let i = 0; i < nbMoutons; i++) {
      const id = tags[cursor++];
      animalsToAdd.push({
        id,
        origine: 'achat',
        sexe: 'male',
        race: input.race.trim(),
        poids_initial: input.poidsMoyenMoutons,
        date_arrivee: input.dateArrivee,
        prix_achat: prixUnitaire,
        provenance: input.provenance.trim() || undefined,
        date_naissance: input.dateNaissance || undefined,
        signes: input.signes?.trim() || undefined,
        statut: 'stock',
        etat_sante: 'sain',
        est_gestante: false,
        date_creation: nowIso
      });
    }

    await db.animals.bulkAdd(animalsToAdd);
  });

  return {
    count: totalCount,
    nbBrebis,
    nbMoutons,
    firstTag: tags[0],
    lastTag: tags[tags.length - 1],
    prixUnitaire,
    prixTotal
  };
};
