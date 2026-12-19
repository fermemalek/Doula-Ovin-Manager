// src/utils/animalColors.ts
import type { Animal } from '../db';

export type AnimalVisualCategory = 'male' | 'femelle' | 'decede';
export type AnimalAgeStage = 'nouveau_ne' | 'agneau' | 'jeune' | 'adulte' | 'age_inconnu';

export interface AnimalAgeBadge {
  stage: AnimalAgeStage;
  labelFr: string;
  labelAr: string;
  badgeClass: string;
}

export interface AnimalVisualTheme {
  category: AnimalVisualCategory;
  cardClass: string;
  badgeClass: string;
  labelFr: string;
  labelAr: string;
  ageBadge: AnimalAgeBadge | null;
}

/**
 * Calcule le badge d'âge distinct (OV-ORDRE-006 Point 5) :
 * Ne plus assimiler tous les moins de 180 jours aux nouveau-nés :
 * - 0 à 14 jours : Nouveau-né
 * - 15 à 90 jours : Agneau / Agnelle
 * - 91 à 179 jours : Jeune (< 6 mois)
 * - >= 180 jours : Adulte (pas de badge jeune)
 * - Date de naissance absente : Âge inconnu
 */
export const getAnimalAgeBadge = (
  animal: Pick<Animal, 'sexe' | 'origine' | 'date_naissance' | 'date_arrivee' | 'statut' | 'est_mort_ne'>,
  nowMs: number = Date.now()
): AnimalAgeBadge | null => {
  if (animal.statut === 'decede' || animal.est_mort_ne) return null;
  const ref = animal.date_naissance || (animal.origine === 'naissance' ? animal.date_arrivee : undefined);
  if (!ref) {
    return {
      stage: 'age_inconnu',
      labelFr: 'Âge inconnu',
      labelAr: 'العمر غير محدد',
      badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200'
    };
  }
  const ts = Date.parse(ref);
  if (isNaN(ts)) {
    return {
      stage: 'age_inconnu',
      labelFr: 'Âge inconnu',
      labelAr: 'العمر غير محدد',
      badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200'
    };
  }
  const ageDays = Math.floor((nowMs - ts) / (1000 * 60 * 60 * 24));
  if (ageDays < 0) return null;
  if (ageDays <= 14) {
    return {
      stage: 'nouveau_ne',
      labelFr: 'Nouveau-né',
      labelAr: 'مولود جديد',
      badgeClass: 'bg-amber-100 text-amber-900 border border-amber-300'
    };
  }
  if (ageDays <= 90) {
    return {
      stage: 'agneau',
      labelFr: animal.sexe === 'femelle' ? 'Agnelle' : 'Agneau',
      labelAr: animal.sexe === 'femelle' ? 'خروفة' : 'خروف',
      badgeClass: 'bg-yellow-100 text-yellow-900 border border-yellow-300'
    };
  }
  if (ageDays < 180) {
    return {
      stage: 'jeune',
      labelFr: 'Jeune (< 6m)',
      labelAr: 'شاب (< 6أشهر)',
      badgeClass: 'bg-teal-100 text-teal-800 border border-teal-200'
    };
  }
  return null;
};

/**
 * Code couleur unifié Ferme Malek (OV-ORDRE-006 Point 5) :
 * - Le SEXE reste TOUJOURS visible avec texte + couleur (Bleu = Mâle, Rose = Femelle)
 * - Un badge d'ÂGE distinct complète l'affichage (Nouveau-né 0–14 j / Agneau 15–90 j / Jeune 91–179 j / Âge inconnu)
 * - Gris = Décédé / Mort-né
 */
export const getAnimalVisualTheme = (
  animal: Pick<Animal, 'sexe' | 'origine' | 'date_naissance' | 'date_arrivee' | 'statut' | 'est_mort_ne'>,
  nowMs: number = Date.now()
): AnimalVisualTheme => {
  if (animal.statut === 'decede' || animal.est_mort_ne) {
    return {
      category: 'decede',
      cardClass: 'border-l-4 border-l-slate-400 bg-slate-100/70 opacity-80',
      badgeClass: 'bg-slate-200 text-slate-700 border border-slate-300',
      labelFr: animal.est_mort_ne ? 'Mort-né' : 'Décédé',
      labelAr: animal.est_mort_ne ? 'مولود ميت' : 'نافق',
      ageBadge: null
    };
  }

  const ageBadge = getAnimalAgeBadge(animal, nowMs);

  if (animal.sexe === 'male') {
    return {
      category: 'male',
      cardClass: 'border-l-4 border-l-blue-500 bg-blue-50/35',
      badgeClass: 'bg-blue-100 text-blue-800 border border-blue-200',
      labelFr: '♂ Mâle',
      labelAr: '♂ ذكر',
      ageBadge
    };
  }

  return {
    category: 'femelle',
    cardClass: 'border-l-4 border-l-pink-500 bg-pink-50/35',
    badgeClass: 'bg-pink-100 text-pink-800 border border-pink-200',
    labelFr: '♀ Femelle',
    labelAr: '♀ أنثى',
    ageBadge
  };
};
