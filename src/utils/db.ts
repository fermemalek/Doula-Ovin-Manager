// IndexedDB database manager for Doula Agri-Manager
import type { Animal, Lot, Ingredient } from '../types';

export interface SavedState {
  weight: number;
  foragePrice: number;
  ingredients: Ingredient[];
  stageForageG: { [key: string]: number }; // Stores forage input per stage
}

const DB_NAME = 'DoulaOvinManagerDB_v2';
const DB_VERSION = 2;
const STORE_STATE = 'app_state';
const STORE_ANIMALS = 'animals';
const STORE_LOTS = 'lots';

export const initDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(request.error);
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onupgradeneeded = (event: any) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ANIMALS)) {
        db.createObjectStore(STORE_ANIMALS, { keyPath: 'id_unique' });
      }
      if (!db.objectStoreNames.contains(STORE_LOTS)) {
        db.createObjectStore(STORE_LOTS, { keyPath: 'id' });
      }
    };
  });
};

export const saveAppState = async (state: SavedState): Promise<void> => {
  try {
    const db = await initDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([STORE_STATE], 'readwrite');
      const store = transaction.objectStore(STORE_STATE);
      const request = store.put({ id: 'current_state', ...state });

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Failed to save to IndexedDB, falling back to localStorage:', err);
    localStorage.setItem('doula_backup_state', JSON.stringify(state));
  }
};

export const loadAppState = async (): Promise<SavedState | null> => {
  try {
    const db = await initDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([STORE_STATE], 'readonly');
      const store = transaction.objectStore(STORE_STATE);
      const request = store.get('current_state');

      request.onsuccess = () => {
        resolve(request.result || null);
      };
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Failed to load from IndexedDB, falling back to localStorage:', err);
    const backup = localStorage.getItem('doula_backup_state');
    return backup ? JSON.parse(backup) : null;
  }
};

// Animals Operations
export const saveAnimal = async (animal: Animal): Promise<void> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_ANIMALS], 'readwrite');
    const store = transaction.objectStore(STORE_ANIMALS);
    const request = store.put(animal);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

export const deleteAnimal = async (idUnique: string): Promise<void> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_ANIMALS], 'readwrite');
    const store = transaction.objectStore(STORE_ANIMALS);
    const request = store.delete(idUnique);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

export const getAnimals = async (): Promise<Animal[]> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_ANIMALS], 'readonly');
    const store = transaction.objectStore(STORE_ANIMALS);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
};

// Lots Operations
export const saveLot = async (lot: Lot): Promise<void> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_LOTS], 'readwrite');
    const store = transaction.objectStore(STORE_LOTS);
    const request = store.put(lot);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

export const deleteLot = async (id: string): Promise<void> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_LOTS], 'readwrite');
    const store = transaction.objectStore(STORE_LOTS);
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

export const getLots = async (): Promise<Lot[]> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_LOTS], 'readonly');
    const store = transaction.objectStore(STORE_LOTS);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
};
