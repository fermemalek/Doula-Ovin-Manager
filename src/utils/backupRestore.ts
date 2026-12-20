// src/utils/backupRestore.ts
import { db } from '../db';
import { APP_VERSION } from './appVersion';

export const BACKUP_FORMAT_VERSION = 15;

export const ALL_BACKUP_TABLES = [
  'animals',
  'pesees',
  'lots',
  'ingredients',
  'formulas',
  'feeding_plans',
  'health_records',
  'reminder_overrides',
  'farm_tasks',
  'task_logs',
  'vet_observations',
  'gestations',
  'mises_bas',
  'issues_gestation',
  'adoptions',
  'historique_identification',
  'compteurs_naissances',
  'migration_meta',
  'vet_diseases',
  'vet_products',
  'vet_cases',
  'vet_interventions',
  'death_records',
  'death_rectification_logs',
  'feed_products',
  'feed_stock_batches',
  'feed_stock_movements',
  'animal_stays',
  'boarding_allocations',
  'owner_settlements'
] as const;

export type BackupTableName = (typeof ALL_BACKUP_TABLES)[number];

export interface DoulaBackupPayload {
  formatVersion: number;
  appVersion: string;
  exportedAt: string;
  tables: Record<BackupTableName, unknown[]>;
}

/**
 * Exporte l'intégralité de la base locale DoulaOvinDB dans un objet JSON structuré.
 */
export const exportFullDatabaseBackup = async (
  appVersion = APP_VERSION
): Promise<DoulaBackupPayload> => {
  const tables = {} as Record<BackupTableName, unknown[]>;
  for (const name of ALL_BACKUP_TABLES) {
    const tbl = (db as unknown as Record<string, { toArray: () => Promise<unknown[]> }>)[name];
    tables[name] = tbl ? await tbl.toArray() : [];
  }
  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    tables
  };
};

/**
 * Restaure une sauvegarde complète de façon atomique (sans perte partielle en cas d'erreur).
 */
export function validateBackup(payload: DoulaBackupPayload) {
  if (payload?.formatVersion !== BACKUP_FORMAT_VERSION || !payload.tables ||
      Object.keys(payload.tables).length !== ALL_BACKUP_TABLES.length) {
    throw new Error('Format incompatible ou sauvegarde incomplète. Données locales conservées.')
  }
  let total = 0
  const keys = new Map<string, Set<unknown>>()
  for (const name of ALL_BACKUP_TABLES) {
    const rows = payload.tables[name]
    const key = name === 'death_records' ? 'animal_id' : 'id'
    const ids = new Set<unknown>()
    if (!Array.isArray(rows)) throw new Error('Table absente ou invalide : ' + name)
    for (const row of rows) {
      const id = (row as Record<string, unknown> | null)?.[key]
      if (!(typeof id === 'string' ? id.trim() : Number.isSafeInteger(id)) || ids.has(id)) {
        throw new Error('Identifiant manquant ou dupliqué : ' + name)
      }
      ids.add(id)
    }
    keys.set(name, ids)
    total += rows.length
  }
  if (!total) throw new Error('Sauvegarde vide. Restauration refusée.')
  for (const [table, field, parent] of [
    ['feed_stock_batches','product_id','feed_products'],
    ['feed_stock_movements','product_id','feed_products'],
    ['boarding_allocations','movement_id','feed_stock_movements'],
    ['animal_stays','animal_id','animals'],
    ['pesees','animal_id','animals']
  ] as const) {
    for (const row of payload.tables[table]) {
      if (!keys.get(parent)?.has((row as Record<string, unknown>)[field])) {
        throw new Error('Référence manquante : ' + table)
      }
    }
  }
  return total
}

export const restoreFullDatabaseBackup = async (
  payload: DoulaBackupPayload
): Promise<{ restoredTables: number; restoredRows: number }> => {
  if (!payload || typeof payload !== 'object' || !payload.tables) {
    throw new Error('Fichier de sauvegarde invalide ou corrompu.');
  }

  validateBackup(payload);
  const dexieTables = ALL_BACKUP_TABLES.map(
    name => (db as unknown as Record<string, any>)[name]
  ).filter(Boolean);

  let restoredRows = 0;

  await db.transaction('rw', dexieTables, async () => {
    for (const name of ALL_BACKUP_TABLES) {
      const tbl = (db as unknown as Record<string, any>)[name];
      if (!tbl) throw new Error('Table indisponible : ' + name);
      const rows = payload.tables[name];
      await tbl.clear();
      if (rows.length > 0) {
        await tbl.bulkAdd(rows);
        restoredRows += rows.length;
      }
    }
  });

  return { restoredTables: ALL_BACKUP_TABLES.length, restoredRows };
};

/**
 * Télécharge une sauvegarde JSON sur l'appareil (navigateur / WebView).
 */
export const downloadBackupJsonFile = async (appVersion = APP_VERSION): Promise<void> => {
  const payload = await exportFullDatabaseBackup(appVersion);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `doula-ovin-backup-v${appVersion}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
