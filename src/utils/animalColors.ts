// src/utils/animalColors.ts
import type { Animal } from '../db';

export type AnimalVisualCategory = 'nouveau_ne' | 'male' | 'femelle' | 'decede';

const NEWBORN_MAX_AGE_DAYS = 180; // Agneau / nouveau-né (< 6 mois)

export const isNewbornOrLamb = (
  animal: Pick<Animal, 'origine' | 'date_naissance' | 'date_arrivee' | 'statut' | 'est_mort_ne'>,
  nowMs: number = Date.now()
): boolean => {
  if (animal.statut === 'decede' || animal.est_mort_ne) return false;
  const ref = animal.date_naissance || (animal.origine === 'naissance' ? animal.date_arrivee : undefined);
  if (!ref) return animal.origine === 'naissance';
  const ts = Date.parse(ref);
  if (isNaN(ts)) return animal.origine === 'naissance';
  const ageDays = (nowMs - ts) / (1000 * 60 * 60 * 24);
  return ageDays >= 0 && ageDays < NEWBORN_MAX_AGE_DAYS;
};

export interface AnimalVisualTheme {
  category: AnimalVisualCategory;
  cardClass: string;
  badgeClass: string;
  labelFr: string;
  labelAr: string;
}

/**
 * Code couleur unifié Ferme Malek :
 * - Bleu  : Mâle (bélier / mouton)
 * - Rose  : Femelle (brebis)
 * - Jaune/Ambre : Nouveau-né / Agneau (< 6 mois, avec symbole ♂/♀ conservé)
 * - Gris  : Décédé / Mort-né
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
      labelAr: animal.est_mort_ne ? 'مولود ميت' : 'نافق'
    };
  }

  if (isNewbornOrLamb(animal, nowMs)) {
    const sexSymbol = animal.sexe === 'male' ? '♂' : animal.sexe === 'femelle' ? '♀' : '';
    return {
      category: 'nouveau_ne',
      cardClass: 'border-l-4 border-l-amber-400 bg-amber-50/45',
      badgeClass: 'bg-amber-100 text-amber-900 border border-amber-300',
      labelFr: `Nouveau-né ${sexSymbol}`.trim(),
      labelAr: `مولود جديد ${sexSymbol}`.trim()
    };
  }

  if (animal.sexe === 'male') {
    return {
      category: 'male',
      cardClass: 'border-l-4 border-l-blue-500 bg-blue-50/35',
      badgeClass: 'bg-blue-100 text-blue-800 border border-blue-200',
      labelFr: '♂ Mâle',
      labelAr: '♂ ذكر'
    };
  }

  return {
    category: 'femelle',
    cardClass: 'border-l-4 border-l-pink-500 bg-pink-50/35',
    badgeClass: 'bg-pink-100 text-pink-800 border border-pink-200',
    labelFr: '♀ Femelle',
    labelAr: '♀ أنثى'
  };
};
