// src/utils/genealogy.ts
import { db, type Animal } from '../db';
import { getAnimalDisplayTag } from './earTag';

export const UNKNOWN_PARENT_CODE = '0';
export const UNKNOWN_MOTHER_COUNTER_KEY = '__INCONNUE__';

/**
 * Retourne le suffixe de naissance multiple selon l'effectif total de la portée (mort-nés inclus).
 * - 1 : "" (simple)
 * - 2 : "J" (jumeaux)
 * - 3 : "T" (triplés)
 * - 4 : "Q" (quadruplés)
 * - 5 : "P" (quintuplés)
 * - >= 6 : "M6", "M7", ... (extension explicite pour portées > 5)
 */
export const getMultipleBirthSuffix = (litterSize: number): string => {
  if (litterSize <= 1) return '';
  if (litterSize === 2) return 'J';
  if (litterSize === 3) return 'T';
  if (litterSize === 4) return 'Q';
  if (litterSize === 5) return 'P';
  return `M${litterSize}`;
};

/**
 * Extrait ou retourne le numéro individuel court (5 chiffres) d'un parent,
 * ou "0" (un seul zéro) si le parent est inconnu.
 */
export const getParentShortCode = (parent?: Animal | null): string => {
  if (!parent) return UNKNOWN_PARENT_CODE;
  if (parent.numero_court && /^\d{5}$/.test(parent.numero_court)) {
    return parent.numero_court;
  }
  const tag = getAnimalDisplayTag(parent);
  const parts = tag.trim().split('-');
  const last = parts[parts.length - 1] || '';
  if (/^\d{5}$/.test(last)) return last;
  const digits = tag.replace(/\D/g, '');
  if (digits.length >= 5) return digits.slice(-5);
  return digits.padStart(5, '0');
};

/**
 * Formate un matricule généalogique selon la règle Ferme Malek :
 * AA-MMMMM-PPPPP-NN[S]
 * Règle impérative : un parent inconnu est représenté par un seul zéro ("0"), jamais "00000".
 */
export const formatGenealogicalMatricule = (params: {
  birthYearTwoDigits: string;
  motherShortCode?: string | null;
  fatherShortCode?: string | null;
  sequenceNumber: number;
  litterSize: number;
}): string => {
  const aa = params.birthYearTwoDigits.trim().slice(-2).padStart(2, '0');
  const mmmmm = params.motherShortCode?.trim() || UNKNOWN_PARENT_CODE;
  const ppppp = params.fatherShortCode?.trim() || UNKNOWN_PARENT_CODE;
  if (params.sequenceNumber < 1 || params.sequenceNumber > 99) {
    throw new Error(
      `Capacité du compteur annuel dépassée (${params.sequenceNumber} > 99) pour l'année ${aa}. Aucun numéro ne sera réutilisé silencieusement.`
    );
  }
  const nn = String(params.sequenceNumber).padStart(2, '0');
  const suffix = getMultipleBirthSuffix(params.litterSize);
  return `${aa}-${mmmmm}-${ppppp}-${nn}${suffix}`;
};

/**
 * Alloue le prochain numéro individuel court unique sur 5 chiffres (ex: "02216"),
 * sans jamais entrer en collision avec un animal existant (acheté ou né sur place).
 */
