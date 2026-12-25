// Sandbox offline stub (FM-APK-SIM-001): cloud sync intentionally disabled in TEST APK.
export const SYNCED_TABLES = [] as const;
export type SyncedTableName = string;
export type SyncStatus = 'disconnected' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncSnapshot {
  status: SyncStatus;
  userEmail: string | null;
  userId: string | null;
  lastSyncAt: string | null;
  error: string | null;
}

const state: CloudSyncSnapshot = {
  status: 'disconnected',
  userEmail: null,
  userId: null,
  lastSyncAt: null,
  error: null
};

export const getCloudSyncState = (): CloudSyncSnapshot => state;

export const initCloudSync = () => {
  window.dispatchEvent(new Event('doula-cloud-state'));
};

export const forceFullSync = async () => {
  throw new Error('Synchronisation cloud désactivée dans cette APK TEST isolée.');
};

export const signInFarm = async (_email: string, _password: string) => {
  throw new Error('Connexion cloud désactivée dans cette APK TEST isolée.');
};

export const signUpFarm = async (_email: string, _password: string) => {
  throw new Error('Création de compte désactivée dans cette APK TEST isolée.');
};

export const signOutFarm = async () => {
  window.dispatchEvent(new Event('doula-cloud-state'));
};
