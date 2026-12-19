import type { Reminder } from './reminderEngine';

export interface AlarmAction {
  targetView: 'reminders' | 'naissance';
  motherId?: string;
}

export function plan(rows: Reminder[], now: number) {
  const groups = new Map<
    number,
    { titles: string[]; allSilent: boolean; gestationMotherIds: Set<string>; hasNonGestation: boolean }
  >();
  for (const row of rows) {
    const at = Date.parse(row.dueDate);
    if (!(at > now) || row.status === 'done' || row.blockedByStep1) continue;
    const entry = groups.get(at) || {
      titles: [],
      allSilent: true,
      gestationMotherIds: new Set<string>(),
      hasNonGestation: false
    };
    entry.titles.push(row.title);
    if (!row.silent) entry.allSilent = false;
    if (row.type === 'GESTATION') {
      entry.gestationMotherIds.add(row.animal_id);
    } else {
      entry.hasNonGestation = true;
    }
    groups.set(at, entry);
  }
  const ids = new Set<number>();
  return [...groups].map(([at, { titles, allSilent, gestationMotherIds, hasNonGestation }]) => {
    titles.sort();
    let h = 0;
    for (const ch of JSON.stringify([at, titles])) h = (Math.imul(31, h) + ch.charCodeAt(0)) >>> 0;
    let id = 100000000 + (h % 900000000);
    while (ids.has(id)) id = id === 999999999 ? 100000000 : id + 1;
    ids.add(id);

    // Redirection directe vers Nouvelle Naissance UNIQUEMENT si une seule brebis est concernée ;
    // si plusieurs brebis sont concernées simultanément, ouvrir d'abord la liste (Mes Rappels).
    const action: AlarmAction =
      !hasNonGestation && gestationMotherIds.size === 1
        ? {
            targetView: 'naissance',
            motherId: [...gestationMotherIds][0]
          }
        : { targetView: 'reminders' };

    return {
      id,
      at,
      silent: allSilent,
      action,
      title: titles.length === 1 ? 'Doula Ovin' : titles.length + ' rappels · Doula Ovin',
      body: titles.slice(0, 3).join(' • ') + (titles.length > 3 ? ' … Voir Mes Rappels' : '')
    };
  });
}
