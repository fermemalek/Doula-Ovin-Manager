import type { Reminder } from './reminderEngine';

export function plan(rows: Reminder[], now: number) {
  const groups = new Map<number,string[]>();
  for (const row of rows) {
    const at = Date.parse(row.dueDate);
    if (!(at > now) || row.status === 'done') continue;
    const titles = groups.get(at) || [];
    titles.push(row.title);
    groups.set(at,titles);
  }
  const ids = new Set<number>();
  return [...groups].map(([at, titles]) => {
    titles.sort();
    let h = 0;
    for(const ch of JSON.stringify([at,titles])) h = (Math.imul(31,h)+ch.charCodeAt(0))>>>0;
    let id = 100000000 + h % 900000000;
    while(ids.has(id)) id = id===999999999 ? 100000000 : id+1;
    ids.add(id);
    return { id, at, title: titles.length===1 ? 'Doula Ovin' : titles.length+' rappels · Doula Ovin',
      body: titles.slice(0,3).join(' • ')+(titles.length>3?' … Voir Mes Rappels':'') };
  });
}
