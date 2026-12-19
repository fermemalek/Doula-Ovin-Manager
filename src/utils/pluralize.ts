// src/utils/pluralize.ts

export const pluralFr = (count: number, singular: string, plural: string): string => {
  return `${count} ${Math.abs(count) > 1 ? plural : singular}`;
};

export const formatAnimalCount = (count: number, lang: 'fr' | 'ar' = 'fr'): string => {
  if (lang === 'ar') return `${count} رأس`;
  return pluralFr(count, 'animal', 'animaux');
};

export const formatHeadCount = (count: number, lang: 'fr' | 'ar' = 'fr'): string => {
  if (lang === 'ar') return `${count} رأس`;
  return pluralFr(count, 'tête', 'têtes');
};

export const formatLotCount = (count: number, lang: 'fr' | 'ar' = 'fr'): string => {
  if (lang === 'ar') return `${count} مجموعات`;
  return pluralFr(count, 'lot', 'lots');
};

export const formatGroupedAnimalsMessage = (
  count: number,
  lotNom: string
): string => {
  const subject = formatAnimalCount(count, 'fr');
  const verb = count > 1 ? 'regroupés' : 'regroupé';
  return `${subject} ${verb} dans « ${lotNom} » !`;
};
