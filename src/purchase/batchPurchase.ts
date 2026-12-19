// src/purchase/batchPurchase.ts
import { db, type Animal } from '../db';
import { getAnimalDisplayTag, normalizeEarTag } from '../utils/earTag';
import { computeExpectedLambingDate } from '../utils/gestation';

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
  moisGestation?: number;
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
  let dateConstat: string | undefined;
  let dateAgnelagePrevue: string | undefined;

  if (nbBrebis > 0 && input.brebisGestantes) {
    const m = input.moisGestation;
    if (m === undefined || !Number.isFinite(m) || m < 0 || m > 6) {
      throw new Error('Le nombre de mois de gestation doit être compris entre 0 et 6 mois.');
    }
    moisGestNum = m;
    const now = new Date();
    dateConstat = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    dateAgnelagePrevue = computeExpectedLambingDate(m, dateConstat);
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
        est_gestante: input.brebisGestantes,
        mois_gestation: moisGestNum,
        date_constat_gestation: dateConstat,
        date_agnelage_prevue: dateAgnelagePrevue,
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
