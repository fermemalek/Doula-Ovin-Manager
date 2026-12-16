// src/utils/earTag.ts
import { db, type Animal } from '../db';

/**
 * Normalise un numéro de boucle pour la comparaison d'unicité :
 * - Supprime les espaces en début/fin
 * - Supprime les espaces autour des tirets et réduit les espaces multiples
 * - Passe en majuscules
 * - NE supprime JAMAIS les zéros initiaux (ex: "00012" reste "00012", "26-00-00001" reste "26-00-00001")
 */
export const normalizeEarTag = (raw: string): string => {
  return raw
    .trim()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .toUpperCase();
};

/**
 * Retourne le numéro de boucle visible d'un animal.
 * Pour les anciennes fiches sans champ `numero_boucle`, conserve `animal.id`.
 */
export const getAnimalDisplayTag = (
  animal: Pick<Animal, 'id' | 'numero_boucle'>
): string => {
  const tag = animal.numero_boucle?.trim();
  return tag && tag.length > 0 ? tag : animal.id;
};

/**
 * Vérifie si un numéro de boucle normalisé est déjà utilisé par un animal du troupeau
 * (en excluant optionnellement `excludeAnimalId`).
 */
export const findAnimalByEarTag = async (
  rawTag: string,
  excludeAnimalId?: string
): Promise<Animal | undefined> => {
  const norm = normalizeEarTag(rawTag);
  if (!norm) return undefined;
  const all = await db.animals.toArray();
  return all.find(a => {
    if (excludeAnimalId && a.id === excludeAnimalId) return false;
    return normalizeEarTag(getAnimalDisplayTag(a)) === norm;
  });
};

/**
 * Met à jour une fiche animal (y compris son numéro de boucle) dans une seule transaction locale,
 * SANS JAMAIS supprimer ni recréer l'enregistrement (`animals.id` reste strictement immuable).
 */
export const updateAnimalWithEarTagAtomic = async (
  animalId: string,
  newEarTagRaw: string,
  otherUpdates: Omit<Partial<Animal>, 'id' | 'numero_boucle'>
): Promise<Animal> => {
  const normalizedTag = normalizeEarTag(newEarTagRaw);
  if (!normalizedTag) {
    throw new Error('Le numéro de boucle est obligatoire.');
  }

  return db.transaction('rw', db.animals, async () => {
    const current = await db.animals.get(animalId);
    if (!current) {
      throw new Error('Animal introuvable.');
    }
    if (current.statut === 'decede') {
      throw new Error('Modification refusée : cet animal a été déclaré décédé.');
    }

    const all = await db.animals.toArray();
    const duplicate = all.find(
      a => a.id !== animalId && normalizeEarTag(getAnimalDisplayTag(a)) === normalizedTag
    );
    if (duplicate) {
      throw new Error(
        `Le numéro de boucle « ${normalizedTag} » est déjà utilisé par un autre animal du troupeau.`
      );
    }

    // Ne modifier `numero_boucle` que si une boucle distincte est renseignée ou déjà existante
    const patch: Partial<Animal> = {
      ...otherUpdates,
      numero_boucle:
        normalizedTag !== normalizeEarTag(current.id) || current.numero_boucle !== undefined
          ? normalizedTag
          : undefined
    };

    await db.animals.update(animalId, patch);
    return { ...current, ...patch };
  });
};
