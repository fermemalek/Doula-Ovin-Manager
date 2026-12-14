// src/utils/chrono.ts
import { db } from '../db';

export const genererChronoAutomatique = async (annee: string, wilaya: string): Promise<string> => {
  // Si les deux blocs ne sont pas remplis, on retourne des zéros
  if (wilaya.length !== 2 || annee.length !== 2) return '00000';
  
  const prefix = `${annee}-${wilaya}-`;
  
  // On cherche tous les animaux qui ont ce préfixe exact
  const animauxAvecPrefix = await db.animals.where('id').startsWith(prefix).toArray();
  
  let maxChrono = 0;
  
  // On trouve le numéro le plus élevé
  animauxAvecPrefix.forEach(animal => {
    const parties = animal.id.split('-');
    if (parties.length === 3) {
      const chronoActuel = parseInt(parties[2], 10);
      if (!isNaN(chronoActuel) && chronoActuel > maxChrono) {
        maxChrono = chronoActuel;
      }
    }
  });
  
  // On ajoute 1 au maximum trouvé et on formate sur 5 chiffres (ex: 00086)
  const prochainChrono = maxChrono + 1;
  return prochainChrono.toString().padStart(5, '0');
};