export const allocateNextShortNumbers = (
  existingAnimals: Animal[],
  count: number
): string[] => {
  const used = new Set<string>();
  let maxNum = 0;

  for (const a of existingAnimals) {
    const code = getParentShortCode(a);
    if (/^\d{5}$/.test(code)) {
      used.add(code);
      const n = parseInt(code, 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
    if (a.numero_court && /^\d{5}$/.test(a.numero_court)) {
      used.add(a.numero_court);
      const n = parseInt(a.numero_court, 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }

  const result: string[] = [];
  let cursor = maxNum + 1;
  for (let i = 0; i < count; i++) {
    while (used.has(String(cursor).padStart(5, '0'))) {
      cursor++;
    }
    const candidate = String(cursor).padStart(5, '0');
    used.add(candidate);
    result.push(candidate);
    cursor++;
  }
  return result;
};

/**
 * Calcule le prochain numéro séquentiel annuel disponible pour une mère donnée
 * (ou pour le compteur dédié des mères inconnues), sans réutiliser les numéros
 * d'agneaux décédés, vendus ou mort-nés.
 */
export const peekNextAnnualSequence = async (
  motherId: string | null | undefined,
  birthYearTwoDigits: string
): Promise<number> => {
  const aa = birthYearTwoDigits.trim().slice(-2).padStart(2, '0');
  const counterMotherKey = motherId && motherId !== 'Inconnue' ? motherId : UNKNOWN_MOTHER_COUNTER_KEY;
  const counterId = `${counterMotherKey}:${aa}`;

  const [counterRec, allAnimals] = await Promise.all([
    db.compteurs_naissances.get(counterId),
    db.animals.toArray()
  ]);

  let highest = counterRec?.dernier_numero ?? 0;

  // Vérifier également les animaux existants pour ne jamais entrer en collision même après import/sync
  const motherAnimal =
    counterMotherKey !== UNKNOWN_MOTHER_COUNTER_KEY
      ? allAnimals.find(a => a.id === counterMotherKey)
      : undefined;
  const motherCode = motherAnimal ? getParentShortCode(motherAnimal) : UNKNOWN_PARENT_CODE;
  const prefix = `${aa}-${motherCode}-`;

  for (const a of allAnimals) {
    const mat = a.matricule_genealogique || a.id;
    if (mat.startsWith(prefix)) {
      const match = mat.match(/-(\d{2})[A-Z0-9]*$/);
      if (match) {
        const seq = parseInt(match[1], 10);
        if (!isNaN(seq) && seq > highest) highest = seq;
      }
    }
  }

  return highest + 1;
};

/**
 * Vérifie l'absence de relation généalogique circulaire, d'auto-parenté et d'incohérence chronologique.
 */
export const validateGenealogyLinks = (params: {
  childId?: string;
  childBirthDate?: string;
  motherId?: string;
  fatherId?: string;
  allAnimals: Animal[];
}): void => {
  const { childId, childBirthDate, motherId, fatherId, allAnimals } = params;
  const byId = new Map(allAnimals.map(a => [a.id, a]));

  if (childId && motherId && childId === motherId) {
    throw new Error('Un animal ne peut pas être sa propre mère.');
  }
  if (childId && fatherId && childId === fatherId) {
    throw new Error('Un animal ne peut pas être son propre père.');
  }
  if (motherId && fatherId && motherId === fatherId && motherId !== 'Inconnue' && motherId !== 'Inconnu') {
    throw new Error('La mère et le père ne peuvent pas être le même animal.');
  }

  const checkAncestorLoop = (startParentId: string | undefined, role: string) => {
    if (!startParentId || startParentId === 'Inconnue' || startParentId === 'Inconnu') return;
    if (!childId) return;
    const visited = new Set<string>();
    const queue = [startParentId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === childId) {
        throw new Error(`Relation généalogique circulaire détectée pour le champ ${role}.`);
      }
      if (visited.has(curr)) continue;
      visited.add(curr);
      const node = byId.get(curr);
      if (node?.id_mere && node.id_mere !== 'Inconnue') queue.push(node.id_mere);
      if (node?.id_pere && node.id_pere !== 'Inconnu') queue.push(node.id_pere);
    }
  };

  checkAncestorLoop(motherId, 'Mère');
  checkAncestorLoop(fatherId, 'Père');

  // Cohérence chronologique (si la date de naissance du parent est connue)
  if (childBirthDate && /^\d{4}-\d{2}-\d{2}/.test(childBirthDate)) {
    const childYmd = childBirthDate.slice(0, 10);
    for (const [pid, label] of [
      [motherId, 'la mère'],
      [fatherId, 'le père']
    ] as const) {
      if (!pid || pid === 'Inconnue' || pid === 'Inconnu') continue;
      const p = byId.get(pid);
      if (p?.date_naissance && /^\d{4}-\d{2}-\d{2}/.test(p.date_naissance)) {
        const parentYmd = p.date_naissance.slice(0, 10);
        if (parentYmd >= childYmd) {
          throw new Error(
            `Incohérence chronologique : ${label} (${getAnimalDisplayTag(p)}) est né(e) le ${parentYmd}, ce qui ne peut pas être postérieur ou égal à la naissance de l'agneau (${childYmd}).`
          );
        }
      }
    }
  }
};

/**
 * Permet de renseigner ou corriger ultérieurement le père d'un animal avec contrôle de filiation
 * et traçabilité dans `historique_identification` (sans jamais modifier `animals.id` ni réécrire les anciens matricules).
 */
export const updatePaternityWithTraceabilityAtomic = async (
  animalId: string,
  newFatherId: string | undefined,
  motif?: string
): Promise<Animal> => {
  return db.transaction('rw', db.animals, db.historique_identification, async () => {
    const allAnimals = await db.animals.toArray();
    const current = allAnimals.find(a => a.id === animalId);
    if (!current) throw new Error('Animal introuvable.');

    validateGenealogyLinks({
      childId: animalId,
      childBirthDate: current.date_naissance,
      motherId: current.id_mere,
      fatherId: newFatherId,
      allAnimals
    });

    const prevFather = current.id_pere || 'Inconnu';
    const nextFather = newFatherId?.trim() || undefined;
    await db.animals.update(animalId, { id_pere: nextFather });

    await db.historique_identification.add({
      animal_id: animalId,
      champ: 'id_pere',
      ancienne_valeur: prevFather,
      nouvelle_valeur: nextFather || 'Inconnu',
      motif: motif?.trim() || 'Correction de paternité',
      date_modification: new Date().toISOString()
    });

    return { ...current, id_pere: nextFather };
  });
};
