// src/utils/backupRestore.ts
import Dexie from 'dexie';
import { db } from '../db';
import { APP_VERSION } from './appVersion';

// Version de l'enveloppe JSON, sans migration du schéma IndexedDB (v15).
export const BACKUP_FORMAT_VERSION = 16;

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

interface BackupCore {
  formatVersion: number;
  appVersion: string;
  exportedAt: string;
  tables: Record<BackupTableName, unknown[]>;
}

export interface DoulaBackupPayload extends BackupCore {
  integrity: {
    algorithm: 'SHA-256';
    sha256: string;
    counts: Record<BackupTableName, number>;
  };
}

/** Sérialisation stable : clés des objets triées, ordre des tableaux conservé. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const encoded = JSON.stringify(value);
    if (encoded === undefined) throw new Error('Valeur de sauvegarde non sérialisable.');
    return encoded;
  }
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const record = value as Record<string, unknown>;
  return '{' + Object.keys(record).sort().map(k =>
    JSON.stringify(k) + ':' + canonicalJson(record[k])
  ).join(',') + '}';
}

function coreOf(payload: BackupCore): BackupCore {
  return {
    formatVersion: payload.formatVersion,
    appVersion: payload.appVersion,
    exportedAt: payload.exportedAt,
    tables: payload.tables
  };
}

function tableCounts(tables: BackupCore['tables']): Record<BackupTableName, number> {
  return Object.fromEntries(ALL_BACKUP_TABLES.map(name => [name, tables[name].length])) as Record<BackupTableName, number>;
}

/** Détecte les altérations accidentelles, pas une signature authentifiant la provenance. */
async function sha256Bytes(input: Uint8Array<ArrayBuffer>): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Calcul SHA-256 indisponible. Sauvegarde/restauration sécurisée impossible.');
  }
  const hash = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

async function digest(payload: BackupCore): Promise<string> {
  return sha256Bytes(new TextEncoder().encode(canonicalJson(coreOf(payload))));
}

/**
 * Export atomique en lecture sur les 30 tables.
 * La projection JSON précède le calcul de l'empreinte afin que la vérification
 * corresponde exactement aux valeurs exportées et relues dans le fichier.
 */
export const exportFullDatabaseBackup = async (
  appVersion = APP_VERSION
): Promise<DoulaBackupPayload> => {
  const dexieTables = ALL_BACKUP_TABLES.map(name => db.table(name));
  const tables = await db.transaction('r', dexieTables, async () => {
    const snapshot = {} as BackupCore['tables'];
    for (const name of ALL_BACKUP_TABLES) snapshot[name] = await db.table(name).toArray();
    return snapshot;
  });
  const payload: BackupCore = JSON.parse(JSON.stringify({
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    tables
  }));
  return {
    ...payload,
    integrity: {
      algorithm: 'SHA-256',
      sha256: await digest(payload),
      counts: tableCounts(payload.tables)
    }
  };
};

