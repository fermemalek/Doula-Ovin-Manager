// src/cloud/cloudSync.ts
import {
  collection,
  doc,
  setDoc,
  onSnapshot,
  getDocs,
  type Unsubscribe
} from 'firebase/firestore';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  type User
} from 'firebase/auth';
import type { Table } from 'dexie';
import { db } from '../db';
import { auth, firestore } from './firebase';

export const SYNCED_TABLES = [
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
  'vet_observations'
] as const;

export type SyncedTableName = (typeof SYNCED_TABLES)[number];

const STRING_KEY_TABLES = new Set<SyncedTableName>(['animals', 'reminder_overrides']);

export type SyncStatus = 'disconnected' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncSnapshot {
  status: SyncStatus;
  userEmail: string | null;
  userId: string | null;
  lastSyncAt: string | null;
  error: string | null;
}

const getDeviceId = (): string => {
  const key = 'doula-device-id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, id);
  }
  return id;
};

const DEVICE_ID = getDeviceId();

let activeUid: string | null = null;
let unsubscribers: Unsubscribe[] = [];
let hooksInstalled = false;
let authListenerInstalled = false;
let remoteApplyingDepth = 0;

let state: CloudSyncSnapshot = {
  status: 'disconnected',
  userEmail: null,
  userId: null,
  lastSyncAt: null,
  error: null
};

const emitState = (partial: Partial<CloudSyncSnapshot>) => {
  state = { ...state, ...partial };
  window.dispatchEvent(new Event('doula-cloud-state'));
};

export const getCloudSyncState = (): CloudSyncSnapshot => state;

const getTable = (name: SyncedTableName): Table<any, any> => {
  return (db as any)[name] as Table<any, any>;
};

const encodeRowId = (key: unknown): string => encodeURIComponent(String(key));

const decodeRowId = (tableName: SyncedTableName, docId: string): string | number => {
  const raw = decodeURIComponent(docId);
  if (STRING_KEY_TABLES.has(tableName)) return raw;
  const num = Number(raw);
  return Number.isFinite(num) ? num : raw;
};

