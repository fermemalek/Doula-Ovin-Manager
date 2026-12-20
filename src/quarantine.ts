import { db, type Animal, type Lot } from './db';

// Persist the original membership. Only project active members for collective work.
export function groupLot(lot: Lot, animals: Map<string, Animal>): Lot {
  const members = lot.animal_ids.map(id => animals.get(id)).filter((a): a is Animal =>
    !!a && a.etat_sante !== 'quarantaine' && !a.est_mort_ne &&
    !['decede','vendu','restitue'].includes(a.statut));
  return { ...lot, animal_ids: members.map(a => a.id), effectif_N: members.length,
    poids_moyen_W: members.reduce((s,a) => s + (a.poids_initial || 0),0) / (members.length || 1) };
}

export async function groupLots() {
  const [lots, animals] = await Promise.all([db.lots.toArray(), db.animals.toArray()]);
  const byId = new Map(animals.map(a => [a.id,a]));
  return lots.map(l => groupLot(l,byId));
}

export async function groupById(id: number) {
  const lot = await db.lots.get(id);
  if (!lot) return;
  const animals = await db.animals.where('id').anyOf(lot.animal_ids).toArray();
  return groupLot(lot,new Map(animals.map(a => [a.id,a])));
}

type Health = NonNullable<Animal['etat_sante']>;
export async function setHealth(id: string, next: Health, release = false) {
  return db.transaction('rw', db.animals, async () => {
    const a = await db.animals.get(id);
    if (!a || ['decede','vendu','restitue'].includes(a.statut)) throw Error('Animal indisponible.');
    const isolated = a.etat_sante === 'quarantaine';
    if (isolated === (next === 'quarantaine')) {
      if (release) throw Error('État modifié, actualisez la fiche.');
      await db.animals.update(id,{etat_sante: next});
      return;
    }
    if (isolated !== release) throw Error('Confirmez la levée de quarantaine dans la fiche sanitaire.');
    await db.animals.update(id,{etat_sante: next, historique_quarantaine:[
      ...(a.historique_quarantaine || []),{date:new Date().toISOString(),action:isolated?'levee':'entree',etat:next}
    ]});
  });
}