/** Vérification structurelle préalable à toute écriture. */
function validateBackupStructure(payload: BackupCore, expectedFormatVersion: 15 | 16 = 16) {
  if (payload?.formatVersion === 15 && expectedFormatVersion !== 15) {
    throw new Error('Sauvegarde ancienne (v15) sans preuve d’intégrité. Restauration refusée ; données locales conservées.');
  }
  if (payload?.formatVersion !== expectedFormatVersion || !payload.tables ||
      typeof payload.appVersion !== 'string' || !payload.appVersion ||
      typeof payload.exportedAt !== 'string' || !Number.isFinite(Date.parse(payload.exportedAt)) ||
      Object.keys(payload.tables).length !== ALL_BACKUP_TABLES.length) {
    throw new Error('Format incompatible ou sauvegarde incomplète. Données locales conservées.');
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
    ['health_records','animal_id','animals'],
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

/**
 * Reçu d'une répétition de récupération V15, explicitement NON restaurable.
 * L'empreinte est celle du fichier lu maintenant, pas une ancienne preuve.
 * Le reçu ne contient ni les lignes du cheptel ni une enveloppe V16.
 */
export interface LegacyRecoveryReceipt {
  kind: 'doula-ovin-legacy-v15-recovery-receipt';
  provenance: 'legacy-unverified';
  source: {
    formatVersion: 15;
    appVersionDeclared: string;
    exportedAtDeclared: string;
    byteLength: number;
    sha256CalculatedNow: string;
  };
  checkedTables: number;
  checkedRows: number;
  tableCounts: Record<BackupTableName, number>;
  comparison: 'exact-json-rows-by-primary-key';
  checkedRelations: string[];
  temporaryStorageRemoved: true;
  canRestoreProduction: false;
  warning: string;
}

const LEGACY_PREVIEW_DB_PREFIX = 'DoulaOvinLegacyPreview-';

/** Compare les lignes indépendamment de leur ordre d'énumération IndexedDB. */
function canonicalRows(rows: unknown[]): string[] {
  return rows.map(canonicalJson).sort();
}

/**
 * Essaie une ancienne sauvegarde dans une base temporaire indépendante.
 * Ne touche jamais aux données courantes, ne produit pas de V16 et ne
 * transforme pas une empreinte calculée aujourd'hui en preuve ancienne.
 * Une copie historique peut néanmoins être incomplète sans que ce soit
 * détectable (absence de manifeste d'origine).
 */
export async function previewLegacyRecovery(input: Uint8Array): Promise<LegacyRecoveryReceipt> {
  // Figer les octets d'origine avant toute opération asynchrone.
  const bytes = new Uint8Array(input);
  let payload: BackupCore;
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('Archive V15 illisible (UTF-8/JSON). Original conservé ; aucune restauration.');
  }
  if (payload?.formatVersion !== 15 || Object.prototype.hasOwnProperty.call(payload, 'integrity')) {
    throw new Error('Archive non reconnue comme V15 ancienne sans manifeste. Aucune restauration.');
  }
  const total = validateBackupStructure(payload, 15);
  const fingerprint = await sha256Bytes(bytes);
  const counts = tableCounts(payload.tables);

  // Reproduire les clés et index du schéma existant, sans le modifier.
  const stores = Object.fromEntries(ALL_BACKUP_TABLES.map(name => {
    const schema = db.table(name).schema;
    return [name, [schema.primKey.src, ...schema.indexes.map(index => index.src)].join(',')];
  }));
  if (!globalThis.crypto?.randomUUID) throw new Error('Identifiant de copie isolée indisponible.');
  const name = LEGACY_PREVIEW_DB_PREFIX + crypto.randomUUID();
  if (name === db.name || await Dexie.exists(name)) {
    throw new Error('Collision de base temporaire ; aucune restauration.');
  }
  const staging = new Dexie(name);
  try {
    staging.version(15).stores(stores);
    await staging.open();
    const tables = ALL_BACKUP_TABLES.map(table => staging.table(table));
    await staging.transaction('rw', tables, async () => {
      for (const table of ALL_BACKUP_TABLES) {
        if (payload.tables[table].length) await staging.table(table).bulkAdd(payload.tables[table]);
      }
    });
    const recovered = await staging.transaction('r', tables, async () => {
      const snapshot = {} as BackupCore['tables'];
      for (const table of ALL_BACKUP_TABLES) snapshot[table] = await staging.table(table).toArray();
      return snapshot;
    });
    for (const table of ALL_BACKUP_TABLES) {
      if (canonicalJson(canonicalRows(recovered[table])) !== canonicalJson(canonicalRows(payload.tables[table]))) {
        throw new Error('Copie de récupération non conforme : ' + table);
      }
    }
    // Le jeu rechargé doit également satisfaire les relations contrôlées.
    validateBackupStructure({ ...payload, tables: recovered }, 15);
  } finally {
    // Même un échec de chargement/comparaison déclenche le nettoyage ; si
    // ce nettoyage échoue, ne jamais délivrer un reçu de succès.
    staging.close();
    try {
      await staging.delete();
      if (await Dexie.exists(name)) throw new Error('Base temporaire encore présente.');
    } catch {
      throw new Error('Nettoyage de la copie temporaire non confirmé : ' + name + '. Aucun reçu de succès.');
    }
  }

  return {
    kind: 'doula-ovin-legacy-v15-recovery-receipt',
    provenance: 'legacy-unverified',
    source: {
      formatVersion: 15,
      appVersionDeclared: payload.appVersion,
      exportedAtDeclared: payload.exportedAt,
      byteLength: bytes.byteLength,
      sha256CalculatedNow: fingerprint
    },
    checkedTables: ALL_BACKUP_TABLES.length,
    checkedRows: total,
    tableCounts: counts,
    comparison: 'exact-json-rows-by-primary-key',
    checkedRelations: [
      'feed_stock_batches.product_id→feed_products',
      'feed_stock_movements.product_id→feed_products',
      'boarding_allocations.movement_id→feed_stock_movements',
      'animal_stays.animal_id→animals',
      'health_records.animal_id→animals',
      'pesees.animal_id→animals'
    ],
    temporaryStorageRemoved: true,
    canRestoreProduction: false,
    warning: 'Archive V15 non authentifiée. Structure et copie isolée contrôlées seulement ; exhaustivité historique inconnue. Conserver le fichier original. Aucune restauration de la base courante.'
  };
}

/** Le manifeste et le SHA-256 doivent être vérifiés même hors de l'interface. */
export async function validateBackup(payload: DoulaBackupPayload): Promise<number> {
  const total = validateBackupStructure(payload);
  const integrity = payload.integrity;
  if (!integrity || integrity.algorithm !== 'SHA-256' ||
      typeof integrity.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(integrity.sha256) ||
      !integrity.counts || typeof integrity.counts !== 'object' ||
      Object.keys(integrity.counts).length !== ALL_BACKUP_TABLES.length) {
    throw new Error('Manifeste d’intégrité absent ou invalide. Données locales conservées.');
  }
  for (const name of ALL_BACKUP_TABLES) {
    if (integrity.counts[name] !== payload.tables[name].length) {
      throw new Error('Nombre d’enregistrements incohérent : ' + name + '. Données locales conservées.');
    }
  }
  if (integrity.sha256 !== await digest(payload)) {
    throw new Error('Empreinte SHA-256 incohérente. Données locales conservées.');
  }
  return total;
}

// Journal local séparé : aucune migration de DoulaOvinDB, aucune écriture cloud.
export const RESTORE_SAFETY_DB = 'DoulaOvinRestoreSafety-v1';
interface SafetyCore {
  id: string;
  kind: 'doula-ovin-restore-safety-v1';
  createdAt: string;
  source: string;
  targetFingerprint: string;
  tables: BackupCore['tables'];
}
interface SafetyRecord extends SafetyCore { sha256: string }
export interface RestoreSafetyInfo {
  id: string;
  createdAt: string;
  source: string;
  rows: number;
  sha256: string;
}

// Encodage déterministe de valeurs structurées courantes (undefined inclus).
// Refuse avant destruction les types hors périmètre, jamais de conversion silencieuse.
function safetyValue(x: unknown): unknown {
  if (x === undefined) return ['undefined'];
  if (x === null) return ['null'];
  if (typeof x === 'string' || typeof x === 'boolean') return [typeof x, x];
  if (typeof x === 'number') {
    return ['number', Object.is(x,-0) ? '-0' : String(x)];
  }
  if (x instanceof Date) return ['date', Number.isFinite(x.getTime()) ? x.toISOString() : 'invalid'];
  if (Array.isArray(x)) {
    if (Object.keys(x).some(k => !/^(0|[1-9]\d*)$/.test(k) || Number(k) >= x.length)) {
      throw new Error('Propriété de tableau locale non prise en charge. Restauration refusée.');
    }
    return ['array', Array.from({length:x.length}, (_,i) =>
      Object.prototype.hasOwnProperty.call(x,i) ? safetyValue(x[i]) : ['hole'])];
  }
  if (typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    return ['object', Object.keys(x).sort().map(k => [k, safetyValue((x as Record<string, unknown>)[k])])];
  }
  throw new Error('Valeur locale non prise en charge par le point de retour. Restauration refusée.');
}
function safetyCanonical(x: unknown): string {
  return JSON.stringify(safetyValue(x));
}
async function safetyDigest(core: SafetyCore): Promise<string> {
  return sha256Bytes(new TextEncoder().encode(safetyCanonical(core)));
}
function safetyCore(record: SafetyRecord): SafetyCore {
  const {sha256: _sha, ...core} = record;
  return core;
}
function safetyDb(): Dexie {
  const journal = new Dexie(RESTORE_SAFETY_DB);
  journal.version(1).stores({snapshots:'id,createdAt'});
  return journal;
}
async function readSafety(id: string): Promise<SafetyRecord> {
  const journal = safetyDb();
  let record: SafetyRecord | undefined;
  try {
    await journal.open();
    record = await journal.table('snapshots').get(id);
  } finally { journal.close(); }
  if (!record || record.id !== id || record.kind !== 'doula-ovin-restore-safety-v1' ||
      Object.keys(record.tables ?? {}).length !== ALL_BACKUP_TABLES.length ||
      !ALL_BACKUP_TABLES.every(n => Array.isArray(record!.tables[n])) ||
      !/^[a-f0-9]{64}$/.test(record.sha256) ||
      await safetyDigest(safetyCore(record)) !== record.sha256) {
    throw new Error('Point de retour absent ou empreinte invalide. Aucune restauration.');
  }
  return record;
}
async function readCurrent(): Promise<BackupCore['tables']> {
  const tables = {} as BackupCore['tables'];
  for (const n of ALL_BACKUP_TABLES) tables[n] = await db.table(n).toArray();
  return tables;
}
function safetyInfo(record: SafetyRecord): RestoreSafetyInfo {
  return {id:record.id, createdAt:record.createdAt, source: record.source,
    rows: ALL_BACKUP_TABLES.reduce((n,t) => n+record.tables[t].length,0), sha256:record.sha256};
}
export async function listRestoreSafetySnapshots(): Promise<RestoreSafetyInfo[]> {
  const journal = safetyDb();
  let ids: string[];
  try {
    await journal.open();
    ids = await journal.table('snapshots').toCollection().primaryKeys() as string[];
  } finally { journal.close(); }
  // Refuse de présenter comme récupérable un point corrompu.
  const result: RestoreSafetyInfo[] = [];
  for (const id of ids) {
    try { result.push(safetyInfo(await readSafety(id))); }
    catch { /* Point non vérifié, jamais présenté comme valide. */ }
  }
  return result.sort((a,b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}
async function persistSafety(source:string,targetFingerprint:string): Promise<SafetyRecord> {
  if (!globalThis.crypto?.randomUUID) throw new Error('Identifiant de point de retour indisponible.');
  const tables = await db.transaction('r', ALL_BACKUP_TABLES.map(n=>db.table(n)), readCurrent);
  const core: SafetyCore = {
    id:crypto.randomUUID(), kind:'doula-ovin-restore-safety-v1',
    createdAt:new Date().toISOString(), source,targetFingerprint,tables
  };
  const record: SafetyRecord = {...core,sha256:await safetyDigest(core)};
  const journal = safetyDb();
  try {
    await journal.open();
    // add et non put : collision refusée, l'original n'est jamais écrasé.
    await journal.transaction('rw', journal.table('snapshots'), async () => {
      await journal.table('snapshots').add(record);
    });
  } finally { journal.close(); }
  // Transaction du journal terminée, nouvelle connexion, relire et vérifier intégralement.
  const verified=await readSafety(record.id);
  if (verified.sha256 !== record.sha256 || safetyCanonical(verified) !== safetyCanonical(record)) {
    throw new Error('Point de retour relu différent. Aucune restauration.');
  }
  return verified;
}
async function replaceWithSafety(target:BackupCore['tables'],source:string,fingerprint:string) {
  const safety = await persistSafety(source,fingerprint);
  const expected = safetyCanonical(safety.tables);
  let restoredRows = 0;
  try {
    await db.transaction('rw', ALL_BACKUP_TABLES.map(n=>db.table(n)), async () => {
      // Garde contre les mises à jour concurrentes survenues entre les deux bases.
      if (safetyCanonical(await readCurrent()) !== expected) {
        throw new Error('Données locales modifiées depuis le point de retour. Réessayer sans écraser.');
      }
      for (const n of ALL_BACKUP_TABLES) {
        const tbl = (db as unknown as Record<string, any>)[n];
        await tbl.clear();
        if (target[n].length) await tbl.bulkAdd(target[n]);
        restoredRows += target[n].length;
      }
      // Comparer les lignes réellement relues avant validation de la transaction.
      const readback = await readCurrent();
      for (const n of ALL_BACKUP_TABLES) {
        const rows = (r:unknown[]) => r.map(safetyCanonical).sort();
        if (JSON.stringify(rows(readback[n])) !== JSON.stringify(rows(target[n]))) {
          throw new Error('Contrôle des données restaurées non conforme : '+n);
        }
      }
    });
  } catch (err) {
    // Journal conservé même après abort ; pas de restauration automatique.
    throw err;
  }
  return {restoredTables:ALL_BACKUP_TABLES.length,restoredRows,safetySnapshotId:safety.id};
}
export const restoreFullDatabaseBackup = async (
  payload: DoulaBackupPayload
): Promise<{restoredTables:number;restoredRows:number;safetySnapshotId:string}> => {
  if (!payload || typeof payload !== 'object' || !payload.tables) {
    throw new Error('Fichier de sauvegarde invalide ou corrompu.');
  }
  const snapshot: DoulaBackupPayload = JSON.parse(JSON.stringify(payload));
  await validateBackup(snapshot);
  return replaceWithSafety(snapshot.tables,'restore-v16',snapshot.integrity.sha256);
};
/** Retour volontaire à un état local antérieur. Conserve aussi l'état que l'on quitte.
 * Un état historique local peut déjà avoir un défaut métier ; le journal prouve
 * la fidélité au point capturé, pas la correction métier de cette ancienne base.
 */
export async function rollbackRestoreSafetySnapshot(id:string) {
  const record=await readSafety(id);
  return replaceWithSafety(record.tables,'rollback-local:'+id,record.sha256);
}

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