const stripUndefined = (val: any): any => {
  if (val === undefined) return undefined;
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map(stripUndefined).filter(v => v !== undefined);
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(val)) {
    const cleaned = stripUndefined(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
};

const pushRowToCloud = async (
  uid: string,
  tableName: SyncedTableName,
  primKey: unknown,
  record: Record<string, any>
) => {
  try {
    const cleanData = stripUndefined({ ...record, id: primKey });
    const ref = doc(firestore, 'users', uid, 'tables', tableName, 'rows', encodeRowId(primKey));
    await setDoc(ref, {
      data: cleanData,
      updatedAt: Date.now(),
      deleted: false,
      deviceId: DEVICE_ID
    });
    emitState({
      status: navigator.onLine ? 'synced' : 'offline',
      lastSyncAt: new Date().toISOString(),
      error: null
    });
  } catch (err: any) {
    console.error(`[CloudSync] push error (${tableName}):`, err);
    emitState({
      status: navigator.onLine ? 'error' : 'offline',
      error: err?.code === 'permission-denied'
        ? 'Accès Firestore refusé : publiez les règles firestore.rules dans la console Firebase.'
        : err?.message || 'Erreur de synchronisation.'
    });
  }
};

const pushDeleteToCloud = async (
  uid: string,
  tableName: SyncedTableName,
  primKey: unknown
) => {
  try {
    const ref = doc(firestore, 'users', uid, 'tables', tableName, 'rows', encodeRowId(primKey));
    await setDoc(ref, {
      data: null,
      updatedAt: Date.now(),
      deleted: true,
      deviceId: DEVICE_ID
    });
    emitState({
      status: navigator.onLine ? 'synced' : 'offline',
      lastSyncAt: new Date().toISOString(),
      error: null
    });
  } catch (err: any) {
    console.error(`[CloudSync] delete error (${tableName}):`, err);
  }
};

const installDexieSyncHooks = () => {
  if (hooksInstalled) return;
  hooksInstalled = true;

  for (const tableName of SYNCED_TABLES) {
    const table = getTable(tableName);

    table.hook('creating', function (primKey, obj) {
      if (remoteApplyingDepth > 0) return;
      const uid = activeUid;
      if (!uid) return;
      const copy = { ...obj };
      this.onsuccess = (resolvedKey: any) => {
        const key = resolvedKey ?? primKey;
        if (activeUid === uid && key !== undefined && key !== null) {
          void pushRowToCloud(uid, tableName, key, { ...copy, id: key });
        }
      };
    });

    table.hook('updating', function (modifications, primKey, obj) {
      if (remoteApplyingDepth > 0) return;
      const uid = activeUid;
      if (!uid) return;
      const merged = { ...obj, ...modifications, id: primKey };
      this.onsuccess = () => {
        if (activeUid === uid && primKey !== undefined && primKey !== null) {
          void pushRowToCloud(uid, tableName, primKey, merged);
        }
      };
    });

    table.hook('deleting', function (primKey) {
      if (remoteApplyingDepth > 0) return;
      const uid = activeUid;
      if (!uid) return;
      this.onsuccess = () => {
        if (activeUid === uid && primKey !== undefined && primKey !== null) {
          void pushDeleteToCloud(uid, tableName, primKey);
        }
      };
    });
  }
};

const stopListeners = () => {
  for (const unsub of unsubscribers) {
    try {
      unsub();
    } catch {
      // ignore
    }
  }
  unsubscribers = [];
};

const startTableSync = (uid: string, tableName: SyncedTableName) => {
  const colRef = collection(firestore, 'users', uid, 'tables', tableName, 'rows');
  const table = getTable(tableName);
  let initialDone = false;

  const unsub = onSnapshot(
    colRef,
    async snapshot => {
      try {
        if (!initialDone) {
          initialDone = true;
          const remoteIds = new Set<string>();

          remoteApplyingDepth++;
          try {
            for (const docSnap of snapshot.docs) {
              remoteIds.add(docSnap.id);
              const payload = docSnap.data() as {
                data?: Record<string, any> | null;
                deleted?: boolean;
              };
              const localKey = decodeRowId(tableName, docSnap.id);
              if (payload.deleted) {
                await table.delete(localKey);
              } else if (payload.data && typeof payload.data === 'object') {
                await table.put({ ...payload.data, id: localKey });
              }
            }
          } finally {
            remoteApplyingDepth--;
          }

          // Pousser les lignes locales qui n'existent pas encore dans le cloud (fusion initiale sans perte)
          const localRows = await table.toArray();
          for (const row of localRows) {
            const pk = row.id;
            if (pk === undefined || pk === null) continue;
            const encoded = encodeRowId(pk);
            if (!remoteIds.has(encoded)) {
              void pushRowToCloud(uid, tableName, pk, row);
            }
          }
        } else {
          let changed = false;
          remoteApplyingDepth++;
          try {
            for (const change of snapshot.docChanges()) {
              const payload = change.doc.data() as {
                data?: Record<string, any> | null;
                deleted?: boolean;
                deviceId?: string;
              };
              // Ignorer notre propre écho
              if (payload.deviceId === DEVICE_ID) continue;

              const localKey = decodeRowId(tableName, change.doc.id);
              if (change.type === 'removed' || payload.deleted) {
                await table.delete(localKey);
                changed = true;
              } else if (payload.data && typeof payload.data === 'object') {
                await table.put({ ...payload.data, id: localKey });
                changed = true;
              }
            }
          } finally {
            remoteApplyingDepth--;
          }

          if (changed) {
            window.dispatchEvent(new Event('doula-cloud-sync'));
          }
        }

        emitState({
          status: navigator.onLine ? 'synced' : 'offline',
          lastSyncAt: new Date().toISOString(),
          error: null
        });
      } catch (err: any) {
        console.error(`[CloudSync] snapshot apply error (${tableName}):`, err);
      }
    },
    err => {
      console.error(`[CloudSync] listener error (${tableName}):`, err);
      emitState({
        status: navigator.onLine ? 'error' : 'offline',
        error:
          err?.code === 'permission-denied'
            ? 'Accès Firestore refusé : publiez les règles firestore.rules dans la console Firebase.'
            : err?.message || 'Erreur de connexion Firestore.'
      });
    }
  );

  unsubscribers.push(unsub);
};

const handleUserChange = (user: User | null) => {
  stopListeners();
  if (!user) {
    activeUid = null;
    emitState({
      status: 'disconnected',
      userEmail: null,
      userId: null,
      error: null
    });
    return;
  }

  activeUid = user.uid;
  emitState({
    status: navigator.onLine ? 'syncing' : 'offline',
    userEmail: user.email,
    userId: user.uid,
    error: null
  });

  for (const tableName of SYNCED_TABLES) {
    startTableSync(user.uid, tableName);
  }
};

export const initCloudSync = () => {
  installDexieSyncHooks();
  if (authListenerInstalled) return;
  authListenerInstalled = true;

  onAuthStateChanged(auth, handleUserChange);

  window.addEventListener('online', () => {
    if (activeUid) emitState({ status: 'synced' });
  });
  window.addEventListener('offline', () => {
    if (activeUid) emitState({ status: 'offline' });
  });
};

export const forceFullSync = async () => {
  if (!activeUid) return;
  const uid = activeUid;
  emitState({ status: 'syncing', error: null });

  for (const tableName of SYNCED_TABLES) {
    const table = getTable(tableName);
    const colRef = collection(firestore, 'users', uid, 'tables', tableName, 'rows');
    const snap = await getDocs(colRef);
    const remoteMap = new Map<string, any>();
    for (const d of snap.docs) {
      remoteMap.set(d.id, d.data());
    }

    remoteApplyingDepth++;
    try {
      for (const [docId, payload] of remoteMap.entries()) {
        const localKey = decodeRowId(tableName, docId);
        if (payload.deleted) {
          await table.delete(localKey);
        } else if (payload.data && typeof payload.data === 'object') {
          await table.put({ ...payload.data, id: localKey });
        }
      }
    } finally {
      remoteApplyingDepth--;
    }

    const localRows = await table.toArray();
    for (const row of localRows) {
      if (row.id === undefined || row.id === null) continue;
      const encoded = encodeRowId(row.id);
      if (!remoteMap.has(encoded)) {
        await pushRowToCloud(uid, tableName, row.id, row);
      }
    }
  }

  window.dispatchEvent(new Event('doula-cloud-sync'));
  emitState({
    status: navigator.onLine ? 'synced' : 'offline',
    lastSyncAt: new Date().toISOString(),
    error: null
  });
};

export const signInFarm = async (email: string, password: string) => {
  await signInWithEmailAndPassword(auth, email.trim(), password);
};

export const signUpFarm = async (email: string, password: string) => {
  await createUserWithEmailAndPassword(auth, email.trim(), password);
};

export const signOutFarm = async () => {
  await signOut(auth);
};
