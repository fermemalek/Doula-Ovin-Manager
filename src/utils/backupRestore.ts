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
export const restoreFullDatabaseBackup = async (
  payload: DoulaBackupPayload
): Promise<{ restoredTables: number; restoredRows: number }> => {
  if (!payload || typeof payload !== 'object' || !payload.tables) {
    throw new Error('Fichier de sauvegarde invalide ou corrompu.');
  }

  const dexieTables = ALL_BACKUP_TABLES.map(
    name => (db as unknown as Record<string, any>)[name]
  ).filter(Boolean);

  let restoredRows = 0;

  await db.transaction('rw', dexieTables, async () => {
    for (const name of ALL_BACKUP_TABLES) {
      const tbl = (db as unknown as Record<string, any>)[name];
      if (!tbl) continue;
      const rows = Array.isArray(payload.tables[name]) ? payload.tables[name] : [];
      await tbl.clear();
      if (rows.length > 0) {
        await tbl.bulkPut(rows);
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
